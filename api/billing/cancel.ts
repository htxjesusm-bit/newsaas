import { BILLING_ROLES, handler, requireMember } from '../_lib/db.js';
import { getStripe, HttpError } from '../_lib/stripe.js';
import { currentSubscription } from '../_lib/customer.js';

/** Cancels at period end (access continues until then) or resumes a pending cancellation. */
export default handler(['POST'], async (req) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const m = await requireMember(req, body.companyId, BILLING_ROLES);
  const sub = await currentSubscription(m.companyId);
  if (!sub) throw new HttpError(404, 'No subscription found.');
  await getStripe().subscriptions.update(sub.stripe_subscription_id, { cancel_at_period_end: body.resume !== true });
  return { ok: true };
});
