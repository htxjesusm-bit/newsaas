import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Check, ClipboardCheck, FileLock2, History, KeyRound, Lock, Mail, Plus, Radar, Route, CreditCard, ShieldCheck, HardHat, Users,
} from 'lucide-react';
import { BRAND } from '@/config/brand';
import { LandingLayout, Pill, useMeta } from '@/features/landing/LandingLayout';
import { IndustryArt, type Industry } from '@/features/landing/visuals';
import { MapTour } from '@/features/landing/Showcase';
import { ContactForm } from '@/features/landing/ContactForm';
import { FAQ, FEATURES } from './content';

/** Marketing page frame: same header, footer and look as the landing page. */
export function MarketingPage({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  useMeta(`${title} | Ractify`, description);
  return <LandingLayout>{children}</LandingLayout>;
}

/** Page opening: short label, big headline, lead paragraph. */
export function PageHero({ label, title, lede, children }: { label: string; title: string; lede?: string; children?: ReactNode }) {
  return (
    <section className="lp-section lp-pagehero">
      <div className="lp-wrap">
        <div className="lp-head" data-reveal>
          <Pill>{label}</Pill>
          <h1>{title}</h1>
          {lede && <p>{lede}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}

/** Closing call to action shared by the inner pages: a solid block with one white button. */
export function CtaBand({ title = 'Know what lies beneath. Launch Ractify.', text = 'Choose a plan, set up your company and open the map.', to = '/pricing', action = 'Get Ractify' }: { title?: string; text?: string; to?: string; action?: string }) {
  return (
    <section className="lp-cta" aria-label={action}>
      <div className="lp-wrap lp-cta__in">
        <div><h2>{title}</h2><p>{text}</p></div>
        <Link to={to} className="lp-btn lp-btn--black">{action}</Link>
      </div>
    </section>
  );
}

export function FeaturesPage() {
  return (
    <MarketingPage title="Features" description="The Ractify map and Ractify AI: underground utility records, GIS layers, design screening and AI infrastructure search.">
      <PageHero label="Product" title="Ractify maps what lies beneath" lede="Utility records, GIS layers and your own drawings on one map in 2D and 3D, with Ractify AI to research any area." />
      <section className="lp-section" aria-label="Ractify on screen"><div className="lp-wrap"><MapTour /></div></section>
      <section className="lp-section" aria-label="What Ractify does">
        <div className="lp-wrap lp-grid lp-grid--2">
          {FEATURES.map((f, i) => {
            return (
              <article key={f.id} id={f.id} className="lp-card lp-feature" data-reveal style={{ ['--d' as string]: `${(i % 2) * 0.08}s` }}>
                <span className="lp-ico"><f.icon size={20} aria-hidden /></span>
                <h2>{f.title}</h2>
                <p>{f.summary}</p>
                <ul className="lp-checks">{f.points.map((p) => <li key={p}><Check size={17} aria-hidden />{p}</li>)}</ul>
              </article>
            );
          })}
        </div>
      </section>
      <CtaBand />
    </MarketingPage>
  );
}

/** One section per industry. Ids match the landing page's "Learn more" links. */
export const INDUSTRIES: { id: Industry; icon: typeof Route; title: string; pitch: string; text: string; points: string[]; crews: string[] }[] = [
  {
    id: 'fiber-optic', icon: Route, title: 'Fiber Optic',
    pitch: 'Plan, build and document fiber routes end to end.',
    text: 'Compare proposed bores with mapped utilities and document changes in the field.',
    points: [
      'Fiber routes, bore paths, conduit, handholes, vaults and cabinets on one layered map',
      'Screen proposed bores against recorded utilities before crews mobilize',
      '3D views distinguish recorded depths from estimates',
    ],
    crews: ['Splicing and testing teams', 'Aerial construction crews'],
  },
  {
    id: 'telecommunications', icon: Radar, title: 'Telecommunications',
    pitch: 'Review recorded utilities before construction.',
    text: 'Compare available power, gas, water, sewer and telecom records. Coverage varies by location.',
    points: [
      'Nationwide map navigation with local records where available',
      'Ractify AI answers who serves an area and what is recorded there, with sources',
      'Seven roles, from owner to read-only viewer, so office, engineering and field each see the right things',
    ],
    crews: ['OSP prime contractors and subcontractors', 'Project managers and office staff'],
  },
  {
    id: 'underground-construction', icon: HardHat, title: 'Underground Construction',
    pitch: "Dig with a clearer picture of what's already there.",
    text: 'Review source records, position confidence and recorded depths in 2D and 3D. Request 811 locates and verify positions in the field before excavation.',
    points: [
      'Recorded utilities marked proposed, recorded, field-verified, estimated, outdated or unknown',
      'Design screening flags bores and trenches that cross or run close to recorded utilities',
      'Photos and positions captured on site, with GPS, added to the map after review',
      'Underground utilities drawn as 3D pipes at their recorded or typical depth',
    ],
    crews: ['Directional boring and trenching contractors', 'Foremen and field crews'],
  },
];

export function SolutionsPage() {
  const roles: [string, string][] = [
    ['Owners & executives', 'What is recorded underground, on one map.'],
    ['Engineers & designers', 'Routes, utility conflicts and screening before work starts.'],
    ['Foremen', 'The map of the job site on a phone or tablet.'],
    ['Field crews & technicians', 'Photos and positions from the job site, added to the map.'],
  ];
  return (
    <MarketingPage title="Solutions" description="Ractify for fiber optic, telecommunications and underground construction contractors.">
      <PageHero label="Solutions" title="Ractify for the crews who build underground" lede="Review potential crossings, plan fiber routes and share field observations across engineering and construction teams.">
        <nav className="lp-jump" aria-label="Industries" data-reveal>
          {INDUSTRIES.map((s) => <a key={s.id} href={`#${s.id}`} >{s.title}</a>)}
        </nav>
      </PageHero>
      {INDUSTRIES.map((s, i) => (
        <section key={s.id} id={s.id} className="lp-section" aria-labelledby={`${s.id}-title`}>
          <div className={`lp-wrap lp-split${i % 2 ? ' lp-split--rev' : ''}`}>
            <div data-reveal>
              <Pill>{s.title}</Pill>
              <h2 id={`${s.id}-title`} className="lp-h2">{s.pitch}</h2>
              <p className="lp-lede">{s.text}</p>
              <ul className="lp-checks">{s.points.map((p) => <li key={p}><Check size={17} aria-hidden />{p}</li>)}</ul>
            </div>
            <div className="lp-card lp-ind-panel" data-reveal style={{ ['--d' as string]: '.1s' }}>
              <div className="lp-ind__art lp-ind__art--lg"><IndustryArt id={s.id} /></div>
              <h3><s.icon size={20} aria-hidden />Who Ractify helps</h3>
              <ul className="lp-checks">{s.crews.map((p) => <li key={p}><Users size={17} aria-hidden />{p}</li>)}</ul>
              <Link to="/pricing" className="lp-more">Get Ractify <ArrowRight size={16} aria-hidden /></Link>
            </div>
          </div>
        </section>
      ))}
      <section className="lp-section" aria-labelledby="roles-title">
        <div className="lp-wrap">
          <div className="lp-head" data-reveal><Pill>Every role</Pill><h2 id="roles-title">Who opens Ractify each day</h2></div>
          <div className="lp-grid lp-grid--4">
            {roles.map(([t, d], i) => (
              <article key={t} className="lp-card" data-reveal style={{ ['--d' as string]: `${i * 0.08}s` }}><h3>{t}</h3><p>{d}</p></article>
            ))}
          </div>
        </div>
      </section>
      <CtaBand />
    </MarketingPage>
  );
}

/** FAQ list in the landing style (native details/summary, keyboard accessible). */
export function FaqList({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="lp-faq">
      {items.map((f, i) => (
        <details key={f.q} data-reveal open={i === 0}>
          <summary>{f.q}<Plus size={20} aria-hidden /></summary>
          <p>{f.a}</p>
        </details>
      ))}
    </div>
  );
}

export function FaqPage() {
  return (
    <MarketingPage title="FAQ" description="Answers about Ractify: who it is for, mapping and 811, offline field use, data separation, billing, the AI assistant and where records come from.">
      <PageHero label="FAQ" title="Questions about Ractify" lede="Coverage, field verification, access, billing and how Ractify AI works." />
      <section className="lp-section"><div className="lp-wrap"><FaqList items={FAQ} /></div></section>
      <CtaBand />
    </MarketingPage>
  );
}

export function ContactPage() {
  const rows = [
    { label: 'Sales', email: BRAND.salesEmail },
    { label: 'Customer support', email: BRAND.supportEmail },
  ].filter((r) => r.email);
  return (
    <MarketingPage title="Contact" description="Get in touch with the Ractify team.">
      <section className="lp-section lp-pagehero">
        <div className="lp-wrap">
          <div className="lp-contact">
            <div>
              <Pill>Contact</Pill>
              <h1>Contact Ractify</h1>
              <p className="lp-lede">Talk to the Ractify team about plans, onboarding or bringing your existing GIS files into Ractify.</p>
              {rows.length > 0 && (
                <ul className="lp-sec-list">
                  {rows.map((r) => <li key={r.label}><span className="lp-ico"><Mail size={18} aria-hidden /></span><div><b>{r.label}</b><a href={`mailto:${r.email}`} className="lp-link">{r.email}</a></div></li>)}
                </ul>
              )}
              <p className="lp-contact__note">Already a customer? <Link to="/signin" className="lp-link">Sign in</Link>. Owners manage billing from the Billing page.</p>
            </div>
            <ContactForm />
          </div>
        </div>
      </section>
    </MarketingPage>
  );
}

export function SecurityPage() {
  const items: [typeof Lock, string, string][] = [
    [ShieldCheck, 'Company isolation in the database', "Every record carries its company. PostgreSQL row-level security checks membership, role and subscription on every read and write, so another company's data can't be reached even by calling the API directly."],
    [KeyRound, 'Least-privilege roles', 'Seven roles, from owner to read-only viewer. Approvals and company settings are limited to managers.'],
    [FileLock2, 'Private file storage', 'Photos, drawings and test files are stored privately per company and opened through links that expire after an hour.'],
    [Lock, 'Sign-in protection', 'Strong password rules, a long-lived sign-in token kept in a secure cookie that page scripts cannot read, and "sign out everywhere" to end every session.'],
    [CreditCard, 'Payments', 'Card details are handled by Stripe. They never touch Ractify’s servers.'],
    [History, 'Audit trail', 'Record changes are logged with the user and time, and cannot be edited from the application.'],
    [ClipboardCheck, 'Transport security', 'All traffic is encrypted with HTTPS, with strict browser security headers.'],
  ];
  return (
    <MarketingPage title="Security" description="How Ractify protects your company's data: database-level isolation, roles, private file storage, secure sign-in, Stripe payments and an audit trail.">
      <PageHero label="Security" title="How Ractify protects your company's data." lede="Access controls protect your company’s records at sign-in and in the database." />
      <section className="lp-section">
        <div className="lp-wrap lp-grid lp-grid--3">
          {items.map(([Icon, t, d], i) => (
            <article key={t} className="lp-card lp-benefit" data-reveal style={{ ['--d' as string]: `${(i % 3) * 0.08}s` }}>
              <span className="lp-ico"><Icon size={20} aria-hidden /></span><div><h2 className="lp-h3">{t}</h2><p>{d}</p></div>
            </article>
          ))}
        </div>
        <p className="lp-wrap lp-price__foot">To report a security concern, {BRAND.supportEmail ? <>email <a className="lp-link" href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a></> : <>use the <Link to="/contact" className="lp-link">contact page</Link></>}.</p>
      </section>
      <CtaBand />
    </MarketingPage>
  );
}
