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
import { TrialProvider } from '@/features/billing/TrialContext';
import { formatTrialEnd } from '@/features/billing/trial';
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
  if (status === 'signed_out') return <Navigate to="/signin" replace state={{ from: location.pathname + location.search }} />;
  if (!verified) return <CheckEmail email={user?.email ?? ''} signedIn />;
  return <SessionProvider><SubscriptionGate /></SessionProvider>;
}

const OPEN_PATHS = ['/billing', '/account'];

/**
 * UX gate only. The authoritative check is server-side: billing state is written solely by the
 * Stripe webhook, trial dates only by the database, and /api routes call requireActiveSubscription() on every
 * request. Status is asked for again every 30 minutes and when the window regains focus, so an ending trial or a new
 * subscription shows without a reload. In the local test workspace (`local`) nothing waits for the answer and a
 * missing billing service simply means no trial information.
 */
function SubscriptionGate({ local = false }: { local?: boolean }) {
  const { company, role } = useSession();
  const { pathname } = useLocation();
  const [state, setState] = useState<{ s: 'loading' } | { s: 'ok'; status: StatusResponse | null } | { s: 'blocked'; status: StatusResponse } | { s: 'error'; message: string }>(local ? { s: 'ok', status: null } : { s: 'loading' });
  const [offsetMs, setOffset] = useState(0);

  const load = useCallback((quiet = false) => {
    if (!quiet && !local) setState({ s: 'loading' });
    const sent = Date.now();
    api<StatusResponse>(`/api/billing/status?companyId=${encodeURIComponent(company.id)}`)
      .then((status) => {
        if (!status || typeof status.hasAccess !== 'boolean') throw new Error('No billing status.');
        if (status.serverNow) setOffset(Date.parse(status.serverNow) - (sent + Date.now()) / 2);
        setState(status.hasAccess ? { s: 'ok', status } : { s: 'blocked', status });
      })
      .catch((e: Error) => { if (local) setState({ s: 'ok', status: null }); else if (!quiet) setState({ s: 'error', message: e.message }); });
  }, [company.id, local]);
  useEffect(() => load(), [load]);
  useEffect(() => {
    const t = setInterval(() => load(true), 30 * 60_000);
    const f = () => { if (document.visibilityState === 'visible') load(true); };
    document.addEventListener('visibilitychange', f);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); };
  }, [load]);

  const manage = role === 'owner' || role === 'admin';
  const status = state.s === 'ok' || state.s === 'blocked' ? state.status : null;
  const ctx = { status, offsetMs, refresh: () => load(true), companyId: company.id, canManage: manage };
  if (OPEN_PATHS.some((p) => pathname.startsWith(p))) return <TrialProvider value={ctx}><Outlet /></TrialProvider>;
  if (state.s === 'loading') return <BootScreen>Checking subscription…</BootScreen>;
  if (state.s === 'error') return <AuthLayout title="We couldn’t verify your subscription"><p className="notice notice--warn" role="alert">{state.message}</p><Button onClick={() => load()}>Try again</Button></AuthLayout>;
  if (state.s === 'blocked') {
    const sub = state.status.subscription;
    const trial = state.status.trial;
    if (trial?.status === 'expired' && !(sub && ['active', 'trialing', 'past_due'].includes(sub.status))) return <TrialEnded endsAt={trial.endsAt} startedAt={trial.startedAt} manage={manage} reference={state.status.server} />;
    return (
      <AuthLayout title={sub ? 'Your subscription is not active' : `Activate ${company.name}`} subtitle={sub ? `Status: ${sub.status.replace('_', ' ')}.` : 'Choose a plan to unlock your workspace.'}>
        {manage ? <ButtonLink to={localStorage.getItem(NEXT_KEY) ?? '/billing'} variant="primary">{sub ? 'Fix billing' : 'Choose a plan'}</ButtonLink> : <p className="notice">Ask your company owner or administrator to activate the subscription.</p>}
        <ButtonLink to="/account">Account settings</ButtonLink>
        <p className="sub" style={{ marginTop: 16, fontSize: 12 }}>Reference: {state.status.server ?? 'unknown'}{state.status.accessCheckError ? ` · check failed: ${state.status.accessCheckError}` : ''}</p>
      </AuthLayout>
    );
  }
  return <TrialProvider value={ctx}><Outlet /></TrialProvider>;
}

/** Shown when the 7-day trial is over: what happened, that nothing was lost, and how to continue. */
function TrialEnded({ endsAt, startedAt, manage, reference }: { endsAt: string; startedAt: string; manage: boolean; reference?: string }) {
  const { company } = useSession();
  return (
    <AuthLayout title="Your free trial has ended" subtitle={`The 7-day free trial for ${company.name} ended on ${formatTrialEnd(new Date(endsAt))}.`}>
      <div className="trial-ended">
        <p>Everything is kept: your account, company settings, saved map views, filters, projects and records. Nothing has been deleted. Choose a plan and you pick up exactly where you left off.</p>
        <ul className="trial-ended__list">
          <li>Trial started {new Date(startedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</li>
          <li>Account status: Trial expired</li>
        </ul>
      </div>
      {manage ? <ButtonLink to="/billing" variant="primary">Choose a plan</ButtonLink> : <p className="notice">Ask your company owner or an administrator to choose a plan.</p>}
      <ButtonLink to="/account">Account settings</ButtonLink>
      <p className="sub" style={{ marginTop: 16, fontSize: 12 }}>Reference: {reference ?? 'unknown'}</p>
    </AuthLayout>
  );
}
