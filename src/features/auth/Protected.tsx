import { useCallback, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Button, ButtonLink } from '@/components/ui/Button';
import { useAuth } from '@/core/auth/AuthProvider';
import { authConfigured } from '@/core/auth/supabase';
import { misconfigured } from '@/config/runtime';
import { NotConfigured } from './NotConfigured';
import { Landing } from '@/features/landing/Landing';
import { BootScreen } from '@/components/ui/BrandMark';

export const NEXT_KEY = 'app.next';
import { SessionProvider, useSession } from '@/core/company/SessionProvider';
import { api, type StatusResponse } from '@/features/billing/client';
import { AuthLayout } from './AuthLayout';
import { CheckEmail } from './VerifyEmail';

/** Redirects unauthenticated visitors to Sign in. The local test workspace (dev only) passes through. */
export function RequireAuth() {
  const { status, verified, user } = useAuth();
  const location = useLocation();
  // Signed-out visitors (and deployments without sign-in configured) get the public home page at '/'.
  if (location.pathname === '/' && (misconfigured || status === 'signed_out')) return <Landing />;
  if (misconfigured) return <NotConfigured />;
  if (!authConfigured) return <SessionProvider><Outlet /></SessionProvider>;
  if (status === 'loading') return <BootScreen>Loading…</BootScreen>;
  if (status === 'signed_out') return <Navigate to="/signin" replace state={{ from: location.pathname + location.search }} />;
  if (!verified) return <CheckEmail email={user?.email ?? ''} signedIn />;
  return <SessionProvider><SubscriptionGate /></SessionProvider>;
}

const OPEN_PATHS = ['/billing', '/account'];

/**
 * UX gate only. The authoritative check is server-side: billing state is written solely by the
 * Stripe webhook, and /api routes call requireActiveSubscription() on every request.
 */
function SubscriptionGate() {
  const { company, role } = useSession();
  const { pathname } = useLocation();
  const [state, setState] = useState<{ s: 'loading' } | { s: 'ok' } | { s: 'blocked'; status: StatusResponse } | { s: 'error'; message: string }>({ s: 'loading' });

  const load = useCallback(() => {
    setState({ s: 'loading' });
    api<StatusResponse>(`/api/billing/status?companyId=${encodeURIComponent(company.id)}`)
      .then((status) => setState(status.hasAccess ? { s: 'ok' } : { s: 'blocked', status }))
      .catch((e: Error) => setState({ s: 'error', message: e.message }));
  }, [company.id]);
  useEffect(load, [load]);

  if (OPEN_PATHS.some((p) => pathname.startsWith(p))) return <Outlet />;
  if (state.s === 'loading') return <BootScreen>Checking subscription…</BootScreen>;
  if (state.s === 'error') return <AuthLayout title="We couldn’t verify your subscription"><p className="notice notice--warn" role="alert">{state.message}</p><Button onClick={load}>Try again</Button></AuthLayout>;
  if (state.s === 'blocked') {
    const sub = state.status.subscription;
    const manage = role === 'owner' || role === 'admin';
    return (
      <AuthLayout title={sub ? 'Your subscription is not active' : `Activate ${company.name}`} subtitle={sub ? `Status: ${sub.status.replace('_', ' ')}.` : 'Choose a plan to unlock your workspace.'}>
        {manage ? <ButtonLink to={localStorage.getItem(NEXT_KEY) ?? '/billing'} variant="primary">{sub ? 'Fix billing' : 'Choose a plan'}</ButtonLink> : <p className="notice">Ask your company owner or administrator to activate the subscription.</p>}
        <ButtonLink to="/account">Account settings</ButtonLink>
        <p className="sub" style={{ marginTop: 16, fontSize: 12 }}>Reference: {state.status.server ?? 'unknown'}{state.status.accessCheckError ? ` · check failed: ${state.status.accessCheckError}` : ''}</p>
      </AuthLayout>
    );
  }
  return <Outlet />;
}
