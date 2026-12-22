import { PlanSelection } from './PlanSelection';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ClipboardList, Eye, Layers, Minus, Route } from 'lucide-react';
import { ANNUAL_MONTHS_CHARGED, COMPARISON, PLANS } from '@/config/plans';
import { FEATURES } from '@/features/site/content';
import { FaqList, MarketingPage, PageHero } from '@/features/site/Pages';
import { Pill } from '@/features/landing/LandingLayout';

/** Business value, stated without promises: no guaranteed savings, no capability the product lacks. */
const VALUE = [
  { icon: Route, title: 'Better-informed excavation planning', text: 'Check position confidence before deciding where to investigate. Always request 811 locates and verify conditions in the field before excavation.' },
  { icon: Layers, title: 'Faster record review', text: 'Keep permits, locate tickets, as-built drawings and test results with each project.' },
  { icon: Eye, title: 'Review potential conflicts', text: 'Compare planned bores and trenches with mapped lines to identify crossings that need field verification.' },
  { icon: ClipboardList, title: 'Field documentation', text: 'Save field observations, photos and recorded positions with the project while the crew is on site.' },
];

const BILLING_FAQ = [
  { q: 'Can I change or cancel my plan?', a: 'Yes. Owners and admins can upgrade, downgrade or cancel from the Billing page at any time. Plan changes are prorated by Stripe. A cancellation takes effect at the end of the period you have already paid for.' },
  { q: 'What counts as a team member?', a: 'Each person with their own sign-in to your company workspace, plus open invitations. Office staff, foremen, field crews and read-only viewers each count as one.' },
  { q: 'How does annual billing work?', a: `Annual plans are billed once a year at ${ANNUAL_MONTHS_CHARGED} times the monthly price, for twelve months of service.` },
  { q: 'How do I pay?', a: 'By card, through our payment processor Stripe. Card details are handled by Stripe and never stored on our servers. Prices are in US dollars and exclude applicable taxes.' },
];

export function Pricing() {
  return (
    <MarketingPage title="Pricing" description="Ractify plans for fiber, telecom and underground construction contractors: Starter, Professional and Enterprise. Every plan includes every module.">
      <PageHero label="Pricing" title="Select your plan" lede="All plans include 2D and 3D maps, utility records, conflict screening and Ractify AI.">
        <PlanSelection />
        <p className="lp-price__foot">Prices are in USD before applicable taxes. Stripe processes payment at checkout. Plans renew automatically until canceled. Manage your subscription in Billing.</p>
      </PageHero>

      <section className="lp-section lp-blue" aria-labelledby="modules-title">
        <div className="lp-wrap">
          <div className="lp-head" data-reveal><Pill color="blue">Included in every plan</Pill><h2 id="modules-title">Tools for planning and fieldwork.</h2></div>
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
          <div className="lp-head" data-reveal><Pill color="green">Why contractors invest</Pill><h2 id="value-title">Plan work before crews mobilize.</h2></div>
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
          <div className="lp-head" data-reveal><Pill>Compare plans</Pill><h2 id="compare">Team limits and features</h2></div>
          <div className="lp-compare-wrap" tabIndex={0} aria-label="Plan comparison table, scrolls sideways on small screens" data-reveal>
            <table className="lp-compare">
              <thead>
                <tr>
                  <th scope="col"><span className="lp-sr">Capability</span></th>
                  {PLANS.map((p) => <th key={p.key} scope="col" className={p.highlight ? 'is-hot' : ''}>{p.name}</th>)}
                </tr>
              </thead>
              {COMPARISON.map((g) => (
                <tbody key={g.group}>
                  <tr className="lp-compare__group"><th scope="colgroup" colSpan={4}>{g.group}</th></tr>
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

      <section className="lp-section lp-head"><h2>Need more than 25 team members?</h2><Link className="lp-btn lp-btn--red" to="/contact">Contact sales <ArrowRight size={18} aria-hidden /></Link></section>
    </MarketingPage>
  );
}
