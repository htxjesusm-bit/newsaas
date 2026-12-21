import type { VercelRequest } from '@vercel/node';
import { appUrl, companyAccess, db, rateLimit, type Member } from './db.js';
import { getStripe, HttpError } from './stripe.js';
import { ACTIVE_STATUSES, requirePriceId, type Interval, type PlanKey } from './plans.js';
import { currentSubscription, getOrCreateCustomer } from './customer.js';
import { isMissing, syncSubscription } from './billingSync.js';

/** Subscriptions that still bill or can be revived by paying. A second one must not be started beside them. */
const BLOCKING = [...ACTIVE_STATUSES, 'unpaid', 'paused'] as string[];

/** Starts Stripe's hosted checkout for a company. Access is granted only by the webhook, never by the return page. */
export async function startCheckout(req: VercelRequest, m: Member, plan: PlanKey, interval: Interval): Promise<{ url: string | null }> {
  rateLimit(`checkout:${m.userId}`, 20, 3600_000);
  const price = requirePriceId(plan, interval);
  const stripe = getStripe();

  const existing = await currentSubscription(m.companyId);
  if (existing && BLOCKING.includes(existing.status)) {
    // A row saved under an earlier Stripe account (or the other mode) is unknown to this one: it does not block.
    const known = await stripe.subscriptions.retrieve(existing.stripe_subscription_id).catch((e: unknown) => { if (isMissing(e)) return null; throw e; });
    if (known && BLOCKING.includes(known.status)) throw alreadySubscribed(known.status);
  }
  // Optional free trial (STRIPE_TRIAL_DAYS). One trial per person: none if this company, or any company this
  // user owns, has ever had a subscription.
  const { data: owned } = await db().from('company_members').select('company_id').eq('user_id', m.userId).eq('role', 'owner');
  const { count: priorSubs } = await db().from('subscriptions').select('company_id', { count: 'exact', head: true }).in('company_id', (owned ?? []).map((r) => r.company_id as string).concat(m.companyId));
  // The free trial Ractify gave this company counts as that one trial. Subscribing during it keeps the remaining
  // free days: Stripe starts billing when the trial ends (Stripe needs at least 48 hours ahead; less than that,
  // billing starts now).
  const { trial } = await companyAccess(m.companyId, m.userId);
  const trialEnd = trial?.status === 'active' && Date.parse(trial.endsAt) - Date.now() > 48 * 3600_000 ? Math.floor(Date.parse(trial.endsAt) / 1000) : null;
  const trialDays = trial || existing || (priorSubs ?? 0) > 0 ? 0 : Math.max(0, Math.min(90, Number(process.env.STRIPE_TRIAL_DAYS) || 0));
  const { data: company } = await db().from('companies').select('name').eq('id', m.companyId).maybeSingle();
  const customer = await getOrCreateCustomer(m.companyId, m.email, (company?.name as string | undefined) ?? undefined);

  // Ask Stripe too: a webhook may be delayed, or checkout finished in another tab.
  const [subs, open] = await Promise.all([
    stripe.subscriptions.list({ customer, status: 'all', limit: 100 }),
    stripe.checkout.sessions.list({ customer, status: 'open', limit: 100 }),
  ]);
  const live = subs.data.find((s) => BLOCKING.includes(s.status));
  if (live) {
    await syncSubscription(live.id);
    throw alreadySubscribed(live.status);
  }
  // Only the newest checkout page can be paid. Failing to close one means it was just completed or expired.
  for (const s of open.data) {
    await stripe.checkout.sessions.expire(s.id).catch(() => { throw new HttpError(409, 'Another checkout for this company just finished. Refresh this page in a few seconds.'); });
  }

  await ensureTaxCode(stripe, price);
  const base = appUrl(req);
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer,
    line_items: [{ price, quantity: 1 }],
    client_reference_id: m.companyId,
    metadata: { company_id: m.companyId },
    subscription_data: { metadata: { company_id: m.companyId }, ...(trialEnd ? { trial_end: trialEnd } : trialDays > 0 ? { trial_period_days: trialDays } : {}) },
    success_url: `${base}/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/billing?checkout=cancelled`,
    allow_promotion_codes: true,
    // Business details for the invoices.
    billing_address_collection: 'required',
    tax_id_collection: { enabled: true },
    customer_update: { name: 'auto', address: 'auto' },
    origin_context: 'web',
    integration_identifier: 'ractify_web_kqzvwmtb',
  });
  return { url: session.url };
}

/** Stripe tax code for business software sold as a subscription. */
export const SAAS_TAX_CODE = 'txcd_10103001';
const taxCodeChecked = new Set<string>();

/**
 * Stripe Managed Payments (on by default for new accounts) refuses checkout for a product without a tax code.
 * Products made before that, or by hand, get the SaaS code once; a product that already has a code is left alone.
 */
async function ensureTaxCode(stripe: ReturnType<typeof getStripe>, priceId: string): Promise<void> {
  if (taxCodeChecked.has(priceId)) return;
  try {
    const price = await stripe.prices.retrieve(priceId, { expand: ['product'] });
    const product = price.product as { id: string; tax_code?: string | { id: string } | null } | string;
    if (typeof product === 'object' && !product.tax_code) await stripe.products.update(product.id, { tax_code: SAAS_TAX_CODE });
    taxCodeChecked.add(priceId);
  } catch (e) {
    // Checkout is still tried: Stripe then gives the precise reason.
    console.error('[checkout] could not set the product tax code', e);
  }
}

function alreadySubscribed(status: string) {
  return new HttpError(409, status === 'unpaid' || status === 'paused'
    ? 'This company has a subscription with an unpaid or paused balance. Open the billing portal to settle it.'
    : 'This company already has a subscription. Use change plan or the billing portal.');
}
