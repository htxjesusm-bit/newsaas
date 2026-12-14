import { appUrl, BILLING_ROLES, companyAccess, db, handler, rateLimit, requireMember } from '../_lib/db.js';
import { getStripe, HttpError } from '../_lib/stripe.js';
import { parsePlan, requirePriceId } from '../_lib/plans.js';
import { currentSubscription, getOrCreateCustomer } from '../_lib/customer.js';
import { ACTIVE_STATUSES } from '../_lib/plans.js';

export default handler(['POST'], async (req) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const m = await requireMember(req, body.companyId, BILLING_ROLES);
  rateLimit(`checkout:${m.userId}`, 20, 3600_000);
  const { plan, interval } = parsePlan(body.plan, body.interval);
  const price = requirePriceId(plan, interval);

  const existing = await currentSubscription(m.companyId);
  if (existing && (ACTIVE_STATUSES as readonly string[]).includes(existing.status)) {
    throw new HttpError(409, 'This company already has a subscription. Use change plan or the billing portal.');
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
  const customer = await getOrCreateCustomer(m.companyId, m.email);
  const base = appUrl(req);
  const session = await getStripe().checkout.sessions.create({
    mode: 'subscription',
    customer,
    line_items: [{ price, quantity: 1 }],
    client_reference_id: m.companyId,
    metadata: { company_id: m.companyId },
    subscription_data: { metadata: { company_id: m.companyId }, ...(trialEnd ? { trial_end: trialEnd } : trialDays > 0 ? { trial_period_days: trialDays } : {}) },
    success_url: `${base}/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/billing?checkout=cancelled`,
    allow_promotion_codes: true,
  });
  return { url: session.url };
});
