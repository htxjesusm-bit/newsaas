import { pageTitle } from '@/config/brand';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { useAuth, friendlyAuthError } from '@/core/auth/AuthProvider';
import { authConfigured, sb } from '@/core/auth/supabase';
import { AuthLayout, FormMessage } from './AuthLayout';
import { NotConfigured } from './NotConfigured';

export function CheckEmail({ email, signedIn }: { email: string; signedIn?: boolean }) {
  const { signOut } = useAuth();
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const [wait, setWait] = useState(0);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait((w) => w - 1), 1000); return () => clearTimeout(t); }, [wait]);

  async function resend() {
    setState('sending');
    const { error } = await sb().auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${window.location.origin}/auth/callback` } });
    if (error && !/already|registered/i.test(error.message)) { setState('error'); setMsg(friendlyAuthError(error.message, error.code)); return; }
    setState('sent'); setWait(60);
  }

  return (
    <AuthLayout title="Check your email" subtitle={`If ${email || 'that address'} can be used to create an account, we sent a verification link. Open it to activate your Ractify account.`}
      footer={signedIn ? <button className="link" onClick={() => void signOut()}>Sign out</button> : <Link to="/signin" className="link">Back to sign in</Link>}>
      {state === 'sent' && <FormMessage kind="success">If your account is awaiting verification, a new email is on its way.</FormMessage>}
      {state === 'error' && <FormMessage kind="error">{msg}</FormMessage>}
      <Button loading={state === 'sending'} onClick={resend} disabled={!email || state === 'sending' || wait > 0}>{wait > 0 ? `Resend in ${wait}s` : 'Resend verification email'}</Button>
      <p className="sub">Can’t find it? Check spam, and make sure the address is spelled correctly.</p>
    </AuthLayout>
  );
}

/** Standalone page used from Sign in when an unverified account tries to sign in. */
export function VerifyEmail() {
  const [params] = useSearchParams();
  useEffect(() => { document.title = pageTitle('Verify email'); }, []);
  if (!authConfigured) return <NotConfigured />;
  return <CheckEmail email={params.get('email') ?? ''} />;
}
