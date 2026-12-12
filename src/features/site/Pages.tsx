import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, Mail } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { BRAND } from '@/config/brand';
import { FAQ, FEATURES, SECURITY_POINTS, SOLUTIONS } from './content';
import { Shot, SiteLayout } from './SiteLayout';

const STEPS = ['Plan', 'Map', 'Build', 'Document', 'Cost', 'Close out'];

export function Home() {
  return (
    <SiteLayout>
      <section className="hero">
        <div className="site__wrap hero__inner">
          <p className="eyebrow">For fiber-optic &amp; telecommunications contractors</p>
          <h1>Run every fiber job from readiness to closeout, in one place.</h1>
          <p className="lede">Projects, maps, fiber records, crews, daily reports, job costing and closeout documents. Built for the office and simple enough for the field.</p>
          <div className="hero__cta">
            <ButtonLink to="/signup" variant="primary">Get started <ArrowRight size={16} aria-hidden /></ButtonLink>
            <ButtonLink to="/pricing" variant="secondary">See pricing</ButtonLink>
          </div>
          <ol className="steps" aria-label="Workflow">{STEPS.map((s, i) => <li key={s}><span>{i + 1}</span>{s}</li>)}</ol>
          <Shot src="/screenshots/dashboard.png" alt="Company dashboard showing projects, crews, deadlines and alerts" />
        </div>
      </section>

      <section className="site__section">
        <div className="site__wrap">
          <h2 className="section-title">Everything a contractor needs to run the work</h2>
          <div className="feature-grid">
            {FEATURES.map((f) => (
              <Link key={f.id} to={`/features#${f.id}`} className="feature-card">
                <f.icon size={22} aria-hidden />
                <h3>{f.title}</h3>
                <p>{f.summary}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="site__section site__section--alt">
        <div className="site__wrap split">
          <div>
            <h2 className="section-title">Honest data, safer digging</h2>
            <p className="lede">Every map asset and fiber record shows where it came from: proposed, recorded, field-verified, estimated, outdated or unknown. The software flags conflicts with recorded utilities, but it never claims an area is clear.</p>
            <ul className="checks">
              <li><Check size={16} aria-hidden /> Request 811 locates and verify on site before excavation</li>
              <li><Check size={16} aria-hidden /> Strand traces stop where the records stop. Nothing is guessed</li>
              <li><Check size={16} aria-hidden /> Test results are recorded as reported, then reviewed by a person</li>
            </ul>
          </div>
          <Shot src="/screenshots/mapping.png" alt="Map with fiber routes, bore paths, structures and confidence labels" />
        </div>
      </section>

      <section className="site__section">
        <div className="site__wrap">
          <h2 className="section-title">Built for how your company works</h2>
          <div className="solution-grid">{SOLUTIONS.map((s) => <div key={s.title} className="card solution"><h3>{s.title}</h3><p className="sub">{s.text}</p></div>)}</div>
        </div>
      </section>

      <section className="site__section site__section--alt">
        <div className="site__wrap">
          <h2 className="section-title">Your data stays yours</h2>
          <div className="trust-grid">{SECURITY_POINTS.map((p) => <div key={p.title}><p.icon size={22} aria-hidden /><h3>{p.title}</h3><p className="sub">{p.text}</p></div>)}</div>
          <p><Link className="link" to="/security">How we protect your data →</Link></p>
        </div>
      </section>

      <FaqSection limit={5} />
      <CtaBand />
    </SiteLayout>
  );
}

export function FeaturesPage() {
  return (
    <SiteLayout title="Features">
      <section className="site__section">
        <div className="site__wrap">
          <p className="eyebrow">Features</p>
          <h1>One system for planning, building and documenting fiber networks</h1>
          <p className="lede">Each part works on its own and shares data with the rest, so a project, its map, its crews, its costs and its closeout documents stay connected.</p>
        </div>
      </section>
      {FEATURES.map((f, i) => (
        <section key={f.id} id={f.id} className={`site__section${i % 2 ? ' site__section--alt' : ''}`}>
          <div className={`site__wrap split${i % 2 ? ' split--rev' : ''}`}>
            <div>
              <f.icon size={26} aria-hidden />
              <h2>{f.title}</h2>
              <p className="lede">{f.summary}</p>
              <ul className="checks">{f.points.map((p) => <li key={p}><Check size={16} aria-hidden /> {p}</li>)}</ul>
            </div>
            <Shot src={f.shot} alt={`${f.title} screen`} />
          </div>
        </section>
      ))}
      <CtaBand />
    </SiteLayout>
  );
}

export function SolutionsPage() {
  return (
    <SiteLayout title="Who it’s for">
      <section className="site__section">
        <div className="site__wrap">
          <p className="eyebrow">Who it’s for</p>
          <h1>Made for communications construction contractors</h1>
          <p className="lede">From a single boring crew to a multi-crew outside-plant contractor working for carriers, utilities and municipalities.</p>
          <div className="solution-grid">{SOLUTIONS.map((s) => <div key={s.title} className="card solution"><h2 className="h3">{s.title}</h2><p className="sub">{s.text}</p></div>)}</div>
        </div>
      </section>
      <section className="site__section site__section--alt">
        <div className="site__wrap">
          <h2 className="section-title">Who uses it each day</h2>
          <div className="solution-grid">
            {[['Owners & executives', 'Backlog, project health, profitability and approvals at a glance.'], ['Project managers', 'Readiness, schedules, change orders, costs and customer closeout.'], ['Foremen', 'Today’s work orders, crew reports, issues and production in a few taps.'], ['Field crews & technicians', 'Record work, photos, measurements and splice or test data from the job site.']].map(([t, d]) => (
              <div key={t} className="card solution"><h3>{t}</h3><p className="sub">{d}</p></div>
            ))}
          </div>
        </div>
      </section>
      <CtaBand />
    </SiteLayout>
  );
}

export function FaqPage() {
  return <SiteLayout title="FAQ"><FaqSection heading="h1" /><CtaBand /></SiteLayout>;
}

function FaqSection({ limit, heading = 'h2' }: { limit?: number; heading?: 'h1' | 'h2' }) {
  const [open, setOpen] = useState<number | null>(0);
  const H = heading;
  const items = limit ? FAQ.slice(0, limit) : FAQ;
  return (
    <section className="site__section">
      <div className="site__wrap site__narrow">
        <H className="section-title">Frequently asked questions</H>
        <div className="faq">
          {items.map((f, i) => (
            <div key={f.q} className="faq__item">
              <button className="faq__q" aria-expanded={open === i} aria-controls={`faq-${i}`} onClick={() => setOpen(open === i ? null : i)}>
                {f.q}<ChevronDown size={18} aria-hidden />
              </button>
              {open === i && <p id={`faq-${i}`} className="faq__a">{f.a}</p>}
            </div>
          ))}
        </div>
        {limit && <p><Link className="link" to="/faq">All questions →</Link></p>}
      </div>
    </section>
  );
}

function CtaBand() {
  return (
    <section className="cta-band">
      <div className="site__wrap">
        <h2>Set up your company workspace today</h2>
        <p>Create an account, add your team, and start with your first project.</p>
        <div className="hero__cta"><ButtonLink to="/signup" variant="primary">Get started</ButtonLink><ButtonLink to="/contact" variant="secondary">Talk to us</ButtonLink></div>
      </div>
    </section>
  );
}

export function ContactPage() {
  const rows = [
    { label: 'Sales and demos', email: BRAND.salesEmail },
    { label: 'Customer support', email: BRAND.supportEmail },
  ];
  const any = rows.some((r) => r.email);
  return (
    <SiteLayout title="Contact">
      <section className="site__section">
        <div className="site__wrap site__narrow">
          <p className="eyebrow">Contact</p>
          <h1>Talk to us</h1>
          <p className="lede">Questions about fit, pricing, onboarding or importing your existing records? Email us and a person will reply.</p>
          {any ? (
            <ul className="contact-list">
              {rows.filter((r) => r.email).map((r) => (
                <li key={r.label} className="card"><Mail size={20} aria-hidden /><div><h2 className="h3">{r.label}</h2><a className="link" href={`mailto:${r.email}`}>{r.email}</a></div></li>
              ))}
            </ul>
          ) : (
            <p className="notice notice--warn">Contact details have not been configured yet. Site owner: set <code>VITE_SALES_EMAIL</code> and <code>VITE_SUPPORT_EMAIL</code> (see docs/BRANDING.md).</p>
          )}
          <p className="sub">Already a customer? <Link className="link" to="/signin">Sign in</Link>. Account owners can manage billing from the Billing page.</p>
        </div>
      </section>
    </SiteLayout>
  );
}

export function SecurityPage() {
  const items = [
    ['Company isolation in the database', 'Every record carries its company. PostgreSQL row-level security policies check membership, role and subscription on every read and write, so another company’s data cannot be reached even by calling the API directly.'],
    ['Least-privilege roles', 'Seven roles, from owner to read-only viewer. Financial records are limited to owners, admins and project managers. Daily-report approval is limited to reviewers.'],
    ['Private file storage', 'Photos, drawings and test files are stored privately per company and opened through links that expire after an hour.'],
    ['Sign-in protection', 'Verified email addresses, strong password rules, secure session handling and sign-out from all devices.'],
    ['Payments', 'Card details are handled by Stripe. They never touch our servers.'],
    ['Audit trail', 'Record changes are logged with the user and time, and cannot be edited from the application.'],
    ['Transport security', 'All traffic is encrypted with HTTPS, with strict browser security headers.'],
  ];
  return (
    <SiteLayout title="Security">
      <section className="site__section">
        <div className="site__wrap site__narrow">
          <p className="eyebrow">Security</p>
          <h1>How we protect your company’s data</h1>
          <dl className="sec-list">{items.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
          <p className="sub">To report a security concern, contact {BRAND.supportEmail ? <a className="link" href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a> : 'support'}.</p>
        </div>
      </section>
    </SiteLayout>
  );
}
