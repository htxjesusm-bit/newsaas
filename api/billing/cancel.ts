import { BILLING_ROLES, handler, requireMember } from '../_lib/db.js';
import { getStripe, HttpError } from '../_lib/stripe.js';
import { currentSubscription } from '../_lib/customer.js';
import { isMissing, syncSubscription } from '../_lib/billingSync.js';

/** Schedule or reverse a cancellation at the end of the current billing period. */
export default handler(['POST'], async (req) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const m = await requireMember(req, body.companyId, BILLING_ROLES);
  if (Object.keys(body).some((key) => !['companyId', 'resume'].includes(key))) throw new HttpError(400, 'Invalid cancellation request.');
  const sub = await currentSubscription(m.companyId);
  if (!sub) throw new HttpError(404, 'No subscription found.');
  try {
    await getStripe().subscriptions.update(sub.stripe_subscription_id, { cancel_at_period_end: body.resume !== true });
  } catch (e) {
    if (isMissing(e)) throw new HttpError(409, 'This subscription was made under an earlier billing account and is not billed anymore. Choose a plan to subscribe again.');
    throw e;
  }
  await syncSubscription(sub.stripe_subscription_id);
  return { ok: true };
});
