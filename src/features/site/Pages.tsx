import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Check, ClipboardCheck, FileLock2, History, KeyRound, Lock, Mail, Plus, Radar, Route, CreditCard, ShieldCheck, HardHat, Users,
} from 'lucide-react';
import { BRAND } from '@/config/brand';
import { LandingLayout, Pill, useMeta, useReveal, type Accent } from '@/features/landing/LandingLayout';
import { IndustryArt } from '@/features/landing/visuals';
import { DemoForm } from '@/features/landing/DemoForm';
import { FAQ, FEATURES } from './content';

const ACCENTS: Accent[] = ['red', 'blue', 'green'];

/** Dark marketing page frame: same header, footer and look as the landing page. */
export function MarketingPage({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  useMeta(`${title} | Ractify`, description);
  useReveal();
  return <LandingLayout>{children}</LandingLayout>;
}

/** Page opening: colored pill, big headline, lead paragraph, over the red/blue glow. */
export function PageHero({ color = 'red', label, title, lede, children }: { color?: Accent; label: string; title: string; lede?: string; children?: ReactNode }) {
  return (
    <section className={`lp-section lp-pagehero lp-glow-bg lp-${color}`}>
      <div className="lp-wrap">
        <div className="lp-head" data-reveal>
          <Pill color={color}>{label}</Pill>
          <h1>{title}</h1>
          {lede && <p>{lede}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}

/** Closing call to action shared by the inner pages. */
export function CtaBand({ title = "Ready to see what's beneath?", text = 'Create your company workspace in minutes, or ask for a walkthrough with the kind of work you do every day.' }: { title?: string; text?: string }) {
  return (
    <section className="lp-section">
      <div className="lp-wrap">
        <div className="lp-final lp-final--band" data-reveal>
          <img className="lp-final__mark" src="/logo-mark.svg" alt="" aria-hidden loading="lazy" width={520} height={520} />
          <div style={{ position: 'relative', zIndex: 1 }}>
            <Pill>Get started</Pill>
            <h2>{title}</h2>
            <p style={{ fontSize: 18 }}>{text}</p>
          </div>
          <div className="lp-final__ctas">
            <Link to="/signup" className="lp-btn lp-btn--red">Start your workspace <ArrowRight size={18} aria-hidden /></Link>
            <Link to="/contact" className="lp-btn lp-btn--ghost">Request a demo</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function FeaturesPage() {
  return (
    <MarketingPage title="Features" description="Every Ractify module: projects and readiness, mapping and GIS, fiber records, field operations, crews and materials, job costing, quality and closeout, smart checks and the AI assistant.">
      <PageHero label="Features" title="One workspace for planning, building and documenting underground networks." lede="Each module works on its own and shares data with the rest, so a project, its map, its crews, its costs and its closeout documents stay connected." />
      <section className="lp-section" style={{ paddingTop: 0 }}>
        <div className="lp-wrap lp-grid lp-grid--2">
          {FEATURES.map((f, i) => {
            const c = ACCENTS[i % 3];
            return (
              <article key={f.id} id={f.id} className={`lp-card lp-card--top lp-feature lp-${c}`} data-reveal style={{ ['--d' as string]: `${(i % 2) * 0.08}s` }}>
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
export const INDUSTRIES: { id: string; c: Accent; icon: typeof Route; title: string; pitch: string; text: string; points: string[]; crews: string[] }[] = [
  {
    id: 'fiber-optic', c: 'red', icon: Route, title: 'Fiber Optic',
    pitch: 'Plan, build and document fiber routes end to end.',
    text: 'Keep the route, the strands and the paperwork together, from the first proposed bore to the closeout package your customer signs.',
    points: [
      'Fiber routes, bore paths, conduit, handholes, vaults and cabinets on one layered map',
      'Screen proposed bores against recorded utilities before crews mobilize',
      'Strand-level assignments with standard color codes, splice records per closure and strand tracing',
      'OTDR and power-meter results with attached files and reviewer sign-off',
      'Closeout checklists, customer acceptance and a printable closeout package',
    ],
    crews: ['Splicing and testing teams', 'Aerial construction crews'],
  },
  {
    id: 'telecommunications', c: 'blue', icon: Radar, title: 'Telecommunications',
    pitch: 'Keep every crew, permit and work order moving.',
    text: 'Run several crews and projects at once, with the readiness, scheduling and job costing an outside-plant operation needs.',
    points: [
      'Readiness checklists for permits, rights-of-way, easements, 811 locates and materials',
      'Work orders and daily reports with production quantities, photos and delays, approved by the office',
      'Crews, certifications with expiry warnings, equipment and schedules with conflict detection',
      'Budgets, cost entries, change orders, progress billing and retainage on every job',
      'Seven roles, from owner to read-only viewer, so office, engineering and field each see the right things',
    ],
    crews: ['OSP prime contractors and subcontractors', 'Project managers and office staff'],
  },
  {
    id: 'underground-construction', c: 'green', icon: HardHat, title: 'Underground Construction',
    pitch: "Dig with a clearer picture of what's already there.",
    text: 'Bring the records you have about the ground into one place, labeled by how far each one can be trusted, and keep crews working safely.',
    points: [
      'Recorded utilities marked proposed, recorded, field-verified, estimated, outdated or unknown',
      'Design screening flags bores and trenches that cross or run close to recorded utilities',
      'Locate tickets, potholing and unexpected utilities logged with GPS and photos',
      'Field entries saved on the device in poor coverage and sent when the connection returns',
      'Inspections, deficiencies and safety incidents tracked to closeout',
    ],
    crews: ['Directional boring and trenching contractors', 'Foremen and field crews'],
  },
];

export function SolutionsPage() {
  const roles: [string, string, Accent][] = [
    ['Owners & executives', 'Backlog, project health, profitability and approvals at a glance.', 'red'],
    ['Project managers', 'Readiness, schedules, change orders, costs and customer closeout.', 'blue'],
    ['Foremen', "Today's work orders, crew reports, issues and production in a few taps.", 'green'],
    ['Field crews & technicians', 'Record work, photos, measurements and splice or test data from the job site.', 'red'],
  ];
  return (
    <MarketingPage title="Solutions" description="Ractify for fiber optic, telecommunications and underground construction contractors.">
      <PageHero color="green" label="Solutions" title="Built for the crews who work underground." lede="From a single boring crew to a multi-crew outside-plant contractor working for carriers, utilities and municipalities.">
        <nav className="lp-jump" aria-label="Industries" data-reveal>
          {INDUSTRIES.map((s) => <a key={s.id} href={`#${s.id}`} className={`lp-${s.c}`}><span className="lp-dot" />{s.title}</a>)}
        </nav>
      </PageHero>
      {INDUSTRIES.map((s, i) => (
        <section key={s.id} id={s.id} className={`lp-section lp-${s.c}${i % 2 ? ' lp-glow-bg' : ''}`} aria-labelledby={`${s.id}-title`}>
          <div className={`lp-wrap lp-split${i % 2 ? ' lp-split--rev' : ''}`}>
            <div data-reveal>
              <Pill color={s.c}>{s.title}</Pill>
              <h2 id={`${s.id}-title`} className="lp-h2">{s.pitch}</h2>
              <p className="lp-lede">{s.text}</p>
              <ul className="lp-checks">{s.points.map((p) => <li key={p}><Check size={17} aria-hidden />{p}</li>)}</ul>
            </div>
            <div className={`lp-card lp-card--top lp-ind-panel lp-${s.c}`} data-reveal style={{ ['--d' as string]: '.1s' }}>
              <div className="lp-ind__art lp-ind__art--lg"><IndustryArt color={s.c} /></div>
              <h3><s.icon size={20} color="var(--c)" aria-hidden />Who it helps</h3>
              <ul className="lp-checks">{s.crews.map((p) => <li key={p}><Users size={17} aria-hidden />{p}</li>)}</ul>
              <Link to="/signup" className="lp-more">Start your workspace <ArrowRight size={16} aria-hidden /></Link>
            </div>
          </div>
        </section>
      ))}
      <section className="lp-section" aria-labelledby="roles-title">
        <div className="lp-wrap">
          <div className="lp-head" data-reveal><Pill color="blue">Every role</Pill><h2 id="roles-title">Who uses it each day</h2></div>
          <div className="lp-grid lp-grid--4">
            {roles.map(([t, d, c], i) => (
              <article key={t} className={`lp-card lp-card--top lp-${c}`} data-reveal style={{ ['--d' as string]: `${i * 0.08}s` }}><h3>{t}</h3><p>{d}</p></article>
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
    <MarketingPage title="FAQ" description="Answers about Ractify: who it is for, mapping and 811, offline field use, data separation, billing, the AI assistant and imports.">
      <PageHero color="blue" label="FAQ" title="Frequently asked questions" lede="Short, straight answers about how Ractify works." />
      <section className="lp-section" style={{ paddingTop: 0 }}><div className="lp-wrap"><FaqList items={FAQ} /></div></section>
      <CtaBand />
    </MarketingPage>
  );
}

export function ContactPage() {
  const rows = [
    { label: 'Sales and demos', email: BRAND.salesEmail },
    { label: 'Customer support', email: BRAND.supportEmail },
  ].filter((r) => r.email);
  return (
    <MarketingPage title="Contact" description="Request a Ractify demo or get in touch with the team.">
      <section className="lp-section lp-pagehero lp-glow-bg lp-red">
        <div className="lp-wrap">
          <div className="lp-final" data-reveal>
            <img className="lp-final__mark" src="/logo-mark.svg" alt="" aria-hidden width={520} height={520} />
            <div style={{ position: 'relative', zIndex: 1 }}>
              <Pill>Contact</Pill>
              <h1>Talk to us</h1>
              <p style={{ fontSize: 18 }}>Questions about fit, pricing, onboarding or bringing in your existing records? Send a request and a person will reply.</p>
              {rows.length > 0 && (
                <ul className="lp-sec-list" style={{ marginTop: 24 }}>
                  {rows.map((r) => <li key={r.label}><span className="lp-ico lp-red"><Mail size={18} aria-hidden /></span><div><b>{r.label}</b><a href={`mailto:${r.email}`} className="lp-link">{r.email}</a></div></li>)}
                </ul>
              )}
              <p style={{ marginTop: 24, fontSize: 15 }}>Already a customer? <Link to="/signin" className="lp-link">Sign in</Link>. Owners manage billing from the Billing page.</p>
            </div>
            <DemoForm />
          </div>
        </div>
      </section>
    </MarketingPage>
  );
}

export function SecurityPage() {
  const items: [typeof Lock, string, string, Accent][] = [
    [ShieldCheck, 'Company isolation in the database', "Every record carries its company. PostgreSQL row-level security checks membership, role and subscription on every read and write, so another company's data can't be reached even by calling the API directly.", 'red'],
    [KeyRound, 'Least-privilege roles', 'Seven roles, from owner to read-only viewer. Financial records are limited to owners, admins and project managers. Daily-report approval is limited to reviewers.', 'blue'],
    [FileLock2, 'Private file storage', 'Photos, drawings and test files are stored privately per company and opened through links that expire after an hour.', 'green'],
    [Lock, 'Sign-in protection', 'Strong password rules, a long-lived sign-in token kept in a secure cookie that page scripts cannot read, and "sign out everywhere" to end every session.', 'red'],
    [CreditCard, 'Payments', 'Card details are handled by Stripe. They never touch our servers.', 'blue'],
    [History, 'Audit trail', 'Record changes are logged with the user and time, and cannot be edited from the application.', 'green'],
    [ClipboardCheck, 'Transport security', 'All traffic is encrypted with HTTPS, with strict browser security headers.', 'red'],
  ];
  return (
    <MarketingPage title="Security" description="How Ractify protects your company's data: database-level isolation, roles, private file storage, secure sign-in, Stripe payments and an audit trail.">
      <PageHero color="green" label="Security" title="How we protect your company's data." lede="Security is built into the database and the sign-in itself, not bolted on afterwards." />
      <section className="lp-section" style={{ paddingTop: 0 }}>
        <div className="lp-wrap lp-grid lp-grid--3">
          {items.map(([Icon, t, d, c], i) => (
            <article key={t} className={`lp-card lp-benefit lp-${c}`} data-reveal style={{ ['--d' as string]: `${(i % 3) * 0.08}s` }}>
              <span className="lp-ico"><Icon size={20} aria-hidden /></span><div><h2 className="lp-h3">{t}</h2><p>{d}</p></div>
            </article>
          ))}
        </div>
        <p className="lp-wrap" style={{ marginTop: 32, color: '#8a8d99' }}>To report a security concern, {BRAND.supportEmail ? <>email <a className="lp-link" href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a></> : <>use the <Link to="/contact" className="lp-link">contact page</Link></>}.</p>
      </section>
      <CtaBand />
    </MarketingPage>
  );
}
