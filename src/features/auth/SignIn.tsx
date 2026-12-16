import { pageTitle } from '@/config/brand';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { useAuth } from '@/core/auth/AuthProvider';
import { authConfigured } from '@/core/auth/supabase';
import { isEmail } from '@/core/auth/passwords';
import { AuthLayout, FormMessage, PasswordField } from './AuthLayout';
import { NotConfigured } from './NotConfigured';

export function SignIn() {
  const { status, signIn, expired } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const nextParam = params.get('next');
  const planNext = nextParam?.startsWith('/billing?') ? nextParam : null; // plan chosen on the pricing page
  const from = planNext ?? (location.state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = pageTitle('Sign in'); }, []);

  if (!authConfigured) return <NotConfigured />;
  if (status === 'signed_in') return <Navigate to={from} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!isEmail(email)) { setError('Enter a valid email address.'); return; }
    setBusy(true); setError(null);
    const err = await signIn(email, password, remember);
    setBusy(false);
    if (err) setError(err); else { if (planNext) localStorage.setItem('app.next', planNext); navigate(from, { replace: true }); }
  }

  return (
    <AuthLayout title="Sign in to your workspace" subtitle="Welcome back. Your projects, maps and records are ready." footer={<>New to Ractify? <Link to={planNext ? `/signup?next=${encodeURIComponent(planNext)}` : '/signup'} className="link">Create an account</Link></>}>
      {(expired || params.get('reason') === 'expired') && <FormMessage kind="info">Your session ended. Please sign in again.</FormMessage>}
      {params.get('verified') && <FormMessage kind="success">Email verified. You can sign in now.</FormMessage>}
      {params.get('reset') && <FormMessage kind="success">Password updated. Sign in with your new password.</FormMessage>}
      <form onSubmit={submit} className="form" noValidate>
        <Field label="Work email"><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password" />
        <div className="auth__row">
          <label className="consent" title="Stay signed in on this device, even after closing the browser. Untick on shared or public computers.">
            <input type="checkbox" name="keep-signed-in" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Keep me signed in
          </label>
          <Link to="/forgot-password" className="link">Forgot password?</Link>
        </div>
        {!remember && <p className="auth__hint">You'll be signed out when you close your browser. Recommended on shared computers.</p>}
        {error && <FormMessage kind="error">{error}</FormMessage>}
        {error?.includes('verify your email') && <Link to={`/verify-email?email=${encodeURIComponent(email)}`} className="link">Resend verification email</Link>}
        <Button type="submit" variant="primary" disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</Button>
        <Link to="/forgot-username" className="link link--center">Forgot username?</Link>
      </form>
    </AuthLayout>
  );
}
