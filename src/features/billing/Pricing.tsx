import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { api, money, PLAN_COPY, type Interval, type PlansResponse } from './client';

export function Pricing() {
  const [interval, setInterval] = useState<Interval>('month');
  const [data, setData] = useState<PlansResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    document.title = 'Pricing · FiberOps';
    api<PlansResponse>('/api/billing/plans', { auth: false }).then(setData).catch((e: Error) => setError(e.message));
  }, []);

  return (
    <main className="pricing">
      <header className="pricing__head">
        <Link to="/" className="link">← Back to app</Link>
        <p className="eyebrow">FiberOps pricing</p>
        <h1>Simple plans for fiber and telecom contractors</h1>
        <p className="lede">Subscriptions are billed to your company by FiberOps. This is separate from your project finances and job costing.</p>
        <div className="seg" role="group" aria-label="Billing interval">
          {(['month', 'year'] as const).map((i) => (
            <button key={i} type="button" className={`seg__btn${interval === i ? ' is-active' : ''}`} aria-pressed={interval === i} onClick={() => setInterval(i)}>
              {i === 'month' ? 'Monthly' : 'Annual'}
            </button>
          ))}
        </div>
      </header>

      {error && <p className="notice notice--warn" role="alert">Live pricing is unavailable: {error}</p>}
      {data && !data.stripeConfigured && <p className="notice notice--warn">Billing is not configured yet. Prices will appear once Stripe is set up.</p>}

      <div className="pricing__grid" aria-busy={!data && !error}>
        {PLAN_COPY.map((p) => {
          const price = data?.prices[`${p.key}:${interval}`];
          return (
            <section key={p.key} className="card pricing__plan" aria-labelledby={`plan-${p.key}`}>
              <h2 id={`plan-${p.key}`}>{p.name}</h2>
              <p className="sub">{p.blurb}</p>
              <p className="pricing__price">
                {!data && !error ? <span className="sub">Loading…</span> : price ? <><strong>{money(price.amount, price.currency)}</strong><span className="sub"> / {interval === 'month' ? 'month' : 'year'}</span></> : <Badge tone="neutral">Price not available</Badge>}
              </p>
              <ul className="pricing__list">
                {p.features.map((f) => <li key={f}><Check size={16} aria-hidden /> {f}</li>)}
              </ul>
              <Button variant="primary" disabled={!price} onClick={() => navigate(`/billing?plan=${p.key}&interval=${interval}`)}>
                {price ? `Choose ${p.name}` : 'Unavailable'}
              </Button>
            </section>
          );
        })}
      </div>
    </main>
  );
}
