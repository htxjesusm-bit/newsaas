import { pageTitle } from '@/config/brand';
import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import type { EmailOtpType } from '@supabase/supabase-js';
import { authConfigured, sb } from '@/core/auth/supabase';
import { AuthLayout, FormMessage } from './AuthLayout';

const TYPES: EmailOtpType[] = ['signup', 'invite', 'recovery', 'email_change', 'magiclink', 'email'];

/**
 * Landing page for every Supabase email link (see docs/DEPLOYMENT.md, "Email templates").
 * Links carry a one-time token hash that is verified here, so they work even when opened on a different
 * device or browser than the one that requested them (which the PKCE code exchange cannot do).
 */
export function AuthConfirm() {
  const [params] = useSearchParams();
  const [state, setState] = useState<'working' | 'error' | { to: string }>('working');

  useEffect(() => {
    document.title = pageTitle('Confirming…');
    const token_hash = params.get('token_hash');
    const type = params.get('type') as EmailOtpType | null;
    if (!authConfigured || !token_hash || !type || !TYPES.includes(type)) { setState('error'); return; }
    sb().auth.verifyOtp({ token_hash, type }).then(({ error }) => {
      if (error) { setState('error'); return; }
      setState({ to: type === 'recovery' ? '/reset-password' : type === 'invite' ? '/reset-password?invited=1' : '/' });
    });
  }, [params]);

  if (typeof state === 'object') return <Navigate to={state.to} replace />;
  if (state === 'error') {
    return (
      <AuthLayout title="This link is invalid or has expired" footer={<Link to="/signin" className="link">Back to sign in</Link>}>
        <FormMessage kind="error">Email links work once and expire. Request a new one from the sign-in page.</FormMessage>
        <Link to="/forgot-password" className="link">Request a new password reset link</Link>
      </AuthLayout>
    );
  }
  return <AuthLayout title="Confirming…"><p className="empty" role="status">One moment…</p></AuthLayout>;
}
