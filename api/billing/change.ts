import { BILLING_ROLES, handler, requireMember } from '../_lib/db.js';
import { getStripe, HttpError } from '../_lib/stripe.js';
import { parsePlan, requirePriceId, ACTIVE_STATUSES, PLAN_SEATS } from '../_lib/plans.js';
import { currentSubscription, seatsUsed } from '../_lib/customer.js';
import { isMissing, syncSubscription } from '../_lib/billingSync.js';
import { startCheckout } from '../_lib/checkout.js';

/**
 * Upgrade/downgrade: swaps the price on the existing subscription. Stripe prorates and invoices at once, so an upgrade
 * is paid for now (if the payment fails nothing changes) and a downgrade leaves a credit for later invoices.
 */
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
  const live = await stripe.subscriptions.retrieve(sub.stripe_subscription_id).catch((e: unknown) => { if (isMissing(e)) return null; throw e; });
  // Saved under an earlier Stripe account: there is nothing to change there, so subscribe again in this one.
  if (!live) return startCheckout(req, m, plan, interval);
  const item = live.items.data[0];
  if (!item) throw new HttpError(409, 'Subscription has no items.');
  if (item.price.id === price) throw new HttpError(409, 'You are already on this plan.');
  try {
    await stripe.subscriptions.update(live.id, {
      items: [{ id: item.id, price }],
      proration_behavior: 'always_invoice',
      payment_behavior: 'error_if_incomplete',
      cancel_at_period_end: false,
    });
  } catch (e) {
    if ((e as { statusCode?: number }).statusCode === 402) throw new HttpError(402, 'The payment for this change did not go through, so your plan has not changed. Update your payment method in the billing portal and try again.');
    throw e;
  }
  await syncSubscription(live.id);
  return { ok: true };
});
