import { useEffect, useState } from 'react';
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
import { takeAccess, type StatusResponse } from '@/features/billing/client';
import { AuthLayout } from './AuthLayout';
import { CheckEmail } from './VerifyEmail';

/** Redirects unauthenticated visitors to Sign in. The local test workspace (dev only) passes through. */
export function RequireAuth() {
  const { status, verified, user } = useAuth();
  const location = useLocation();
  // Signed-out visitors (and deployments without sign-in configured) get the public home page at '/'.
  if (location.pathname === '/' && (misconfigured || status === 'signed_out')) return <Landing />;
  if (misconfigured) return <NotConfigured />;
  if (!authConfigured) return <SessionProvider><SubscriptionGate local /></SessionProvider>;
  if (status === 'loading') return <BootScreen>Loading…</BootScreen>;
  if (status === 'unavailable') return <AuthLayout title="Ractify is not answering" subtitle="You are still signed in, but the server is taking too long to answer. Please try again in a minute.">
    <Button variant="primary" onClick={() => window.location.reload()}>Try again</Button>
  </AuthLayout>;
  if (status === 'signed_out') return <Navigate to="/signin" replace state={{ from: location.pathname + location.search }} />;
  if (!verified) return <CheckEmail email={user?.email ?? ''} signedIn />;
  return <SessionProvider><SubscriptionGate /></SessionProvider>;
}

// Remount the check after billing returns or the active company changes.
function SubscriptionGate({ local = false }: { local?: boolean }) {
  const { company } = useSession();
  const { pathname } = useLocation();
  if (/^\/(billing|account)\/?$/.test(pathname)) return <Outlet />;
  return <WorkspaceAccess key={company.id} local={local} />;
}

function WorkspaceAccess({ local }: { local: boolean }) {
  const { company, role } = useSession();
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let disposed = false;
    let pending = false;
    const check = async () => {
      if (pending) return;
      pending = true;
      try {
        const result = await takeAccess(company.id);
        if (typeof result?.hasAccess !== 'boolean') throw new Error();
        if (!disposed) { setStatus(result); setError(false); }
      } catch {
        if (!disposed && !local) setError(true);
      } finally { pending = false; }
    };
    void check();
    const timer = setInterval(check, 5 * 60_000);
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { disposed = true; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [company.id, local, attempt]);

  // Only when there was never an answer: a later check that fails keeps the last one, so a slow server never closes the map somebody is using.
  if (error && !status) return <AuthLayout title="We couldn’t verify your subscription" subtitle="Check your connection and try again.">
    <Button variant="primary" onClick={() => { setError(false); retry((n) => n + 1); }}>Try again</Button>
    <ButtonLink to="/billing">Open billing</ButtonLink>
  </AuthLayout>;
  if (!status) return local ? <Outlet /> : <BootScreen>Checking subscription…</BootScreen>;
  if (status.hasAccess) return <Outlet />;

  const manage = (role === 'owner' || role === 'admin') && status.canManage;
  const next = localStorage.getItem(NEXT_KEY);
  const selected = next?.startsWith('/billing?plan=') ? next : null;
  if (manage && selected && !status.subscription) return <Navigate replace to={selected} />;
  return (
    <AuthLayout title="Activate Ractify" subtitle={`An active subscription is required to open the Ractify map and Ractify AI for ${company.name}.`}>
      {manage ? <ButtonLink to="/billing" variant="primary">{status.subscription ? 'Review billing' : 'Choose your Ractify plan'}</ButtonLink>
        : <p className="notice">Ask your company owner or administrator to activate the subscription.</p>}
      <ButtonLink to="/account">Account settings</ButtonLink>
    </AuthLayout>
  );
}
