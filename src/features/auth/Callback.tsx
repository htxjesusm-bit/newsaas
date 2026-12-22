import { pageTitle } from '@/config/brand';
import { useEffect } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '@/core/auth/AuthProvider';
import { linkError } from '@/core/auth/supabase';
import { AuthLayout } from './AuthLayout';

/** Landing page for email links (verification, sign-in link). The Supabase client consumes the token from the URL. */
export function AuthCallback() {
  const { status } = useAuth();
  useEffect(() => { document.title = pageTitle('Signing in'); }, []);
  if (linkError && status !== 'signed_in') {
    return (
      <AuthLayout title="This link didn’t work" footer={<Link to="/signin" className="link">Go to sign in</Link>}>
        <p className="notice notice--warn" role="alert">{/expired|invalid/i.test(linkError) ? 'The link has expired or was already used. Sign in, or request a new email from the sign-in page.' : linkError}</p>
      </AuthLayout>
    );
  }
  if (status === 'signed_in') return <Navigate to="/" replace />;
  if (status === 'signed_out' || status === 'unavailable') return <Navigate to="/signin?verified=1" replace />;
  return <AuthLayout title="Confirming…"><p className="empty" role="status">One moment…</p></AuthLayout>;
}
