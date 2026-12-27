import { COMPANY_TYPES, isCompanyType } from '@/core/gis/companyType';
import { pageTitle } from '@/config/brand';
import { companyCase, personCase } from '@/core/text/case';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { useAuth, friendlyAuthError } from '@/core/auth/AuthProvider';
import { authConfigured, sb } from '@/core/auth/supabase';
import { isEmail, passwordProblems } from '@/core/auth/passwords';
import { AuthLayout, FormMessage, PasswordField, SelectedPlan } from './AuthLayout';
import { NotConfigured } from './NotConfigured';
import { CheckEmail } from './VerifyEmail';

export function SignUp() {
  const { status } = useAuth();
  const [f, setF] = useState({ first: '', last: '', business: '', companyType: '', email: '', password: '', confirm: '' });
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  useEffect(() => { document.title = pageTitle('Create account'); }, []);
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  if (!authConfigured) return <NotConfigured />;
  const next = new URLSearchParams(window.location.search).get('next');
  if (next?.startsWith('/billing?')) localStorage.setItem('app.next', next);
  if (status === 'signed_in') return <Navigate to="/" replace />;
  if (sent) return <CheckEmail email={f.email} />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.first.trim()) er.first = 'Enter your first name.';
    if (!f.last.trim()) er.last = 'Enter your last name.';
    if (f.business.trim().length < 2) er.business = 'Enter your business name.';
    if (!isCompanyType(f.companyType)) er.companyType = 'Choose the kind of work your company does.';
    if (!isEmail(f.email)) er.email = 'Enter a valid work email.';
    if (passwordProblems(f.password).length) er.password = 'Password does not meet all requirements.';
    if (f.confirm !== f.password) er.confirm = 'Passwords do not match.';
    if (!terms) er.terms = 'You must accept the terms to continue.';
    setErrors(er); setError(null);
    if (Object.keys(er).length) return;
    setBusy(true);
    const { data, error: err } = await sb().auth.signUp({
      email: f.email.trim(), password: f.password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: { first_name: personCase(f.first.trim()), last_name: personCase(f.last.trim()), business_name: companyCase(f.business.trim()), company_type: f.companyType, terms_accepted_at: new Date().toISOString() },
      },
    });
    setBusy(false);
    if (err && (err.code === 'user_already_exists' || /already (been )?registered|already exists/i.test(err.message))) {
      setError('An account with this email already exists. Sign in instead, or reset your password.'); return;
    }
    if (err) { setError(friendlyAuthError(err.message, err.code)); return; }
    // Instant sign-up (email confirmation off): Supabase returns a session and the signed-in redirect above takes
    // the new user straight to company setup. With confirmation on, show "check your email".
    if (!data.session) setSent(true);
  }

  return (
    <AuthLayout wide title="Create your Ractify account" subtitle="Set up your company, complete secure checkout and launch Ractify." footer={<>Already have an account? <Link to={next?.startsWith('/billing?') ? `/signin?next=${encodeURIComponent(next)}` : '/signin'} className="link">Sign in</Link></>}>
      <SelectedPlan next={next} />
      <form onSubmit={submit} className="form" noValidate>
        <fieldset className="lp-auth__group">
          <legend>About you</legend>
          <div className="form__grid">
            <Field label="First name" error={errors.first}><input value={f.first} onChange={(e) => set('first')(e.target.value)} autoComplete="given-name" required /></Field>
            <Field label="Last name" error={errors.last}><input value={f.last} onChange={(e) => set('last')(e.target.value)} autoComplete="family-name" required /></Field>
          </div>
        </fieldset>
        <fieldset className="lp-auth__group">
          <legend>Your company</legend>
          <Field label="Business name" error={errors.business}><input value={f.business} onChange={(e) => set('business')(e.target.value)} autoComplete="organization" required /></Field>
          <Field label="Company type" hint="Sets which utilities your team sees first. You can change it later." error={errors.companyType}><select value={f.companyType} onChange={(e) => set('companyType')(e.target.value)} required><option value="" disabled>Choose…</option>{COMPANY_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></Field>
        </fieldset>
        <fieldset className="lp-auth__group">
          <legend>Sign-in details</legend>
          <Field label="Work email" error={errors.email}><input type="email" value={f.email} onChange={(e) => set('email')(e.target.value)} autoComplete="email" required /></Field>
          <PasswordField label="Password" value={f.password} onChange={set('password')} autoComplete="new-password" showRules error={errors.password} />
          <PasswordField label="Confirm password" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" error={errors.confirm} />
        </fieldset>
        <label className="consent"><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} /> <span>I agree to the <Link to="/terms" className="link" target="_blank">Terms of Service</Link> and <Link to="/privacy" className="link" target="_blank">Privacy Policy</Link></span></label>
        {errors.terms && <span className="field__error" role="alert">{errors.terms}</span>}
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <Button loading={busy} type="submit" variant="primary" disabled={busy}>Create account</Button>
      </form>
    </AuthLayout>
  );
}
