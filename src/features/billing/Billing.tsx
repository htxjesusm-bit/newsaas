import { BRAND, pageTitle } from '@/config/brand';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { useSession } from '@/core/company/SessionProvider';
import { api, authConfigured, isPaid, money, PLAN_COPY, type Interval, type PlanKey, type PlansResponse, type StatusResponse } from './client';
import { daysText, formatTrialEnd, trialView } from './trial';

const STATUS_TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = { active: 'success', trialing: 'success', past_due: 'warning', unpaid: 'danger', canceled: 'neutral', incomplete: 'warning', incomplete_expired: 'neutral', paused: 'neutral' };
const date = (s: string | null) => (s ? new Date(s).toLocaleDateString('en-US', { dateStyle: 'medium' }) : '—');

export function Billing() {
  const { company } = useSession();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [plans, setPlans] = useState<PlansResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | { plan: PlanKey; interval: Interval }>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [endTrialOpen, setEndTrialOpen] = useState(false);
  const checkout = params.get('checkout');

  const load = useCallback(async () => {
    setError(null);
    try {
      const [s, p] = await Promise.all([
        api<StatusResponse>(`/api/billing/status?companyId=${encodeURIComponent(company.id)}`),
        api<PlansResponse>('/api/billing/plans', { auth: false }),
      ]);
      setStatus(s); setPlans(p);
    } catch (e) { setError((e as Error).message); }
  }, [company.id]);

  useEffect(() => {
    document.title = pageTitle('Billing');
  }, []);

  useEffect(() => { if (authConfigured) { setStatus(null); void load(); } }, [load]);

  // After a successful redirect, the webhook may land a moment later: poll briefly.
  useEffect(() => {
    if (checkout !== 'success' || isPaid(status)) return;
    const t = setTimeout(() => void load(), 2500);
    return () => clearTimeout(t);
  }, [checkout, status, load]);

  async function act(name: string, path: string, body: object, redirect = false) {
    setBusy(name); setError(null);
    try {
      const out = await api<{ url?: string }>(path, { method: 'POST', body: { companyId: company.id, ...body } });
      if (redirect && out.url) { localStorage.removeItem('app.next'); window.location.assign(out.url); return; }
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(null); setConfirm(null); setCancelOpen(false); setEndTrialOpen(false); }
  }

  const sub = status?.subscription;
  const wanted = params.get('plan') as PlanKey | null;
  const wantedInterval: Interval = params.get('interval') === 'year' ? 'year' : 'month';
  const wantedPlan = PLAN_COPY.find((p) => p.key === wanted) ?? null;
  const [shownInterval, setShownInterval] = useState<Interval>(wantedInterval);

  if (!authConfigured) {
    return (
      <div className="stack">
        <h1>Billing</h1>
        <p className="notice notice--warn">Billing sign-in is not configured. Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (a Supabase project is required for secure, server-enforced subscriptions), then redeploy.</p>
        <ButtonLink to="/pricing">View pricing</ButtonLink>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <p className="eyebrow">{company.name}</p>
          <h1>Billing &amp; subscription</h1>
          <p className="lede">Your Ractify software subscription.</p>
        </div>
      </div>

      {checkout === 'success' && <p className="notice" role="status">Thanks! Checkout completed. {isPaid(status) ? <>Your subscription is active. <ButtonLink to="/" variant="primary" size="sm">Go to your dashboard</ButtonLink></> : 'Waiting for Stripe to confirm your subscription… this usually takes a few seconds.'} <button className="link" onClick={() => setParams({})}>Dismiss</button></p>}
      {checkout === 'cancelled' && <p className="notice" role="status">Checkout was cancelled. You have not been charged. <button className="link" onClick={() => setParams({})}>Dismiss</button></p>}
      {status?.access === 'developer' && (
        <p className="notice" role="status"><strong>Developer access is on.</strong> Subscription checks are bypassed for your account only. Customers still need a plan.</p>
      )}
      {status?.access === 'exempt' && <p className="notice" role="status">This company is billing-exempt, so no subscription is needed.</p>}
      {status?.trial && !isPaid(status) && status.access !== 'exempt' && (() => {
        const v = trialView(status, Date.now(), status.serverNow ? Date.parse(status.serverNow) - Date.now() : 0);
        if (!v) return null;
        return v.phase === 'trial'
          ? <p className="notice" role="status"><b>Free trial · {daysText(v.daysLeft)}.</b> Your trial ends {formatTrialEnd(v.endsAt)}. Subscribe now and billing starts when the trial ends{Date.parse(status.trial.endsAt) - Date.now() <= 48 * 3600_000 ? ' (within the last 48 hours of a trial, billing starts right away)' : ''}; nothing changes in your workspace.</p>
          : <p className="notice notice--warn" role="status"><b>Your free trial has ended</b> ({formatTrialEnd(v.endsAt)}). Your data is kept. Choose a plan below to continue.</p>;
      })()}
      {error && <p className="notice notice--warn" role="alert"><AlertTriangle size={16} aria-hidden /> {error}</p>}
      {sub && (sub.status === 'past_due' || sub.status === 'unpaid') && (
        <p className="notice notice--warn" role="alert"><AlertTriangle size={16} aria-hidden /> Your latest payment failed. Update your payment method in the billing portal to avoid losing access.</p>
      )}

      {!status && !error ? <p className="empty" role="status">Loading billing…</p> : status && (
        <>
          <Card title="Current plan">
            {sub ? (
              <dl className="facts">
                <div><dt>Plan</dt><dd>{PLAN_COPY.find((p) => p.key === sub.plan)?.name ?? sub.plan ?? 'Unrecognized price'} {sub.interval ? `(${sub.interval === 'year' ? 'annual' : 'monthly'})` : ''}</dd></div>
                <div><dt>Status</dt><dd><Badge tone={STATUS_TONE[sub.status] ?? 'neutral'}>{sub.status.replace('_', ' ')}</Badge></dd></div>
                <div><dt>{sub.cancelAtPeriodEnd ? 'Access ends' : 'Renews'}</dt><dd>{date(sub.currentPeriodEnd)}</dd></div>
              </dl>
            ) : <p className="sub">No subscription yet. Choose a plan below.</p>}
            {sub?.cancelAtPeriodEnd && <p className="notice">Cancellation scheduled. You keep access until the date above.</p>}
            {status.canManage ? (
              <div className="op-actions">
                {sub && <Button disabled={busy !== null} onClick={() => void act('portal', '/api/billing/portal', {}, true)} icon={<ExternalLink size={16} />}>{busy === 'portal' ? 'Opening…' : 'Manage payment method & invoices'}</Button>}
                {sub && !sub.cancelAtPeriodEnd && ['active', 'trialing', 'past_due'].includes(sub.status) && <Button variant="danger" disabled={busy !== null} onClick={() => setCancelOpen(true)}>{sub.status === 'trialing' ? 'Cancel trial' : 'Cancel subscription'}</Button>}
                {!sub && status.trial?.status === 'active' && <Button variant="danger" disabled={busy !== null} onClick={() => setEndTrialOpen(true)}>Cancel free trial</Button>}
                {sub?.cancelAtPeriodEnd && <Button disabled={busy !== null} onClick={() => void act('resume', '/api/billing/cancel', { resume: true })}>{busy === 'resume' ? 'Resuming…' : 'Resume subscription'}</Button>}
              </div>
            ) : <p className="sub">Only company owners and admins can change billing. Your role: {status.role}.</p>}
          </Card>

          {status.canManage && plans && (
            <Card title={isPaid(status) ? 'Change plan' : 'Choose a plan'} subtitle="Prices are read live from Stripe. Upgrades and downgrades are prorated by Stripe."
              action={<div className="seg" role="radiogroup" aria-label="Billing period">{(['month', 'year'] as const).map((i) => (
                <button key={i} type="button" role="radio" aria-checked={shownInterval === i} className={`seg__btn${shownInterval === i ? ' is-active' : ''}`} onClick={() => setShownInterval(i)}>{i === 'month' ? 'Monthly' : 'Annual'}</button>))}</div>}>
              {!plans.stripeConfigured && <p className="notice notice--warn">Payments are not configured yet, so plans cannot be purchased right now.</p>}
              {wantedPlan && !isPaid(status) && plans.prices[`${wantedPlan.key}:${wantedInterval}`] && (
                <div className="billing-next">
                  <div><strong>You selected {wantedPlan.name}, billed {wantedInterval === 'year' ? 'annually' : 'monthly'}</strong>
                    <span className="sub">{money(plans.prices[`${wantedPlan.key}:${wantedInterval}`].amount, plans.prices[`${wantedPlan.key}:${wantedInterval}`].currency)} per {wantedInterval === 'year' ? 'year' : 'month'}. You will enter payment details on Stripe’s secure checkout page.</span></div>
                  <Button variant="primary" disabled={busy !== null} onClick={() => void act('checkout', '/api/billing/checkout', { plan: wantedPlan.key, interval: wantedInterval }, true)}>{busy === 'checkout' ? 'Redirecting…' : 'Continue to secure checkout'}</Button>
                </div>
              )}
              <div className="pricing__grid">
                {PLAN_COPY.map((p) => {
                  const i = shownInterval;
                  const price = plans.prices[`${p.key}:${i}`];
                  const current = sub?.plan === p.key && sub.interval === i && isPaid(status);
                  return (
                    <div key={p.key} className={`card pricing__plan${(wanted === p.key && wantedInterval === i) || current ? ' is-highlight' : ''}`}>
                      <h3>{p.name}</h3>
                      <p className="sub">{p.tagline} Up to {p.seats} team members.</p>
                      <p className="pricing__price">{price ? <><strong>{money(price.amount, price.currency)}</strong> <span className="sub">/ {i === 'year' ? 'year' : 'month'}</span></> : <Badge tone="neutral">Not available</Badge>}</p>
                      <Button variant={current ? 'secondary' : 'primary'} disabled={!price || current || busy !== null}
                        onClick={() => (isPaid(status) ? setConfirm({ plan: p.key, interval: i }) : void act('checkout', '/api/billing/checkout', { plan: p.key, interval: i }, true))}>
                        {current ? 'Current plan' : isPaid(status) ? `Switch to ${p.name}` : busy === 'checkout' ? 'Redirecting…' : `Subscribe to ${p.name}`}
                      </Button>
                    </div>
                  );
                })}
              </div>
              <p className="sub">Need more than {Math.max(...PLAN_COPY.map((p) => p.seats))} team members or custom terms? <a className="link" href={BRAND.salesEmail ? `mailto:${BRAND.salesEmail}` : '/contact'}>Contact us</a>.</p>
            </Card>
          )}

          <Card title="Payment history" subtitle="Invoices for your subscription.">
            {status.payments.length === 0 ? <p className="empty">No payments recorded yet.</p> : (
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Date</th><th>Description</th><th>Amount</th><th>Status</th><th>Invoice</th></tr></thead>
                <tbody>{status.payments.map((p) => (
                  <tr key={p.id}>
                    <td>{date(p.occurred_at)}</td><td>{p.description ?? 'Subscription'}</td><td>{money(p.amount_cents, p.currency)}</td>
                    <td><Badge tone={p.status === 'paid' ? 'success' : ['failed', 'disputed', 'dispute_lost'].includes(p.status) ? 'danger' : p.status === 'open' ? 'warning' : 'neutral'}>{p.status.replace('_', ' ')}</Badge></td>
                    <td>{p.hosted_invoice_url ? <a className="link" href={p.hosted_invoice_url} target="_blank" rel="noreferrer">{p.status === 'open' || p.status === 'failed' ? 'Pay' : 'View'}</a> : '—'}</td>
                  </tr>))}</tbody>
              </table></div>
            )}
          </Card>
        </>
      )}

      {confirm && (
        <Modal title="Change plan?" onClose={() => setConfirm(null)} footer={<>
          <Button variant="ghost" onClick={() => setConfirm(null)}>Keep current plan</Button>
          <Button variant="primary" disabled={busy !== null} onClick={() => void act('change', '/api/billing/change', confirm, true)}>{busy === 'change' ? 'Changing…' : 'Confirm change'}</Button></>}>
          <p>Switch to <strong>{PLAN_COPY.find((p) => p.key === confirm.plan)?.name}</strong> ({confirm.interval === 'year' ? 'annual' : 'monthly'}). An upgrade charges the prorated difference to your saved payment method now. A downgrade leaves a credit toward your next invoices. Downgrades need your team to fit the new plan’s member limit.</p>
        </Modal>
      )}
      {cancelOpen && (
        <Modal title={sub?.status === 'trialing' ? 'Cancel trial?' : 'Cancel subscription?'} onClose={() => setCancelOpen(false)} footer={<>
          <Button variant="ghost" onClick={() => setCancelOpen(false)}>Keep subscription</Button>
          <Button variant="danger" disabled={busy !== null} onClick={() => void act('cancel', '/api/billing/cancel', {})}>{busy === 'cancel' ? 'Cancelling…' : sub?.status === 'trialing' ? 'Cancel before billing starts' : 'Cancel at period end'}</Button></>}>
          {sub?.status === 'trialing'
            ? <p>You will not be charged. You keep full access until your trial ends on {date(sub.currentPeriodEnd)}. You can resume any time before then.</p>
            : <p>You keep full access until {date(sub?.currentPeriodEnd ?? null)}. You can resume any time before then.</p>}
        </Modal>
      )}
      {endTrialOpen && (
        <Modal title="Cancel free trial?" onClose={() => setEndTrialOpen(false)} footer={<>
          <Button variant="ghost" onClick={() => setEndTrialOpen(false)}>Keep trial</Button>
          <Button variant="danger" disabled={busy !== null} onClick={() => void act('endTrial', '/api/billing/cancel', { endTrial: true })}>{busy === 'endTrial' ? 'Cancelling…' : 'End trial now'}</Button></>}>
          <p>Your free trial ends now and the workspace is locked until you choose a plan. Nothing has been charged, and your data is kept.</p>
        </Modal>
      )}
    </div>
  );
}

