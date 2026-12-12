import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ClipboardList, Eye, Layers, Minus, Route } from 'lucide-react';
import { BRAND } from '@/config/brand';
import { ANNUAL_MONTHS_CHARGED, COMPARISON, ENTERPRISE, PLANS, type Plan } from '@/config/plans';
import { useAuth } from '@/core/auth/AuthProvider';
import { FEATURES } from '@/features/site/content';
import { CtaBand, FaqList, MarketingPage, PageHero } from '@/features/site/Pages';
import { Pill } from '@/features/landing/LandingLayout';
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
    <MarketingPage title="Pricing" description="Ractify plans for fiber, telecom and underground construction contractors: Starter, Professional, Business and Enterprise. Every plan includes every module.">
      <PageHero label="Pricing" title="Infrastructure intelligence, priced for the work ahead." lede="Every plan includes the complete platform: mapping, underground records, fiber, field, finance and closeout. Choose the plan that fits the size of your team.">
        <div style={{ display: 'flex', justifyContent: 'center' }} data-reveal>
          <div className="lp-toggle" role="radiogroup" aria-label="Billing period">
            {(['month', 'year'] as const).map((i) => (
              <button key={i} type="button" role="radio" aria-checked={interval === i} onClick={() => setInterval(i)}>
                {i === 'month' ? 'Monthly' : 'Annual'}
                {i === 'year' && maxSavingPct > 0 && <span className="lp-save">{12 - ANNUAL_MONTHS_CHARGED} months free</span>}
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
                <h2 id={`plan-${p.key}`} className="lp-h3">{p.name}</h2>
                <p className="lp-price__tag">{p.tagline}</p>
                <div className="lp-price__amt"><strong>{money(perMonth, s.currency)}</strong><span>/ month</span></div>
                <p className="lp-price__note">
                  {interval === 'year'
                    ? <>Billed {money(s.yearly, s.currency)} yearly{saving > 0 && <> · <strong style={{ color: '#4fd07a' }}>save {money(saving, s.currency)}</strong></>}</>
                    : <>Billed monthly</>}
                </p>
                <p className="lp-price__blurb">{p.blurb}</p>
                <ul className="lp-checks lp-green">{p.features.map((f) => <li key={f}><Check size={16} aria-hidden />{f}</li>)}</ul>
                <Link to={choose(p.key)} className={`lp-btn ${p.highlight ? 'lp-btn--red' : 'lp-btn--ghost'} lp-btn--block`}>Choose {p.name} <ArrowRight size={16} aria-hidden /></Link>
              </article>
            );
          })}
          <article className="lp-card lp-price" aria-labelledby="plan-enterprise" data-reveal style={{ ['--d' as string]: '.24s' }}>
            <h2 id="plan-enterprise" className="lp-h3">{ENTERPRISE.name}</h2>
            <p className="lp-price__tag">{ENTERPRISE.tagline}</p>
            <div className="lp-price__amt"><strong>Custom</strong></div>
            <p className="lp-price__note">Tailored to your organization</p>
            <p className="lp-price__blurb">{ENTERPRISE.blurb}</p>
            <ul className="lp-checks lp-green">{ENTERPRISE.features.map((f) => <li key={f}><Check size={16} aria-hidden />{f}</li>)}</ul>
            <SalesLink href={sales} className="lp-btn lp-btn--ghost lp-btn--block">Contact sales <ArrowRight size={16} aria-hidden /></SalesLink>
          </article>
        </div>
        <p className="lp-price__foot">Prices in US dollars, excluding applicable taxes. Payments are processed securely by Stripe. Change or cancel anytime from your Billing page.</p>
      </PageHero>

      <section className="lp-section lp-blue" aria-labelledby="modules-title">
        <div className="lp-wrap">
          <div className="lp-head" data-reveal><Pill color="blue">Included in every plan</Pill><h2 id="modules-title">The complete platform, from first locate to final closeout.</h2></div>
          <div className="lp-grid lp-grid--4">
            {FEATURES.map((f, i) => (
              <Link key={f.id} to={`/features#${f.id}`} className={`lp-card lp-module lp-${(['red', 'blue', 'green'] as const)[i % 3]}`} data-reveal style={{ ['--d' as string]: `${(i % 4) * 0.06}s` }}>
                <span className="lp-ico"><f.icon size={20} aria-hidden /></span>
                <h3>{f.title}</h3><p>{f.summary}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section lp-green lp-glow-bg" aria-labelledby="value-title">
        <div className="lp-wrap">
          <div className="lp-head" data-reveal><Pill color="green">Why contractors invest</Pill><h2 id="value-title">Know more before you dig. Run every job with the full picture.</h2></div>
          <div className="lp-grid lp-grid--2">
            {VALUE.map((v, i) => (
              <article key={v.title} className={`lp-card lp-benefit lp-${(['red', 'blue', 'green'] as const)[i % 3]}`} data-reveal>
                <span className="lp-ico"><v.icon size={20} aria-hidden /></span><div><h3>{v.title}</h3><p>{v.text}</p></div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section lp-red" aria-labelledby="compare">
        <div className="lp-wrap">
          <div className="lp-head" data-reveal><Pill>Compare plans</Pill><h2 id="compare">Every capability, side by side.</h2></div>
          <div className="lp-compare-wrap" tabIndex={0} aria-label="Plan comparison table, scrolls sideways on small screens" data-reveal>
            <table className="lp-compare">
              <thead>
                <tr>
                  <th scope="col"><span className="lp-sr">Capability</span></th>
                  {PLANS.map((p) => <th key={p.key} scope="col" className={p.highlight ? 'is-hot' : ''}>{p.name}</th>)}
                  <th scope="col">{ENTERPRISE.name}</th>
                </tr>
              </thead>
              {COMPARISON.map((g) => (
                <tbody key={g.group}>
                  <tr className="lp-compare__group"><th scope="colgroup" colSpan={5}>{g.group}</th></tr>
                  {g.rows.map((r) => (
                    <tr key={r.label}>
                      <th scope="row">{r.label}</th>
                      {r.values.map((v, i) => (
                        <td key={i} className={PLANS[i]?.highlight ? 'is-hot' : ''}>
                          {v === true ? <Check size={18} className="lp-yes" aria-label="Included" />
                            : v === false ? <Minus size={18} className="lp-no" aria-label="Not included" />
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

      <section className="lp-section lp-blue" aria-labelledby="billing-faq">
        <div className="lp-wrap">
          <div className="lp-head" data-reveal><Pill color="blue">Billing</Pill><h2 id="billing-faq">Billing questions</h2></div>
          <FaqList items={BILLING_FAQ} />
          <p className="lp-price__foot">More questions? See the <Link to="/faq">FAQ</Link> or <Link to="/contact">contact us</Link>.</p>
        </div>
      </section>

      <CtaBand title="Running a multi-division or prime-contractor operation?" text="Talk with us about custom user limits, deployment requirements, integrations with your existing systems and dedicated onboarding for your teams." />
    </MarketingPage>
  );
}
