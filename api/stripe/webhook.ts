import type { VercelRequest, VercelResponse } from '@vercel/node';
import type Stripe from 'stripe';
import { db } from '../_lib/db.js';
import { getStripe, HttpError } from '../_lib/stripe.js';
import { planForPrice } from '../_lib/plans.js';

// Signature verification needs the exact raw bytes, so the body is read from the stream below and
// req.body is never touched (on Vercel's Node runtime the body is parsed lazily, only when accessed).
export const config = { api: { bodyParser: false } };

async function rawBody(req: VercelRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  return Buffer.concat(chunks);
}

async function companyForCustomer(customerId: string, metaCompany?: string | null) {
  if (metaCompany) return metaCompany;
  const { data } = await db().from('billing_customers').select('company_id').eq('stripe_customer_id', customerId).maybeSingle();
  return (data?.company_id as string | undefined) ?? null;
}

const ACTIVE = new Set(['active', 'trialing', 'past_due']);

/**
 * Writes the company's subscription row. Stripe can deliver events out of order, so an older event never
 * overwrites newer state, and an event about a different, inactive subscription never replaces an active one.
 */
async function syncSubscription(sub: Stripe.Subscription, eventCreated: number) {
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
  const companyId = await companyForCustomer(customerId, sub.metadata?.company_id);
  if (!companyId) throw new Error(`No company for customer ${customerId}`);
  const item = sub.items.data[0];
  const mapped = item ? planForPrice(item.price.id) : null;
  const end = item?.current_period_end;
  const { data: existing } = await db().from('subscriptions').select('stripe_subscription_id, status, event_created').eq('company_id', companyId).maybeSingle();
  if (existing) {
    if (existing.stripe_subscription_id === sub.id && Number(existing.event_created) > eventCreated) return;
    if (existing.stripe_subscription_id !== sub.id && ACTIVE.has(existing.status) && !ACTIVE.has(sub.status)) return;
  }
  const { error } = await db().from('subscriptions').upsert({
    company_id: companyId,
    stripe_subscription_id: sub.id,
    stripe_customer_id: customerId,
    status: sub.status,
    plan: mapped?.plan ?? null,
    billing_interval: mapped?.interval ?? item?.price.recurring?.interval ?? null,
    price_id: item?.price.id ?? null,
    cancel_at_period_end: sub.cancel_at_period_end,
    current_period_end: end ? new Date(end * 1000).toISOString() : null,
    updated_at: new Date().toISOString(),
    event_created: eventCreated,
  }, { onConflict: 'company_id' });
  if (error) throw error;
}

async function recordInvoice(inv: Stripe.Invoice, status: string) {
  if (!inv.id) return;
  const customerId = typeof inv.customer === 'string' ? inv.customer : inv.customer?.id;
  if (!customerId) return;
  const companyId = await companyForCustomer(customerId);
  const { error } = await db().from('payment_events').upsert({
    id: inv.id,
    company_id: companyId,
    stripe_customer_id: customerId,
    status,
    amount_cents: status === 'paid' ? inv.amount_paid : inv.amount_due,
    currency: inv.currency,
    description: inv.lines?.data[0]?.description ?? null,
    hosted_invoice_url: inv.hosted_invoice_url ?? null,
    invoice_pdf: inv.invoice_pdf ?? null,
    occurred_at: new Date((inv.status_transitions?.paid_at ?? inv.created) * 1000).toISOString(),
  });
  if (error) throw error;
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
    const { error: dup } = await db().from('stripe_events').insert({ id: event.id, type: event.type });
    if (dup) {
      if (dup.code === '23505') return res.status(200).json({ received: true, duplicate: true });
      throw dup;
    }
    try {
      switch (event.type) {
        case 'customer.subscription.created':
        case 'customer.subscription.updated':
        case 'customer.subscription.deleted':
          await syncSubscription(event.data.object, event.created);
          break;
        case 'checkout.session.completed': {
          const s = event.data.object;
          if (s.mode === 'subscription' && s.subscription) {
            const id = typeof s.subscription === 'string' ? s.subscription : s.subscription.id;
            await syncSubscription(await getStripe().subscriptions.retrieve(id), event.created);
          }
          break;
        }
        case 'invoice.paid': await recordInvoice(event.data.object, 'paid'); break;
        case 'invoice.payment_failed': await recordInvoice(event.data.object, 'failed'); break;
        default: break;
      }
    } catch (e) {
      await db().from('stripe_events').delete().eq('id', event.id); // allow Stripe's retry to reprocess
      throw e;
    }
    return res.status(200).json({ received: true });
  } catch (e) {
    console.error('webhook failed', event.type, e);
    return res.status(e instanceof HttpError ? e.status : 500).json({ error: 'Webhook handler failed.' });
  }
}
