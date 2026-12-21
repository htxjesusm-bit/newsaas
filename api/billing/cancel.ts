import { BILLING_ROLES, companyAccess, db, handler, requireMember } from '../_lib/db.js';
import { getStripe, HttpError } from '../_lib/stripe.js';
import { currentSubscription } from '../_lib/customer.js';
import { isMissing, syncSubscription } from '../_lib/billingSync.js';

/**
 * Cancels at period end (access continues until then; for a subscription still in its Stripe trial, nothing is
 * charged), resumes a pending cancellation, or with endTrial ends Ractify's own free trial now (no subscription).
 */
export default handler(['POST'], async (req) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const m = await requireMember(req, body.companyId, BILLING_ROLES);
  if (body.endTrial === true) {
    const { trial } = await companyAccess(m.companyId, m.userId);
    if (trial?.status !== 'active') throw new HttpError(409, 'There is no free trial running for this company.');
    const { error } = await db().from('companies').update({ trial_ends_at: new Date().toISOString() }).eq('id', m.companyId);
    if (error) throw error;
    return { ok: true };
  }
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
