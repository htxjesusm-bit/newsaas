import { BILLING_ROLES, handler, requireMember } from '../_lib/db.js';
import { parsePlan } from '../_lib/plans.js';
import { startCheckout } from '../_lib/checkout.js';

export default handler(['POST'], async (req) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const m = await requireMember(req, body.companyId, BILLING_ROLES);
  const { plan, interval } = parsePlan(body.plan, body.interval);
  return startCheckout(req, m, plan, interval);
});
