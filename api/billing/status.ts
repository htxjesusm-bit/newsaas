import { companyAccess, db, handler, lastAccessCheckError, requireMember } from '../_lib/db.js';
import { currentSubscription } from '../_lib/customer.js';

export default handler(['GET'], async (req) => {
  const m = await requireMember(req, req.query.companyId);
  const sub = await currentSubscription(m.companyId);
  const access = await companyAccess(m.companyId, m.userId);
  const { data: payments } = await db().from('payment_events').select('id,status,amount_cents,currency,description,hosted_invoice_url,invoice_pdf,occurred_at')
    .eq('company_id', m.companyId).order('occurred_at', { ascending: false }).limit(50);
  return {
    role: m.role,
    canManage: m.role === 'owner' || m.role === 'admin',
    hasAccess: access.hasAccess,
    // 'subscription', 'exempt' (comped company), 'trial' (free trial, migration 20261214000005) or 'developer'
    // (development-only bypass, see migration 0003).
    access: access.reason,
    // The free trial with days left counted on the server clock; serverNow lets the browser count down without
    // trusting its own clock.
    trial: access.trial,
    serverNow: new Date().toISOString(),
    subscription: sub && {
      status: sub.status, plan: sub.plan, interval: sub.billing_interval,
      cancelAtPeriodEnd: sub.cancel_at_period_end, currentPeriodEnd: sub.current_period_end,
    },
    payments: payments ?? [],
    // Diagnostics for the paywall screen: which server build answered, and a developer-check failure if one occurred.
    server: (process.env.VERCEL_GIT_COMMIT_SHA ?? 'local').slice(0, 7),
    accessCheckError: access.hasAccess ? null : lastAccessCheckError,
  };
});
