import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/core/auth/AuthProvider';
import { AuthLayout } from './AuthLayout';

/** Landing page for email links (verification, sign-in link). The Supabase client consumes the token from the URL. */
export function AuthCallback() {
  const { status } = useAuth();
  useEffect(() => { document.title = 'Signing in · FiberOps'; }, []);
  if (status === 'signed_in') return <Navigate to="/" replace />;
  if (status === 'signed_out') return <Navigate to="/signin?verified=1" replace />;
  return <AuthLayout title="Confirming…"><p className="empty" role="status">One moment…</p></AuthLayout>;
}
