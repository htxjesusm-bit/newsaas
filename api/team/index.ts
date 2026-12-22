import { appUrl, db, handler, rateLimit, requireActiveSubscription, requireMember } from '../_lib/db.js';
import { HttpError } from '../_lib/stripe.js';
import { currentSubscription, seatsUsed } from '../_lib/customer.js';
import { PLAN_SEATS } from '../_lib/plans.js';

const ROLES = ['owner', 'admin', 'project_manager', 'engineer', 'foreman', 'crew', 'viewer'];
const ADMINS = ['owner', 'admin'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Team management. Authorization is re-derived from the database on every call; the client cannot assert a role.
 * Joining is consent-based: an invitation row is created and the invitee accepts it after signing in
 * (accept_invitation() in the database). Responses never reveal whether an email already has an account.
 */
export default handler(['GET', 'POST', 'PATCH', 'DELETE'], async (req) => {
  const q = req.method === 'GET' ? req.query : (req.body ?? {});
  const m = await requireMember(req, q.companyId);
  if (!ADMINS.includes(m.role)) throw new HttpError(403, 'Only owners and admins can manage the team.');

  await requireActiveSubscription(m.companyId, m.userId);
  if (req.method === 'GET') {
    const { data, error } = await db().from('company_members').select('user_id, role').eq('company_id', m.companyId);
    if (error) throw new HttpError(500, 'Could not load the team.');
    const members = await Promise.all((data ?? []).map(async (r) => {
      const { data: u } = await db().auth.admin.getUserById(r.user_id);
      const { data: p } = await db().from('profiles').select('first_name,last_name').eq('user_id', r.user_id).maybeSingle();
      return { userId: r.user_id as string, role: r.role as string, email: u.user?.email ?? '', name: [p?.first_name, p?.last_name].filter(Boolean).join(' '), verified: Boolean(u.user?.email_confirmed_at) };
    }));
    const { data: inv } = await db().from('company_invitations').select('id, email, role, created_at, expires_at')
      .eq('company_id', m.companyId).is('accepted_at', null).order('created_at', { ascending: false });
    return { members, invitations: inv ?? [] };
  }

  const body = (req.body ?? {}) as Record<string, unknown>;

  if (req.method === 'POST') {
    rateLimit(`invite:${m.userId}`, 30, 3600_000);
    const role = body.role;
    if (!ROLES.includes(role as string)) throw new HttpError(400, 'Unknown role.');
    if (role === 'owner' && m.role !== 'owner') throw new HttpError(403, 'Only an owner can grant the owner role.');
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!EMAIL.test(email) || email.length > 254) throw new HttpError(400, 'Enter a valid email address.');
    // Plan seat limit: members + open invitations (a re-invite of the same address does not take a new seat).
    const sub = await currentSubscription(m.companyId);
    const limit = sub?.plan ? PLAN_SEATS[sub.plan] : undefined;
    if (limit !== undefined) {
      const used = await seatsUsed(m.companyId, email);
      if (used >= limit) {
        throw new HttpError(409, `Your plan includes ${limit} team members and all seats are in use (including pending invitations). Upgrade your plan on the Billing page or remove a member first.`);
      }
    }
    // Replace any open invitation for this address (e.g. a role change before acceptance).
    await db().from('company_invitations').delete().eq('company_id', m.companyId).eq('email', email).is('accepted_at', null);
    const { error } = await db().from('company_invitations').insert({ company_id: m.companyId, email, role, invited_by: m.userId });
    if (error) throw new HttpError(500, 'Could not create the invitation.');
    // New addresses get an email whose link lets them choose a password (/reset-password?invited=1). Existing accounts see the invitation the next time they sign in.
    // The outcome is not reported, so this endpoint cannot be used to discover who has an account.
    await db().auth.admin.inviteUserByEmail(email, { redirectTo: `${appUrl(req)}/reset-password?invited=1` }).catch(() => undefined);
    return { ok: true, message: 'Invitation created. New users receive an email. Existing users can accept when they sign in.' };
  }

  if (req.method === 'DELETE' && typeof body.invitationId === 'string') {
    const { error } = await db().from('company_invitations').delete().eq('id', body.invitationId).eq('company_id', m.companyId).is('accepted_at', null);
    if (error) throw new HttpError(500, 'Could not revoke the invitation.');
    return { ok: true };
  }

  const userId = body.userId;
  const role = body.role;
  if (typeof userId !== 'string') throw new HttpError(400, 'userId is required.');
  if (req.method === 'PATCH') {
    if (!ROLES.includes(role as string)) throw new HttpError(400, 'Unknown role.');
    if (role === 'owner' && m.role !== 'owner') throw new HttpError(403, 'Only an owner can grant the owner role.');
  }
  const { data: target } = await db().from('company_members').select('role').eq('company_id', m.companyId).eq('user_id', userId).maybeSingle();
  if (!target) throw new HttpError(404, 'Member not found in this company.');
  if (target.role === 'owner' && m.role !== 'owner') throw new HttpError(403, 'Only an owner can change an owner.');
  if (target.role === 'owner' && (req.method === 'DELETE' || role !== 'owner')) {
    const { count } = await db().from('company_members').select('user_id', { count: 'exact', head: true }).eq('company_id', m.companyId).eq('role', 'owner');
    if ((count ?? 0) <= 1) throw new HttpError(409, 'A company must keep at least one owner.');
  }
  const q2 = req.method === 'DELETE'
    ? db().from('company_members').delete().eq('company_id', m.companyId).eq('user_id', userId)
    : db().from('company_members').update({ role }).eq('company_id', m.companyId).eq('user_id', userId);
  const { error } = await q2;
  if (error) throw new HttpError(500, 'Update failed.');
  return { ok: true };
});
