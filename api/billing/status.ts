import { db, handler, requireMember } from '../_lib/db.js';
import { ACTIVE_STATUSES } from '../_lib/plans.js';
import { currentSubscription } from '../_lib/customer.js';

export default handler(['GET'], async (req) => {
  const m = await requireMember(req, req.query.companyId);
  const sub = await currentSubscription(m.companyId);
  const { data: payments } = await db().from('payment_events').select('id,status,amount_cents,currency,description,hosted_invoice_url,invoice_pdf,occurred_at')
    .eq('company_id', m.companyId).order('occurred_at', { ascending: false }).limit(50);
  return {
    role: m.role,
    canManage: m.role === 'owner' || m.role === 'admin',
    hasAccess: Boolean(sub && (ACTIVE_STATUSES as readonly string[]).includes(sub.status)),
    subscription: sub && {
      status: sub.status, plan: sub.plan, interval: sub.billing_interval,
      cancelAtPeriodEnd: sub.cancel_at_period_end, currentPeriodEnd: sub.current_period_end,
    },
    payments: payments ?? [],
  };
});
