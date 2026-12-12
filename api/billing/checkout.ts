import { appUrl, BILLING_ROLES, handler, requireMember } from '../_lib/db.js';
import { getStripe, HttpError } from '../_lib/stripe.js';
import { parsePlan, requirePriceId } from '../_lib/plans.js';
import { currentSubscription, getOrCreateCustomer } from '../_lib/customer.js';
import { ACTIVE_STATUSES } from '../_lib/plans.js';

export default handler(['POST'], async (req) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const m = await requireMember(req, body.companyId, BILLING_ROLES);
  const { plan, interval } = parsePlan(body.plan, body.interval);
  const price = requirePriceId(plan, interval);

  const existing = await currentSubscription(m.companyId);
  if (existing && (ACTIVE_STATUSES as readonly string[]).includes(existing.status)) {
    throw new HttpError(409, 'This company already has a subscription. Use change plan or the billing portal.');
  }
  // Optional free trial, only if the owner sets STRIPE_TRIAL_DAYS. A company that has had a subscription before is not given another.
  const trialDays = existing ? 0 : Math.max(0, Math.min(90, Number(process.env.STRIPE_TRIAL_DAYS) || 0));
  const customer = await getOrCreateCustomer(m.companyId, m.email);
  const base = appUrl(req);
  const session = await getStripe().checkout.sessions.create({
    mode: 'subscription',
    customer,
    line_items: [{ price, quantity: 1 }],
    client_reference_id: m.companyId,
    metadata: { company_id: m.companyId },
    subscription_data: { metadata: { company_id: m.companyId }, ...(trialDays > 0 ? { trial_period_days: trialDays } : {}) },
    success_url: `${base}/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/billing?checkout=cancelled`,
    allow_promotion_codes: true,
  });
  return { url: session.url };
});
