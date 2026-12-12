import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Check, ClipboardList, Eye, Layers, Minus, Route, ShieldCheck } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { BRAND } from '@/config/brand';
import { ANNUAL_MONTHS_CHARGED, COMPARISON, ENTERPRISE, PLANS, type Plan } from '@/config/plans';
import { useAuth } from '@/core/auth/AuthProvider';
import { FEATURES } from '@/features/site/content';
import { SiteLayout } from '@/features/site/SiteLayout';
import { api, money, type Interval, type PlansResponse } from './client';

/** Business value, stated without promises: no guaranteed savings, no capability the product lacks. */
const VALUE = [
  { icon: Route, title: 'Better-informed excavation planning', text: 'See recorded utilities, bore paths and structures on one map, each labeled by how far it can be trusted, and screen designs against recorded utilities before crews mobilize. It supports 811 locates and potholing; it never replaces them.' },
  { icon: Layers, title: 'Less time hunting for records', text: 'Permits, locate tickets, as-builts, splice records, test results and photos stay with the project they belong to, so research starts in one place instead of inboxes and shared drives.' },
  { icon: Eye, title: 'Every project in view', text: 'Readiness, schedule, field production and job cost for every active job on one dashboard, with smart checks that show the rule and the numbers behind each alert.' },
  { icon: ClipboardList, title: 'Organized from bid to closeout', text: 'Estimates, daily reports, change orders, inspections and a printable closeout package, so the work is documented while it happens rather than reconstructed afterwards.' },
];

const BILLING_FAQ = [
  { q: 'Can I change or cancel my plan?', a: 'Yes. Owners and admins can upgrade, downgrade or cancel from the Billing page at any time. Plan changes are prorated by Stripe. A cancellation takes effect at the end of the period you have already paid for.' },
  { q: 'What counts as a team member?', a: 'Each person with their own sign-in to your company workspace, plus open invitations. Office staff, foremen, field crews and read-only viewers each count as one.' },
  { q: 'How does annual billing work?', a: `Annual plans are billed once a year at ${ANNUAL_MONTHS_CHARGED} times the monthly price, for twelve months of service.` },
  { q: 'How do I pay?', a: 'By card, through our payment processor Stripe. Card details are handled by Stripe and never stored on our servers. Prices are in US dollars and exclude applicable taxes.' },
];

interface Shown { monthly: number; yearly: number; currency: string }

/** Internal routes use the router; mailto links are plain anchors. */
function SalesLink({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  return href.startsWith('/') ? <Link to={href} className={className}>{children}</Link> : <a href={href} className={className}>{children}</a>;
}

export function Pricing() {
  const [interval, setInterval] = useState<Interval>('year');
  const [data, setData] = useState<PlansResponse | null>(null);
  const { status } = useAuth();

  useEffect(() => {
    api<PlansResponse>('/api/billing/plans', { auth: false }).then(setData).catch(() => setData(null));
  }, []);

  /** Stripe's live prices when configured; otherwise the published list price (see src/config/plans.ts). */
  const priceFor = useMemo(() => (p: Plan): Shown => {
    const m = data?.prices[`${p.key}:month`], y = data?.prices[`${p.key}:year`];
    if (m && y && m.currency === y.currency) return { monthly: m.amount, yearly: y.amount, currency: m.currency };
    return { monthly: p.listMonthly * 100, yearly: p.listMonthly * ANNUAL_MONTHS_CHARGED * 100, currency: 'usd' };
  }, [data]);

  const maxSavingPct = Math.max(...PLANS.map((p) => { const s = priceFor(p); return Math.floor((1 - s.yearly / (s.monthly * 12)) * 100); }));
  const next = (key: string) => `/billing?plan=${key}&interval=${interval}`;
  const choose = (key: string) => (status === 'signed_in' ? next(key) : `/signup?next=${encodeURIComponent(next(key))}`);
  const sales = BRAND.salesEmail ? `mailto:${BRAND.salesEmail}?subject=${encodeURIComponent(`${BRAND.name} Enterprise`)}` : '/contact';

  return (
    <SiteLayout title="Pricing">
      <section className="pr-hero">
        <div className="site__wrap pr-hero__inner">
          <p className="pr-eyebrow">Pricing</p>
          <h1>Infrastructure intelligence, priced for the work ahead</h1>
          <p className="pr-lede">Every plan includes the complete platform: mapping, underground records, fiber, field, finance and closeout. Choose the plan that fits the size of your team.</p>
          <div className="pr-toggle" role="radiogroup" aria-label="Billing period">
            {(['month', 'year'] as const).map((i) => (
              <button key={i} type="button" role="radio" aria-checked={interval === i} className={`pr-toggle__btn${interval === i ? ' is-active' : ''}`} onClick={() => setInterval(i)}>
                {i === 'month' ? 'Monthly' : 'Annual'}
                {i === 'year' && maxSavingPct > 0 && <span className="pr-toggle__save">Save up to {maxSavingPct}%</span>}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="pr-plans">
        <div className="site__wrap">
          <div className="pr-grid">
            {PLANS.map((p) => {
              const s = priceFor(p);
              const perMonth = interval === 'year' ? Math.round(s.yearly / 12) : s.monthly;
              const saving = s.monthly * 12 - s.yearly;
              return (
                <article key={p.key} className={`pr-card${p.highlight ? ' pr-card--featured' : ''}`} aria-labelledby={`plan-${p.key}`}>
                  {p.highlight && <span className="pr-card__flag">Recommended</span>}
                  <header>
                    <h2 id={`plan-${p.key}`} className="pr-card__name">{p.name}</h2>
                    <p className="pr-card__tagline">{p.tagline}</p>
                  </header>
                  <div className="pr-price">
                    <span className="pr-price__amount">{money(perMonth, s.currency)}</span>
                    <span className="pr-price__unit">/ month</span>
                  </div>
                  <p className="pr-price__note">
                    {interval === 'year'
                      ? <>Billed {money(s.yearly, s.currency)} yearly{saving > 0 && <> · <strong>save {money(saving, s.currency)}</strong></>}</>
                      : <>Billed monthly</>}
                  </p>
                  <p className="pr-card__blurb">{p.blurb}</p>
                  <ButtonLink to={choose(p.key)} variant={p.highlight ? 'primary' : 'secondary'} className="pr-card__cta">
                    Choose {p.name} <ArrowRight size={16} aria-hidden />
                  </ButtonLink>
                  <ul className="pr-list">
                    {p.features.map((f) => <li key={f}><Check size={16} aria-hidden /> <span>{f}</span></li>)}
                  </ul>
                </article>
              );
            })}
            <article className="pr-card pr-card--enterprise" aria-labelledby="plan-enterprise">
              <header>
                <h2 id="plan-enterprise" className="pr-card__name">{ENTERPRISE.name}</h2>
                <p className="pr-card__tagline">{ENTERPRISE.tagline}</p>
              </header>
              <div className="pr-price"><span className="pr-price__amount">Custom</span></div>
              <p className="pr-price__note">Tailored to your organization</p>
              <p className="pr-card__blurb">{ENTERPRISE.blurb}</p>
              <SalesLink href={sales} className="btn btn--secondary btn--md pr-card__cta">Contact sales <ArrowRight size={16} aria-hidden /></SalesLink>
              <ul className="pr-list">
                {ENTERPRISE.features.map((f) => <li key={f}><Check size={16} aria-hidden /> <span>{f}</span></li>)}
              </ul>
            </article>
          </div>
          <p className="pr-fineprint">Prices in US dollars, excluding applicable taxes. Payments are processed securely by Stripe. Change or cancel anytime from your Billing page.</p>
        </div>
      </section>

      <section className="pr-section">
        <div className="site__wrap">
          <div className="pr-section__head">
            <p className="pr-eyebrow pr-eyebrow--dark">Included in every plan</p>
            <h2>The complete platform, from first locate to final closeout</h2>
          </div>
          <ul className="pr-modules">
            {FEATURES.map((f) => (
              <li key={f.id}>
                <Link to={`/features#${f.id}`} className="pr-module">
                  <span className="pr-module__icon" aria-hidden><f.icon size={20} /></span>
                  <span><strong>{f.title}</strong><span className="pr-module__text">{f.summary}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="pr-section pr-section--alt">
        <div className="site__wrap">
          <div className="pr-section__head">
            <p className="pr-eyebrow pr-eyebrow--dark">Why contractors invest</p>
            <h2>Know more before you dig. Run every job with the full picture.</h2>
          </div>
          <div className="pr-value">
            {VALUE.map((v) => (
              <div key={v.title} className="pr-value__item">
                <span className="pr-value__icon" aria-hidden><v.icon size={22} /></span>
                <h3>{v.title}</h3>
                <p>{v.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="pr-section" aria-labelledby="compare">
        <div className="site__wrap">
          <div className="pr-section__head">
            <p className="pr-eyebrow pr-eyebrow--dark">Compare plans</p>
            <h2 id="compare">Every capability, side by side</h2>
          </div>
          <div className="pr-compare-wrap" tabIndex={0} aria-label="Plan comparison table, scrolls sideways on small screens">
            <table className="pr-compare">
              <thead>
                <tr>
                  <th scope="col"><span className="sr-only">Capability</span></th>
                  {PLANS.map((p) => <th key={p.key} scope="col" className={p.highlight ? 'is-featured' : ''}>{p.name}</th>)}
                  <th scope="col">{ENTERPRISE.name}</th>
                </tr>
              </thead>
              {COMPARISON.map((g) => (
                <tbody key={g.group}>
                  <tr className="pr-compare__group"><th scope="colgroup" colSpan={5}>{g.group}</th></tr>
                  {g.rows.map((r) => (
                    <tr key={r.label}>
                      <th scope="row">{r.label}</th>
                      {r.values.map((v, i) => (
                        <td key={i} className={PLANS[i]?.highlight ? 'is-featured' : ''}>
                          {v === true ? <Check size={18} className="pr-yes" aria-label="Included" />
                            : v === false ? <Minus size={18} className="pr-no" aria-label="Not included" />
                            : v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </div>
      </section>

      <section className="pr-enterprise">
        <div className="site__wrap pr-enterprise__inner">
          <div>
            <p className="pr-eyebrow">Enterprise</p>
            <h2>Running a multi-division or prime-contractor operation?</h2>
            <p>Talk with us about custom user limits, deployment requirements, integrations with your existing systems and dedicated onboarding for your teams.</p>
          </div>
          <div className="pr-enterprise__cta">
            <SalesLink href={sales} className="btn btn--primary btn--md pr-btn-lg"><Building2 size={18} aria-hidden /> Contact sales</SalesLink>
            <Link to="/security" className="pr-enterprise__link"><ShieldCheck size={16} aria-hidden /> Review our security practices</Link>
          </div>
        </div>
      </section>

      <section className="pr-section">
        <div className="site__wrap site__narrow">
          <div className="pr-section__head"><h2>Billing questions</h2></div>
          <dl className="pr-faq">
            {BILLING_FAQ.map((f) => <div key={f.q}><dt>{f.q}</dt><dd>{f.a}</dd></div>)}
          </dl>
          <p className="sub">More questions? See the <Link className="link" to="/faq">FAQ</Link> or <Link className="link" to="/contact">contact us</Link>.</p>
        </div>
      </section>
    </SiteLayout>
  );
}
