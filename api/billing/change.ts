import { BILLING_ROLES, handler, requireMember } from '../_lib/db.js';
import { getStripe, HttpError } from '../_lib/stripe.js';
import { parsePlan, requirePriceId, ACTIVE_STATUSES, PLAN_SEATS } from '../_lib/plans.js';
import { currentSubscription, seatsUsed } from '../_lib/customer.js';

/** Upgrade/downgrade: swaps the price on the existing subscription with Stripe-calculated proration. The webhook then syncs the row. */
export default handler(['POST'], async (req) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const m = await requireMember(req, body.companyId, BILLING_ROLES);
  const { plan, interval } = parsePlan(body.plan, body.interval);
  const price = requirePriceId(plan, interval);
  const sub = await currentSubscription(m.companyId);
  if (!sub || !(ACTIVE_STATUSES as readonly string[]).includes(sub.status)) throw new HttpError(409, 'No active subscription to change.');

  const used = await seatsUsed(m.companyId);
  if (used > PLAN_SEATS[plan]) {
    throw new HttpError(409, `The ${plan} plan includes ${PLAN_SEATS[plan]} team members, but your company has ${used} (including pending invitations). Remove members or revoke invitations first.`);
  }
  const stripe = getStripe();
  const live = await stripe.subscriptions.retrieve(sub.stripe_subscription_id);
  const item = live.items.data[0];
  if (!item) throw new HttpError(409, 'Subscription has no items.');
  if (item.price.id === price) throw new HttpError(409, 'You are already on this plan.');
  await stripe.subscriptions.update(live.id, {
    items: [{ id: item.id, price }],
    proration_behavior: 'create_prorations',
    cancel_at_period_end: false,
  });
  return { ok: true };
});
