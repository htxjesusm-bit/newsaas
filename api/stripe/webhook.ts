import type { VercelRequest, VercelResponse } from '@vercel/node';
import type Stripe from 'stripe';
import { db } from '../_lib/db.js';
import { getStripe, HttpError } from '../_lib/stripe.js';
import { syncChargeOutcome, syncInvoice, syncSubscription } from '../_lib/billingSync.js';

// Signature verification needs the exact raw bytes, so the body is read from the stream below and
// req.body is never touched (on Vercel's Node runtime the body is parsed lazily, only when accessed).
export const config = { api: { bodyParser: false } };

async function rawBody(req: VercelRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  return Buffer.concat(chunks);
}

const idOf = (x: string | { id: string } | null | undefined) => (typeof x === 'string' ? x : x?.id);

/** Every branch re-reads the object from Stripe, so repeated and out-of-order events are safe. */
async function handle(event: Stripe.Event) {
  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed':
      return syncSubscription(event.data.object.id, event.created);
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_failed':
    case 'checkout.session.async_payment_succeeded': {
      const s = event.data.object;
      const id = s.mode === 'subscription' ? idOf(s.subscription) : undefined;
      return id ? syncSubscription(id, event.created) : undefined;
    }
    case 'invoice.payment_failed':
    case 'invoice.paid': {
      const invoice = event.data.object;
      if (invoice.id) await syncInvoice(invoice.id, event.type === 'invoice.payment_failed');
      const id = idOf(invoice.parent?.subscription_details?.subscription);
      return id ? syncSubscription(id, event.created) : undefined;
    }
    case 'invoice.finalized':
    case 'invoice.voided':
    case 'invoice.marked_uncollectible':
      return event.data.object.id ? syncInvoice(event.data.object.id) : undefined;
    case 'charge.refunded':
      return syncChargeOutcome(event.data.object.id);
    case 'charge.dispute.created':
    case 'charge.dispute.closed': {
      const id = idOf(event.data.object.charge);
      return id ? syncChargeOutcome(id) : undefined;
    }
    case 'radar.early_fraud_warning.created':
      // Needs a person: refund it in Stripe before it becomes a dispute.
      console.warn('stripe early fraud warning', event.data.object.id, idOf(event.data.object.charge));
      return undefined;
    default:
      return undefined;
  }
}

export default async function webhook(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).setHeader('Allow', 'POST').end();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ error: 'STRIPE_WEBHOOK_SECRET is not set.' });
  const sig = req.headers['stripe-signature'];
  if (typeof sig !== 'string') return res.status(400).json({ error: 'Missing signature.' });

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(await rawBody(req), sig, secret);
  } catch {
    return res.status(400).json({ error: 'Invalid signature.' });
  }

  try {
    const { data: done, error: readError } = await db().from('stripe_events').select('id').eq('id', event.id).maybeSingle();
    if (readError) throw readError;
    if (done) return res.status(200).json({ received: true, duplicate: true });
    await handle(event);
    // Marked done only after the work: if this function dies midway, Stripe's retry runs it again.
    const { error } = await db().from('stripe_events').insert({ id: event.id, type: event.type });
    if (error && error.code !== '23505') throw error;
    return res.status(200).json({ received: true });
  } catch (e) {
    console.error('webhook failed', event.type, e);
    return res.status(e instanceof HttpError ? e.status : 500).json({ error: 'Webhook handler failed.' });
  }
}
