import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Users } from 'lucide-react';
import { ANNUAL_MONTHS_CHARGED, PLANS, type Plan } from '@/config/plans';
import { useAuth } from '@/core/auth/AuthProvider';
import { api, money, type Interval, type PlansResponse } from './client';

interface Shown { monthly: number; yearly: number; currency: string }

export function PlanSelection({ overview = false }: { overview?: boolean }) {
  const Heading = overview ? 'h3' : 'h2';
  const [interval, setInterval] = useState<Interval>('month');
  const [data, setData] = useState<PlansResponse | null>(null);
  const { status } = useAuth();

  useEffect(() => {
    if (overview) return;
    api<PlansResponse>('/api/billing/plans', { auth: false }).then(setData).catch(() => setData(null));
  }, [overview]);

  /** Stripe's live prices when configured; otherwise the published list price (see src/config/plans.ts). */
  const priceFor = useMemo(() => (p: Plan): Shown => {
    const m = data?.prices[`${p.key}:month`], y = data?.prices[`${p.key}:year`];
    if (m && y && m.currency === y.currency) return { monthly: m.amount, yearly: y.amount, currency: m.currency };
    return { monthly: p.listMonthly * 100, yearly: p.listMonthly * ANNUAL_MONTHS_CHARGED * 100, currency: 'usd' };
  }, [data]);

  const maxSavingPct = Math.max(...PLANS.map((p) => { const s = priceFor(p); return Math.floor((1 - s.yearly / (s.monthly * 12)) * 100); }));
  const next = (key: string) => `/billing?plan=${key}&interval=${interval}`;
  const choose = (key: string) => (status === 'signed_in' ? next(key) : `/signup?next=${encodeURIComponent(next(key))}`);

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'center' }} data-reveal>
        <div className="lp-toggle" role="radiogroup" aria-label="Billing period">
          {(['month', 'year'] as const).map((i) => (
            <button key={i} type="button" role="radio" aria-checked={interval === i} tabIndex={interval === i ? 0 : -1}
                onKeyDown={(event) => {
                  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
                  event.preventDefault();
                  const target = event.key === 'Home' ? 'month' : event.key === 'End' ? 'year' : i === 'month' ? 'year' : 'month';
                  setInterval(target);
                  event.currentTarget.parentElement?.querySelectorAll('button')[target === 'month' ? 0 : 1]?.focus();
                }} onClick={() => setInterval(i)}>
              {i === 'month' ? 'Monthly' : 'Annual'}
              {i === 'year' && maxSavingPct > 0 && <span className="lp-save">Save up to {maxSavingPct}%</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="lp-prices">
        {PLANS.map((p, idx) => {
          const s = priceFor(p);
          const perMonth = interval === 'year' ? Math.round(s.yearly / 12) : s.monthly;
          const saving = s.monthly * 12 - s.yearly;
          return (
            <article key={p.key} className={`lp-card lp-price${p.highlight ? ' lp-price--hot' : ''}`} aria-labelledby={`plan-${p.key}`} data-reveal style={{ ['--d' as string]: `${idx * 0.08}s` }}>
              {p.highlight && <span className="lp-price__flag">Recommended</span>}
              <Heading id={`plan-${p.key}`} className="lp-h3">{p.name}</Heading>
              <p className="lp-price__tag"><Users size={16} aria-hidden /> Up to {p.seats} team members</p>
              <div className="lp-price__amt"><strong>{money(perMonth, s.currency)}</strong><span>/ month</span></div>
              <p className="lp-price__note">
                {interval === 'year'
                  ? <>Billed {money(s.yearly, s.currency)} yearly{saving > 0 && <> · <strong style={{ color: '#4fd07a' }}>save {money(saving, s.currency)}</strong></>}</>
                  : <>Billed monthly</>}
              </p>
              <Link to={choose(p.key)} className={`lp-btn ${p.highlight ? 'lp-btn--red' : 'lp-btn--ghost'} lp-btn--block`}>Select {p.name} <ArrowRight size={16} aria-hidden /></Link>
              <p className="lp-price__blurb">{p.blurb}</p>
              <ul className="lp-checks lp-green">{p.features.filter((f) => f !== `Up to ${p.seats} team members`).map((f) => <li key={f}><Check size={16} aria-hidden />{f}</li>)}</ul>
            </article>
          );
        })}
      </div>
    </>
  );
}
