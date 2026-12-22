import { companyAccess, db, handler, requireMember } from '../_lib/db.js';
import { currentSubscription } from '../_lib/customer.js';

export default handler(['GET'], async (req) => {
  const m = await requireMember(req, req.query.companyId);
  const access = await companyAccess(m.companyId, m.userId);
  const canManage = m.role === 'owner' || m.role === 'admin';
  if (req.query.accessOnly === '1') return {
    canManage, hasAccess: access.hasAccess, subscription: access.subscription && { status: access.subscription.status },
  };
  const sub = await currentSubscription(m.companyId);
  const { data: payments } = canManage ? await db().from('payment_events').select('id,status,amount_cents,currency,description,hosted_invoice_url,invoice_pdf,occurred_at')
    .eq('company_id', m.companyId).order('occurred_at', { ascending: false }).limit(50) : { data: [] };
  return {
    role: m.role,
    canManage,
    hasAccess: access.hasAccess,
    access: access.reason,
    subscription: sub && {
      status: sub.status, plan: sub.plan, interval: sub.billing_interval,
      cancelAtPeriodEnd: sub.cancel_at_period_end, currentPeriodEnd: sub.current_period_end,
    },
    payments: payments ?? [],
  };
});
