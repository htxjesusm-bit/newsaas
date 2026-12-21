import { pageTitle } from '@/config/brand';
import { COMPANY_TYPES, isCompanyType } from '@/core/gis/companyType';
import { useEffect, useState, type FormEvent } from 'react';
import { companyCase, placeCase } from '@/core/text/case';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { useAuth } from '@/core/auth/AuthProvider';
import { sb } from '@/core/auth/supabase';
import type { User } from '@/core/data/types';
import { AuthLayout, FormMessage } from './AuthLayout';
import { CheckEmail } from './VerifyEmail';
import { checkLogo, uploadLogo } from './logo';
import { PendingInvitations } from './Invitations';

const TIMEZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'];

export function Onboarding({ user, onDone }: { user: User; onDone: (companyId: string) => void }) {
  const { verified, signOut } = useAuth();
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [timezone, setTimezone] = useState('America/Chicago');
  const [companyType, setCompanyType] = useState('');
  const [logo, setLogo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = pageTitle('Set up your company');
    sb().auth.getUser().then(({ data }) => { const t = data.user?.user_metadata?.company_type; if (isCompanyType(t)) setCompanyType((c) => c || t); });
    sb().from('profiles').select('business_name').eq('user_id', user.id).maybeSingle().then(({ data }) => { if (data?.business_name) setName((n) => n || data.business_name); });
  }, [user.id]);

  if (!verified) return <CheckEmail email={user.email} signedIn />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) { setError('Enter your company name.'); return; }
    if (!isCompanyType(companyType)) { setError('Choose your company type.'); return; }
    const logoErr = logo ? checkLogo(logo) : null;
    if (logoErr) { setError(logoErr); return; }
    setBusy(true); setError(null);
    const { data, error: err } = await sb().rpc('create_company', { p_name: companyCase(name.trim()), p_settings: { location: placeCase(location.trim()), timezone, units: 'imperial', companyType, aiAssistant: true } });
    if (err || typeof data !== 'string') { setBusy(false); setError('Could not create your company. Please try again.'); return; }
    if (logo) { try { await uploadLogo(data, logo); } catch { /* company exists; logo can be added later in Account settings */ } }
    onDone(data);
  }

  return (
    <AuthLayout title="Set up your company" subtitle={`Welcome, ${user.name}. This creates your private workspace, and you become its owner.`} footer={<button className="link" onClick={() => void signOut()}>Sign out</button>}>
      <section className="stack-sm">
        <h2 className="h3">Joining Your Employer’s Workspace?</h2>
        <PendingInvitations onAccepted={onDone} emptyText="No invitations for your email yet. If your company uses this software, ask its owner or administrator to invite this email address. Otherwise, create your own workspace below." />
      </section>
      <hr className="divider" />
      <form onSubmit={submit} className="form" noValidate>
        <Field label="Company name"><input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="organization" /></Field>
        <Field label="Company type" hint="Sets which utilities your team sees first on the map."><select value={companyType} onChange={(e) => setCompanyType(e.target.value)} required><option value="" disabled>Choose…</option>{COMPANY_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></Field>
        <Field label="Headquarters" hint="City and state, e.g. Houston, TX"><input value={location} onChange={(e) => setLocation(e.target.value)} /></Field>
        <Field label="Time zone"><select value={timezone} onChange={(e) => setTimezone(e.target.value)}>{TIMEZONES.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label="Logo (optional)" hint="PNG, JPEG or WebP, up to 2 MB. You can change it later."><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} /></Field>
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Creating workspace…' : 'Create workspace'}</Button>
      </form>
    </AuthLayout>
  );
}
