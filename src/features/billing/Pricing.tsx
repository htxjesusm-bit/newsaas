import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { ButtonLink } from '@/components/ui/Button';
import { useAuth } from '@/core/auth/AuthProvider';
import { SiteLayout } from '@/features/site/SiteLayout';
import { api, money, PLAN_COPY, type Interval, type PlansResponse } from './client';

/** Public pricing. Prices come live from Stripe; nothing is charged here (checkout happens on the Billing page). */
export function Pricing() {
  const [interval, setInterval] = useState<Interval>('month');
  const [data, setData] = useState<PlansResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { status } = useAuth();

  useEffect(() => {
    api<PlansResponse>('/api/billing/plans', { auth: false }).then(setData).catch((e: Error) => setError(e.message));
  }, []);

  const annualSaving = (key: string) => {
    const m = data?.prices[`${key}:month`], y = data?.prices[`${key}:year`];
    if (!m || !y || m.currency !== y.currency) return null;
    const pct = Math.round((1 - y.amount / (m.amount * 12)) * 100);
    return pct > 0 ? pct : null;
  };
  const next = (key: string) => `/billing?plan=${key}&interval=${interval}`;

  return (
    <SiteLayout title="Pricing">
      <section className="site__section">
        <div className="site__wrap pricing">
          <header className="pricing__head">
            <p className="eyebrow">Pricing</p>
            <h1>Simple plans for every size of contractor</h1>
            <p className="lede">One subscription per company workspace. Change plans or cancel anytime from your Billing page.</p>
            <div className="seg" role="group" aria-label="Billing interval">
              {(['month', 'year'] as const).map((i) => (
                <button key={i} type="button" className={`seg__btn${interval === i ? ' is-active' : ''}`} aria-pressed={interval === i} onClick={() => setInterval(i)}>
                  {i === 'month' ? 'Monthly' : 'Annual'}
                </button>
              ))}
            </div>
          </header>

          {error && <p className="notice notice--warn" role="alert">Live pricing is unavailable right now. Please try again later.</p>}
          {data && !data.stripeConfigured && <p className="notice notice--warn">Prices will appear here once payments are configured.</p>}

          <div className="pricing__grid" aria-busy={!data && !error}>
            {PLAN_COPY.map((p) => {
              const price = data?.prices[`${p.key}:${interval}`];
              const save = interval === 'year' ? annualSaving(p.key) : null;
              return (
                <section key={p.key} className={`card pricing__plan${p.highlight ? ' is-highlight' : ''}`} aria-labelledby={`plan-${p.key}`}>
                  {p.highlight && <Badge tone="neutral">Most popular</Badge>}
                  <h2 id={`plan-${p.key}`}>{p.name}</h2>
                  <p className="sub">{p.blurb}</p>
                  <p className="pricing__price">
                    {!data && !error ? <span className="sub">Loading…</span> : price ? <><strong>{money(price.amount, price.currency)}</strong><span className="sub"> / {interval === 'month' ? 'month' : 'year'}</span></> : <Badge tone="neutral">Price not available</Badge>}
                  </p>
                  {save && <p className="sub">Save {save}% vs. monthly</p>}
                  <ul className="pricing__list">{p.features.map((f) => <li key={f}><Check size={16} aria-hidden /> {f}</li>)}</ul>
                  {price
                    ? <ButtonLink variant={p.highlight ? 'primary' : 'secondary'} to={status === 'signed_in' ? next(p.key) : `/signup?next=${encodeURIComponent(next(p.key))}`}>Choose {p.name}</ButtonLink>
                    : <ButtonLink variant="secondary" to="/contact">Contact us</ButtonLink>}
                </section>
              );
            })}
          </div>
          <p className="sub pricing__note">Prices are in US dollars and exclude applicable taxes. Payments are processed securely by Stripe. This subscription is separate from your project budgets and job costing in the app.</p>
        </div>
      </section>
    </SiteLayout>
  );
}
