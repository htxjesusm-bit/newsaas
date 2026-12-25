import { pageTitle } from '@/config/brand';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { friendlyAuthError } from '@/core/auth/AuthProvider';
import { authConfigured, sb } from '@/core/auth/supabase';
import { isEmail, passwordProblems } from '@/core/auth/passwords';
import { AuthLayout, FormMessage, PasswordField } from './AuthLayout';
import { NotConfigured } from './NotConfigured';

type Mode = 'password' | 'username';

function RequestForm({ mode }: { mode: Mode }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { document.title = pageTitle(`${mode === 'password' ? 'Reset password' : 'Forgot username'}`); }, [mode]);
  if (!authConfigured) return <NotConfigured />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!isEmail(email)) { setError('Enter a valid email address.'); return; }
    setBusy(true); setError(null);
    const redirect = `${window.location.origin}/${mode === 'password' ? 'reset-password' : 'auth/callback'}`;
    const { error: err } = mode === 'password'
      ? await sb().auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect })
      : await sb().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false, emailRedirectTo: redirect } });
    setBusy(false);
    // Only rate-limit/network problems are surfaced; the same message is shown whether or not an account exists.
    if (err && (err.status === 429 || /rate|fetch|network/i.test(err.message))) { setError(friendlyAuthError(err.message, err.code)); return; }
    setDone(true);
  }

  const copy = mode === 'password'
    ? { title: 'Reset your Ractify password', sub: 'Enter your work email and we’ll send a secure reset link.', btn: 'Send reset link' }
    : { title: 'Forgot your Ractify username?', sub: 'Your username is the work email you registered with. Enter it and we’ll email a one-time sign-in link to that address if an account exists.', btn: 'Email me a sign-in link' };

  return (
    <AuthLayout title={copy.title} subtitle={copy.sub} footer={<Link to="/signin" className="link">Back to sign in</Link>}>
      {done ? <FormMessage kind="success">If an account exists for that email, we sent instructions to it. The link expires soon, so check your inbox (and spam) now.</FormMessage> : (
        <form onSubmit={submit} className="form" noValidate>
          <Field label="Work email"><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
          {error && <FormMessage kind="error">{error}</FormMessage>}
          <Button loading={busy} type="submit" variant="primary" disabled={busy || !email}>{copy.btn}</Button>
        </form>
      )}
    </AuthLayout>
  );
}
export const ForgotPassword = () => <RequestForm mode="password" />;
export const ForgotUsername = () => <RequestForm mode="username" />;

export function ResetPassword() {
  const navigate = useNavigate();
  const invited = new URLSearchParams(window.location.search).has('invited');
  const [ready, setReady] = useState<boolean | null>(null);
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    document.title = pageTitle('New password');
    if (!authConfigured) return;
    const { data } = sb().auth.onAuthStateChange((event) => { if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') setReady(true); });
    sb().auth.getSession().then(({ data: s }) => setReady((r) => r ?? Boolean(s.session)));
    const t = setTimeout(() => setReady((r) => r ?? false), 3000);
    return () => { data.subscription.unsubscribe(); clearTimeout(t); };
  }, []);
  if (!authConfigured) return <NotConfigured />;
  if (ready === null) return <AuthLayout title="Verifying link…"><p className="empty" role="status">One moment…</p></AuthLayout>;
  if (!ready) return <AuthLayout title="Link expired or invalid" footer={<Link to="/signin" className="link">Back to sign in</Link>}><FormMessage kind="error">This reset link is invalid or has expired.</FormMessage><Link to="/forgot-password" className="link">Request a new link</Link></AuthLayout>;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (passwordProblems(pw).length) { setError('Password does not meet all requirements.'); return; }
    if (pw !== confirm) { setError('Passwords do not match.'); return; }
    setBusy(true); setError(null);
    const { error: err } = await sb().auth.updateUser({ password: pw });
    if (err) { setBusy(false); setError(friendlyAuthError(err.message, err.code)); return; }
    await sb().auth.signOut();
    navigate('/signin?reset=1', { replace: true });
  }
  return (
    <AuthLayout title={invited ? 'Welcome to Ractify. Choose your password' : 'Choose a new password'} subtitle={invited ? 'Your team invited you to Ractify. Set a password, then sign in to accept the invitation.' : undefined}>
      <form onSubmit={submit} className="form" noValidate>
        <PasswordField label="New password" value={pw} onChange={setPw} autoComplete="new-password" showRules />
        <PasswordField label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <Button loading={busy} type="submit" variant="primary" disabled={busy}>Update password</Button>
      </form>
    </AuthLayout>
  );
}
