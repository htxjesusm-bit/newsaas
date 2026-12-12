import { appUrl, db, handler, requireMember } from '../_lib/db.js';
import { HttpError } from '../_lib/stripe.js';

const ROLES = ['owner', 'admin', 'project_manager', 'engineer', 'foreman', 'crew', 'viewer'];
const ADMINS = ['owner', 'admin'];

/** Team management. Authorization is re-derived from the database on every call; the client cannot assert a role. */
export default handler(['GET', 'POST', 'PATCH', 'DELETE'], async (req) => {
  const q = req.method === 'GET' ? req.query : (req.body ?? {});
  const m = await requireMember(req, q.companyId);

  if (req.method === 'GET') {
    if (!ADMINS.includes(m.role)) throw new HttpError(403, 'Only owners and admins can view the team.');
    const { data, error } = await db().from('company_members').select('user_id, role').eq('company_id', m.companyId);
    if (error) throw new HttpError(500, 'Could not load the team.');
    const members = await Promise.all((data ?? []).map(async (r) => {
      const { data: u } = await db().auth.admin.getUserById(r.user_id);
      const { data: p } = await db().from('profiles').select('first_name,last_name').eq('user_id', r.user_id).maybeSingle();
      return { userId: r.user_id as string, role: r.role as string, email: u.user?.email ?? '', name: [p?.first_name, p?.last_name].filter(Boolean).join(' '), verified: Boolean(u.user?.email_confirmed_at) };
    }));
    return { members };
  }

  if (!ADMINS.includes(m.role)) throw new HttpError(403, 'Only owners and admins can manage the team.');
  const body = req.body as Record<string, unknown>;
  const role = body.role;
  if (req.method !== 'DELETE' && !ROLES.includes(role as string)) throw new HttpError(400, 'Unknown role.');
  if (role === 'owner' && m.role !== 'owner') throw new HttpError(403, 'Only an owner can grant the owner role.');

  if (req.method === 'POST') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
    const redirectTo = `${appUrl(req)}/auth/callback`;
    const { data, error } = await db().auth.admin.inviteUserByEmail(email, { redirectTo });
    let userId = data?.user?.id;
    if (error) {
      // Already registered: look them up so they can be added without revealing anything extra to the caller beyond success.
      const { data: list } = await db().auth.admin.listUsers({ page: 1, perPage: 1000 });
      userId = list?.users.find((u) => u.email?.toLowerCase() === email)?.id;
      if (!userId) throw new HttpError(502, 'Invitation email could not be sent. Check the Supabase email settings.');
    }
    const { error: ins } = await db().from('company_members').upsert({ company_id: m.companyId, user_id: userId, role }, { onConflict: 'company_id,user_id', ignoreDuplicates: true });
    if (ins) throw new HttpError(500, 'Could not add the member.');
    return { ok: true };
  }

  const userId = body.userId;
  if (typeof userId !== 'string') throw new HttpError(400, 'userId is required.');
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
