import { pageTitle } from '@/config/brand';
import { COMPANY_TYPES, isCompanyType } from '@/core/gis/companyType';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { companyCase, personCase } from '@/core/text/case';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { useAuth, friendlyAuthError } from '@/core/auth/AuthProvider';
import { authConfigured, sb } from '@/core/auth/supabase';
import { isEmail, passwordProblems } from '@/core/auth/passwords';
import { ROLES, ROLE_LABELS, type Role } from '@/core/auth/permissions';
import { useSession } from '@/core/company/SessionProvider';
import { api } from '@/features/billing/client';
import { FormMessage, PasswordField } from './AuthLayout';
import { checkLogo, uploadLogo } from './logo';
import { PendingInvitations } from './Invitations';

type Msg = { kind: 'success' | 'error'; text: string } | null;
const Msg = ({ m }: { m: Msg }) => (m ? <FormMessage kind={m.kind}>{m.text}</FormMessage> : null);

export function AccountSettings() {
  const { user: authUser } = useAuth();
  const { user, company, role, reload } = useSession();
  useEffect(() => { document.title = pageTitle('Account settings'); }, []);

  if (!authConfigured) return (
    <div className="stack"><h1>Account Settings</h1>
      <p className="notice notice--warn">Account settings need sign-in, which isn’t configured in this deployment. Set the Supabase environment variables to enable them.</p></div>
  );

  const admin = role === 'owner' || role === 'admin';
  return (
    <div className="stack">
      <div className="page-head"><div><p className="eyebrow">{company.name}</p><h1>Account Settings</h1><p className="lede">Signed in as {authUser?.email}. Your role here: {ROLE_LABELS[role]}.</p></div></div>
      <ProfileCard initialName={user.name} userId={user.id} />
      <EmailCard current={authUser?.email ?? ''} />
      <PasswordCard email={authUser?.email ?? ''} />
      <Card title="Invitations" subtitle="Invitations to join other company workspaces."><PendingInvitations onAccepted={(id) => reload(id)} emptyText="No pending invitations." /></Card>
      {admin && <CompanyCard />}
      {admin && <TeamCard />}
      <SessionsCard />
      <Card title="Privacy and your data" subtitle="Delete your account or workspace, get a copy of your data, or correct it.">
        <p className="sub">Requests are verified by email and completed within 45 days. Cancel a paid plan on the Billing page first.</p>
        <div className="op-actions"><a className="btn btn--secondary" href="/data-deletion" target="_blank" rel="noopener">Request data deletion or a copy</a><a className="btn btn--ghost" href="/privacy" target="_blank" rel="noopener">Privacy Policy</a></div>
      </Card>
    </div>
  );
}

function SessionsCard() {
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [m, setM] = useState<Msg>(null);
  async function everywhere() {
    setBusy(true); setM(null);
    const problem = await signOut('global');
    setBusy(false);
    if (problem) setM({ kind: 'error', text: problem });
  }
  return (
    <Card title="Sessions" subtitle="Sign out here, or end every active session on all devices.">
      <div className="op-actions"><Button onClick={() => void signOut()}>Sign out</Button><Button variant="danger" disabled={busy} onClick={() => void everywhere()}>{busy ? 'Signing out…' : 'Sign out everywhere'}</Button></div>
      <Msg m={m} />
    </Card>
  );
}

function ProfileCard({ initialName, userId }: { initialName: string; userId: string }) {
  const parts = initialName.split(' ');
  const [first, setFirst] = useState(parts[0] ?? '');
  const [last, setLast] = useState(parts.slice(1).join(' '));
  const [busy, setBusy] = useState(false);
  const [m, setM] = useState<Msg>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!first.trim() || !last.trim()) { setM({ kind: 'error', text: 'Enter your first and last name.' }); return; }
    setBusy(true);
    const { error } = await sb().from('profiles').update({ first_name: personCase(first.trim()), last_name: personCase(last.trim()) }).eq('user_id', userId);
    setBusy(false);
    setM(error ? { kind: 'error', text: 'Could not save your profile.' } : { kind: 'success', text: 'Profile saved. Your name updates everywhere after the next page load.' });
  }
  return (
    <Card title="Profile">
      <form onSubmit={save} className="form"><div className="form__grid">
        <Field label="First name"><input value={first} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" /></Field>
        <Field label="Last name"><input value={last} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" /></Field></div>
        <Msg m={m} /><div><Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</Button></div></form>
    </Card>
  );
}

function EmailCard({ current }: { current: string }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [m, setM] = useState<Msg>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!isEmail(email)) { setM({ kind: 'error', text: 'Enter a valid email address.' }); return; }
    setBusy(true);
    const { error } = await sb().auth.updateUser({ email: email.trim() }, { emailRedirectTo: `${window.location.origin}/auth/callback` });
    setBusy(false);
    setM(error ? { kind: 'error', text: friendlyAuthError(error.message, error.code) } : { kind: 'success', text: 'Confirmation emails were sent. Your sign-in email changes only after you confirm.' });
  }
  return (
    <Card title="Email" subtitle={`Current: ${current}`}>
      <form onSubmit={save} className="form"><Field label="New email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
        <Msg m={m} /><div><Button type="submit" disabled={busy || !email}>{busy ? 'Sending…' : 'Change email'}</Button></div></form>
    </Card>
  );
}

function PasswordCard({ email }: { email: string }) {
  const [cur, setCur] = useState(''); const [pw, setPw] = useState(''); const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [m, setM] = useState<Msg>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (passwordProblems(pw).length) { setM({ kind: 'error', text: 'New password does not meet all requirements.' }); return; }
    if (pw !== confirm) { setM({ kind: 'error', text: 'New passwords do not match.' }); return; }
    setBusy(true);
    const check = await sb().auth.signInWithPassword({ email, password: cur });
    if (check.error) { setBusy(false); setM({ kind: 'error', text: 'Your current password is incorrect.' }); return; }
    const { error } = await sb().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) { setM({ kind: 'error', text: friendlyAuthError(error.message, error.code) }); return; }
    setCur(''); setPw(''); setConfirm('');
    setM({ kind: 'success', text: 'Password updated.' });
  }
  return (
    <Card title="Password">
      <form onSubmit={save} className="form">
        <PasswordField label="Current password" value={cur} onChange={setCur} autoComplete="current-password" />
        <PasswordField label="New password" value={pw} onChange={setPw} autoComplete="new-password" showRules />
        <PasswordField label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        <Msg m={m} /><div><Button type="submit" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</Button></div></form>
    </Card>
  );
}

function CompanyCard() {
  const { company } = useSession();
  const [name, setName] = useState(company.name);
  const [ctype, setCtype] = useState<string>(company.companyType ?? '');
  const [logo, setLogo] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [m, setM] = useState<Msg>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) { setM({ kind: 'error', text: 'Enter a company name.' }); return; }
    const logoErr = logo ? checkLogo(logo) : null;
    if (logoErr) { setM({ kind: 'error', text: logoErr }); return; }
    setBusy(true);
    const cur = await sb().from('companies').select('settings').eq('id', company.id).maybeSingle();
    if (cur.error) { setBusy(false); setM({ kind: 'error', text: 'Could not save the company.' }); return; }
    const settings = { ...((cur.data?.settings as Record<string, unknown> | null) ?? {}), ...(isCompanyType(ctype) ? { companyType: ctype } : {}) };
    const { error } = await sb().from('companies').update({ name: companyCase(name.trim()), settings }).eq('id', company.id);
    if (error) { setBusy(false); setM({ kind: 'error', text: 'Could not save the company.' }); return; }
    try { if (logo) await uploadLogo(company.id, logo); setM({ kind: 'success', text: 'Company saved. Reload the page to see the change everywhere.' }); }
    catch (err) { setM({ kind: 'error', text: (err as Error).message }); }
    setBusy(false);
  }
  return (
    <Card title="Company profile">
      <form onSubmit={save} className="form">
        <Field label="Company name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Company type" hint="Sets which utilities new team members see first on the map. Each person's own layer and filter choices are kept."><select value={ctype} onChange={(e) => setCtype(e.target.value)}><option value="" disabled>Choose…</option>{COMPANY_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label} ({t.shows})</option>)}</select></Field>
        <Field label="Replace logo" hint="PNG, JPEG or WebP, up to 2 MB"><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} /></Field>
        <Msg m={m} /><div><Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving…' : 'Save company'}</Button></div></form>
    </Card>
  );
}

interface Member { userId: string; role: Role; email: string; name: string; verified: boolean }
interface Invite { id: string; email: string; role: Role; expires_at: string }

function TeamCard() {
  const { company, role: myRole, user } = useSession();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('crew');
  const [busy, setBusy] = useState(false);
  const [m, setM] = useState<Msg>(null);
  const load = useCallback(() => {
    api<{ members: Member[]; invitations: Invite[] }>(`/api/team?companyId=${encodeURIComponent(company.id)}`).then((r) => { setMembers(r.members); setInvites(r.invitations ?? []); setError(null); }, (e: Error) => setError(e.message));
  }, [company.id]);
  useEffect(load, [load]);

  async function call(method: string, body: object, ok: string) {
    setBusy(true); setM(null);
    try { const r = await api<{ message?: string }>('/api/team', { method, body: { companyId: company.id, ...body } }); setM({ kind: 'success', text: r.message ?? ok }); load(); }
    catch (e) { setM({ kind: 'error', text: (e as Error).message }); }
    setBusy(false);
  }
  const assignable = ROLES.filter((r) => r !== 'owner' || myRole === 'owner');

  return (
    <Card title="Team & roles" subtitle="Members can only see this company’s workspace. Roles are enforced on the server.">
      {error && <FormMessage kind="error">{error}</FormMessage>}
      {!members && !error && <p className="empty" role="status">Loading team…</p>}
      {members && (
        <div className="table-wrap"><table className="table"><thead><tr><th>Member</th><th>Role</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
          {members.map((mem) => (
            <tr key={mem.userId}>
              <td>{mem.name || mem.email}<div className="sub">{mem.email}{!mem.verified && ' · email not verified'}</div></td>
              <td><select aria-label={`Role for ${mem.email}`} value={mem.role} disabled={busy || (mem.role === 'owner' && myRole !== 'owner')} onChange={(e) => void call('PATCH', { userId: mem.userId, role: e.target.value }, 'Role updated.')}>
                {ROLES.map((r) => <option key={r} value={r} disabled={!assignable.includes(r)}>{ROLE_LABELS[r]}</option>)}</select></td>
              <td>{mem.userId !== user.id && <Button size="sm" variant="ghost" disabled={busy || (mem.role === 'owner' && myRole !== 'owner')} onClick={() => { if (window.confirm(`Remove ${mem.email} from ${company.name}?`)) void call('DELETE', { userId: mem.userId }, 'Member removed.'); }}>Remove</Button>}</td>
            </tr>))}
        </tbody></table></div>
      )}
      {invites.length > 0 && (
        <div className="stack-sm"><h3 className="h4">Pending invitations</h3>
          <ul className="list">{invites.map((i) => (
            <li key={i.id} className="list__item"><div className="list__grow">{i.email}<span className="sub">{ROLE_LABELS[i.role]} · expires {new Date(i.expires_at).toLocaleDateString()}</span></div>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void call('DELETE', { invitationId: i.id }, 'Invitation revoked.')}>Revoke</Button></li>))}
          </ul></div>
      )}
      <form className="form" onSubmit={(e) => { e.preventDefault(); void call('POST', { email, role }, 'Invitation sent.').then(() => setEmail('')); }}>
        <div className="form__grid">
          <Field label="Invite by email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
          <Field label="Role"><select value={role} onChange={(e) => setRole(e.target.value as Role)}>{assignable.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></Field>
        </div>
        <Msg m={m} /><div><Button type="submit" disabled={busy || !email}>{busy ? 'Working…' : 'Send invitation'}</Button></div>
      </form>
    </Card>
  );
}
