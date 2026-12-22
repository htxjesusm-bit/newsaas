import type Stripe from 'stripe';
import { db } from './db.js';
import { getStripe } from './stripe.js';
import { ACTIVE_STATUSES, PLAN_KEYS, planForPrice } from './plans.js';

const isActive = (status: string) => (ACTIVE_STATUSES as readonly string[]).includes(status);
const idOf = (x: string | { id: string } | null | undefined) => (typeof x === 'string' ? x : x?.id);

/** True when Stripe says the object does not exist under the current key: deleted, the other mode, or another account. */
export const isMissing = (e: unknown) => (e as { code?: string } | null)?.code === 'resource_missing';

/** Our own customer table decides who a Stripe customer belongs to; metadata (set by our server) is the fallback. */
async function companyForCustomer(customerId: string, metaCompany?: string | null): Promise<string | null> {
  const { data, error } = await db().from('billing_customers').select('company_id').eq('stripe_customer_id', customerId).maybeSingle();
  if (error) throw error;
  return (data?.company_id as string | undefined) ?? metaCompany ?? null;
}

/**
 * Plan for a price. List prices are matched by id. Any other price (one negotiated with a customer, or a retired list
 * price) gets its plan from `metadata.plan` on the price, else on its product, so a custom price added to the
 * Professional product in Stripe is a Professional plan here without a code change.
 */
export function planOfPrice(price: Stripe.Price): { plan: string | null; interval: string | null } {
  const listed = planForPrice(price.id);
  if (listed) return listed;
  const product = typeof price.product === 'object' && !price.product.deleted ? price.product : null;
  const named = price.metadata?.plan ?? product?.metadata?.plan;
  return { plan: PLAN_KEYS.find((k) => k === named) ?? null, interval: price.recurring?.interval ?? null };
}

/**
 * Copies a subscription's current state from Stripe into the company's row. The state is always read fresh, so a late
 * event cannot bring old data back. An older event never overwrites newer state, and an inactive subscription never
 * replaces a different active one.
 */
export async function syncSubscription(subscriptionId: string, eventCreated = Math.floor(Date.now() / 1000)) {
  const sub = await getStripe().subscriptions.retrieve(subscriptionId, { expand: ['items.data.price.product', 'latest_invoice'] });
  const customerId = idOf(sub.customer) as string;
  const companyId = await companyForCustomer(customerId, sub.metadata?.company_id);
  if (!companyId) throw new Error(`No company for customer ${customerId}`);
  const { data: existing, error: readError } = await db().from('subscriptions').select('stripe_subscription_id, status, event_created').eq('company_id', companyId).maybeSingle();
  if (readError) throw readError;
  // Stripe can mark a subscription active while payment is pending. Never activate a new
  // workspace on a redirect, an open invoice or a zero-dollar first invoice.
  const invoice = sub.latest_invoice;
  const same = existing?.stripe_subscription_id === sub.id;
  const previouslyActive = same && existing?.status === 'active';
  const settled = invoice && typeof invoice !== 'string' && invoice.status === 'paid'
    && (invoice.amount_paid > 0 || previouslyActive);
  let status = sub.status;
  if (status === 'active' && !settled) status = previouslyActive ? 'past_due' : 'incomplete';
  if (status === 'trialing' && !(same && existing?.status === 'trialing')) status = 'incomplete';
  if (status === 'active' && !sub.items.data[0]?.current_period_end && !previouslyActive) status = 'incomplete';
  if (existing) {
    if (existing.stripe_subscription_id === sub.id && Number(existing.event_created) > eventCreated) return;
    if (existing.stripe_subscription_id !== sub.id && isActive(existing.status as string) && !isActive(status)) return;
  }
  const item = sub.items.data[0];
  const mapped = item ? planOfPrice(item.price) : null;
  const end = item?.current_period_end;
  const { error } = await db().from('subscriptions').upsert({
    company_id: companyId,
    stripe_subscription_id: sub.id,
    stripe_customer_id: customerId,
    status,
    plan: mapped?.plan ?? null,
    billing_interval: mapped?.interval ?? null,
    price_id: item?.price.id ?? null,
    cancel_at_period_end: sub.cancel_at_period_end,
    current_period_end: end ? new Date(end * 1000).toISOString() : null,
    updated_at: new Date().toISOString(),
    event_created: eventCreated,
  }, { onConflict: 'company_id' });
  if (error) throw error;
}

/** Set by refunds and disputes; a late invoice event must not turn these back into "paid". */
const AFTER_PAYMENT = ['refunded', 'partially_refunded', 'disputed', 'dispute_lost'];

/** Records an invoice's current state for the payment history. `failed` marks a failed attempt on a still-open invoice. */
export async function syncInvoice(invoiceId: string, failed = false) {
  const inv = await getStripe().invoices.retrieve(invoiceId);
  const customerId = idOf(inv.customer);
  if (!customerId || !inv.status || inv.status === 'draft') return;
  const { data: existing, error: readError } = await db().from('payment_events').select('status').eq('id', invoiceId).maybeSingle();
  if (readError) throw readError;
  let status: string = inv.status === 'open' && failed ? 'failed' : inv.status;
  if (existing && status === 'paid' && AFTER_PAYMENT.includes(existing.status as string)) status = existing.status as string;
  if (existing?.status === 'failed' && status === 'open') status = 'failed'; // a late "finalized" event
  const { error } = await db().from('payment_events').upsert({
    id: invoiceId,
    company_id: await companyForCustomer(customerId),
    stripe_customer_id: customerId,
    status,
    amount_cents: inv.status === 'paid' ? inv.amount_paid : inv.amount_due,
    currency: inv.currency,
    description: inv.lines?.data[0]?.description ?? null,
    hosted_invoice_url: inv.hosted_invoice_url ?? null,
    invoice_pdf: inv.invoice_pdf ?? null,
    occurred_at: new Date((inv.status_transitions?.paid_at ?? inv.created) * 1000).toISOString(),
  });
  if (error) throw error;
}

/**
 * Shows a refund or dispute on the invoice it belongs to. Access is not changed: the owner decides that in Stripe by
 * cancelling the subscription or not.
 */
export async function syncChargeOutcome(chargeId: string) {
  const stripe = getStripe();
  const charge = await stripe.charges.retrieve(chargeId);
  const intent = idOf(charge.payment_intent);
  if (!intent) return;
  const [payments, disputes] = await Promise.all([
    stripe.invoicePayments.list({ payment: { type: 'payment_intent', payment_intent: intent }, limit: 1 }),
    charge.disputed ? stripe.disputes.list({ charge: chargeId, limit: 1 }) : null,
  ]);
  const invoiceId = idOf(payments.data[0]?.invoice);
  if (!invoiceId) return;
  const dispute = disputes?.data[0];
  const disputeStatus = !dispute || ['won', 'warning_closed', 'prevented'].includes(dispute.status) ? null : dispute.status === 'lost' ? 'dispute_lost' : 'disputed';
  const status = disputeStatus ?? (charge.refunded ? 'refunded' : charge.amount_refunded > 0 ? 'partially_refunded' : 'paid');
  await syncInvoice(invoiceId); // the invoice event may not have arrived yet
  const { error } = await db().from('payment_events').update({ status }).eq('id', invoiceId);
  if (error) throw error;
}
