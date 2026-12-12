import { handler, requireActiveSubscription, requireMember } from '../_lib/db.js';

/** Example server-side gate. Any API route serving paid features should call requireMember + requireActiveSubscription like this. */
export default handler(['GET'], async (req) => {
  const m = await requireMember(req, req.query.companyId);
  const sub = await requireActiveSubscription(m.companyId, m.userId);
  return { access: true, plan: sub.plan, reason: sub.access };
});
