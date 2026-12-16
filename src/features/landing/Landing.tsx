import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ArrowUpRight, Check, ChevronRight, Cloud, Database, FileText, FileWarning, Files, HardHat, Layers, Lock, Map as MapIcon,
  MapPin, Plus, Radar, Route, ScanLine, ShieldCheck, Smartphone, Sparkles, TriangleAlert, Users, Zap, Camera, Download, ClipboardList, KeyRound, Building2,
} from 'lucide-react';
import { useAuth } from '@/core/auth/AuthProvider';
import { ANNUAL_MONTHS_CHARGED, ENTERPRISE, PLANS } from '@/config/plans';
import { Connector, LandingLayout, Pill, useMeta, useReveal, type Accent } from './LandingLayout';
import { ChatDemo, HeroNetwork, IndustryArt, ProductMockup } from './visuals';
import { DemoForm } from './DemoForm';
import { UndergroundDemo } from './UndergroundDemo';

const TITLE = "Ractify | See what's beneath before you dig";
const DESCRIPTION = 'Ractify brings underground infrastructure records, layered maps, conflict screening and an AI assistant into one workspace for fiber, telecom and underground construction crews.';

/**
 * Real customer quotes only. Leave empty until you have written permission to publish them:
 * the section stays hidden while this list is empty, so no placeholder quotes ever reach the live site.
 * TODO: add quotes as { quote, name, role, company, color }.
 */
const TESTIMONIALS: { quote: string; name: string; role: string; company: string; color: Accent }[] = [];

/** Partner or customer logos, shown only once you have permission to use them. TODO: add { name, src }. */
const LOGOS: { name: string; src: string }[] = [];

function Head({ color, label, title, sub, left = false }: { color: Accent; label: string; title: string; sub?: string; left?: boolean }) {
  return (
    <div className={`lp-head${left ? ' lp-head--left' : ''}`} data-reveal>
      <Pill color={color}>{label}</Pill>
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
    </div>
  );
}

export function Landing() {
  useMeta(TITLE, DESCRIPTION);
  useReveal();
  return (
    <LandingLayout home>
      <Hero />
      <UndergroundDemo />
      <Signature />
      <Trust />
      <Connector color="red" />
      <Problem />
      <Connector color="blue" />
      <Platform />
      <Connector color="green" />
      <Solutions />
      <Connector color="red" />
      <HowItWorks />
      <Connector color="blue" />
      <AiInAction />
      <Connector color="green" />
      <WhyRactify />
      {TESTIMONIALS.length > 0 && <Testimonials />}
      <Connector color="blue" />
      <DataAndSecurity />
      <Connector color="red" />
      <PricingSection />
      <Connector color="blue" />
      <Faq />
      <Connector color="green" />
      <About />
      <FinalCta />
    </LandingLayout>
  );
}

function Hero() {
  const tiles: { icon: typeof MapIcon; label: string }[] = [
    { icon: MapIcon, label: 'Intelligent Mapping' }, { icon: Sparkles, label: 'AI Research' },
    { icon: Database, label: 'Data Analysis' }, { icon: ScanLine, label: 'Underground Visibility' },
  ];
  return (
    <section className="lp-hero" aria-labelledby="hero-title">
      <HeroNetwork />
      <div className="lp-wrap">
        <div className="lp-hero__grid">
          <div>
            <Pill>AI Infrastructure Intelligence</Pill>
            <h1 id="hero-title">See what's beneath<br />before <span className="lp-grad">you dig.</span></h1>
            <p className="lp-hero__sub">Ractify brings underground infrastructure data together in one intelligent workspace — AI-powered research, smart mapping, and clear analysis — so fiber, telecom and construction crews plan excavation with confidence instead of guesswork.</p>
            <div className="lp-hero__ctas">
              <a href="#demo" className="lp-btn lp-btn--red">Request a Demo <ArrowRight size={18} aria-hidden /></a>
              <a href="#platform" className="lp-btn lp-btn--ghost">Explore the Platform <ArrowUpRight size={18} aria-hidden /></a>
            </div>
            <div className="lp-tags">
              <span><span className="lp-dot lp-red" />Fiber Optic</span><i aria-hidden />
              <span><span className="lp-dot lp-blue" />Telecommunications</span><i aria-hidden />
              <span><span className="lp-dot lp-green" />Underground Construction</span>
            </div>
          </div>
          <div className="lp-hero__mark" aria-hidden><img src="/logo-mark.svg" alt="" width={420} height={420} fetchPriority="high" /></div>
        </div>
        <div className="lp-hero__tiles">
          {tiles.map(({ icon: Icon, label }, i) => (
            <div key={label} className="lp-glass lp-tile-f" data-reveal style={{ ['--d' as string]: `${i * 0.08}s` }}>
              <span className="lp-ico"><Icon size={20} aria-hidden /></span><strong>{label}</strong>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Signature() {
  return (
    <section className="lp-section--tight" aria-label="Discover, map, understand" style={{ paddingTop: 8, paddingBottom: 40 }}>
      <div className="lp-wrap">
        <div className="lp-glass lp-signature" data-reveal>
          <div className="lp-signature__brand"><img src="/logo-mark.svg" alt="" width={40} height={40} />Infrastructure Intelligence</div>
          <div className="lp-steps-bar">
            <span className="lp-red"><span className="lp-dot" />Discover</span><ChevronRight size={18} aria-hidden />
            <span className="lp-blue"><span className="lp-dot" />Map</span><ChevronRight size={18} aria-hidden />
            <span className="lp-green"><span className="lp-dot" />Understand</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Trust() {
  const stats: { big: string; em?: string; text: string; c: Accent }[] = [
    { big: '1', em: ' workspace', text: 'for projects, maps, utility records and crews', c: 'red' },
    { big: 'AI', em: '-assisted', text: 'answers drawn from your records', c: 'blue' },
    { big: 'Before', em: ' you dig', text: 'conflict screening on planned work', c: 'green' },
  ];
  return (
    <section className="lp-section lp-section--tight lp-trust" aria-labelledby="trust-title">
      <div className="lp-wrap">
        <h2 id="trust-title" data-reveal>Built for crews who can't afford a wrong dig</h2>
        {LOGOS.length > 0 && <div className="lp-chips" style={{ justifyContent: 'center', marginBottom: 32 }}>{LOGOS.map((l) => <img key={l.name} src={l.src} alt={l.name} height={32} style={{ filter: 'grayscale(1)', opacity: 0.7 }} />)}</div>}
        <div className="lp-stats">
          {stats.map((s, i) => (
            <div key={s.big} className={`lp-glass lp-stat lp-${s.c}`} data-reveal style={{ ['--d' as string]: `${i * 0.1}s` }}>
              <strong>{s.big}<em>{s.em}</em></strong><span>{s.text}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Problem() {
  const items = [
    { icon: Files, title: 'Records live everywhere', text: 'Utility maps, permits, PDFs and 811 tickets sit in inboxes, folders and filing cabinets.' },
    { icon: Zap, title: 'Line strikes cost time and money', text: 'Repairs, fines, downtime and real safety risk for the crew on site.' },
    { icon: FileWarning, title: 'Planning is guesswork', text: 'Crews rely on outdated or incomplete information about what is already in the ground.' },
  ];
  return (
    <section className="lp-section lp-red lp-glow-bg" aria-labelledby="problem-title">
      <div className="lp-wrap lp-split">
        <div>
          <div className="lp-head lp-head--left" data-reveal>
            <Pill color="red">The problem</Pill>
            <h2 id="problem-title">Underground data is scattered. Mistakes are expensive.</h2>
          </div>
          <div className="lp-problems">
            {items.map(({ icon: Icon, title, text }, i) => (
              <article key={title} className="lp-card lp-problem lp-red" data-reveal style={{ ['--d' as string]: `${i * 0.08}s` }}>
                <span className="lp-ico"><Icon size={20} aria-hidden /></span>
                <div><h3>{title}</h3><p>{text}</p></div>
              </article>
            ))}
          </div>
        </div>
        <div className="lp-mess" data-reveal aria-hidden>
          <div className="lp-doc" style={{ left: '8%', top: '8%', transform: 'rotate(-7deg)' }}><b>Utility map, 2011</b><i /><i /><i /><i /></div>
          <div className="lp-doc lp-doc--stamp" style={{ left: '40%', top: '16%', transform: 'rotate(5deg)' }}><b>Permit #44-1192.pdf</b><i /><i /><i /></div>
          <div className="lp-doc" style={{ left: '16%', top: '42%', transform: 'rotate(3deg)', filter: 'blur(1px)' }}><b>811 ticket (expired?)</b><i /><i /><i /><i /></div>
          <div className="lp-doc" style={{ left: '50%', top: '48%', transform: 'rotate(-4deg)', filter: 'blur(2px)' }}><b>As-builts_final_v3</b><i /><i /><i /></div>
          <div className="lp-doc" style={{ left: '28%', top: '66%', transform: 'rotate(8deg)', filter: 'blur(3px)' }}><b>Crew notes</b><i /><i /></div>
          <p className="lp-mess__q">Which one is current?</p>
        </div>
      </div>
    </section>
  );
}

function Platform() {
  const cards: { icon: typeof MapIcon; title: string; text: string; c: Accent }[] = [
    { icon: MapIcon, title: 'Intelligent Mapping', c: 'red', text: 'Layered maps of fiber routes, bores, trenches, conduit, structures and recorded utilities, each marked recorded, field-verified or estimated.' },
    { icon: Sparkles, title: 'AI Research', c: 'blue', text: 'Ask about any job and get answers summarized from your utility records, permits, plans and field notes, with links to each source.' },
    { icon: Database, title: 'Data Analysis', c: 'green', text: 'Design screening flags where planned bores and trenches cross or run close to recorded utilities. Smart checks catch overdue permits and locates.' },
    { icon: Layers, title: 'Underground Visibility', c: 'red', text: "One clear view of what's planned, built and recorded that your whole crew can trust, in the office and in the field." },
  ];
  return (
    <section id="platform" className="lp-section lp-blue lp-glow-bg" aria-labelledby="platform-title">
      <div className="lp-wrap">
        <Head color="blue" label="The platform" title="One intelligent workspace for everything underground." sub="Records, maps, screening and your team, together. No more hunting through folders before a bore." />
        <ProductMockup />
        <div className="lp-grid lp-grid--4">
          {cards.map(({ icon: Icon, title, text, c }, i) => (
            <article key={title} className={`lp-card lp-card--top lp-${c}`} data-reveal style={{ ['--d' as string]: `${i * 0.08}s` }}>
              <span className="lp-ico"><Icon size={20} aria-hidden /></span><h3>{title}</h3><p>{text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Solutions() {
  const cols: { id: string; c: Accent; icon: typeof Route; title: string; pitch: string; points: string[] }[] = [
    { id: 'fiber-optic', c: 'red', icon: Route, title: 'Fiber Optic', pitch: 'Plan, build and document fiber routes end to end.', points: ['Route, splice and strand records in one place', 'Screen proposed bores against recorded utilities', 'OTDR and power-meter results with reviewer sign-off'] },
    { id: 'telecommunications', c: 'blue', icon: Radar, title: 'Telecommunications', pitch: 'Keep every crew, permit and work order moving.', points: ['Work orders, daily reports and production tracking', 'Permit and locate requirements with due dates', 'Role-based access for office, engineering and field'] },
    { id: 'underground-construction', c: 'green', icon: HardHat, title: 'Underground Construction', pitch: "Dig with a clearer picture of what's already there.", points: ['Recorded utilities with position confidence', 'Field captures with photos and GPS', 'Underground utilities in 3D at their recorded depth'] },
  ];
  return (
    <section id="solutions" className="lp-section lp-green lp-glow-bg" aria-labelledby="solutions-title">
      <div className="lp-wrap">
        <Head color="green" label="Solutions" title="Built for the crews who work underground." sub="Whether you pull fiber, run telecom or open trenches, Ractify fits the way your jobs actually run." />
        <div className="lp-grid lp-grid--3">
          {cols.map(({ id, c, icon: Icon, title, pitch, points }, i) => (
            <article key={title} className={`lp-card lp-card--top lp-ind lp-${c}`} data-reveal style={{ ['--d' as string]: `${i * 0.1}s` }}>
              <div className="lp-ind__art"><IndustryArt color={c} /></div>
              <h3><Icon size={20} color={`var(--c)`} aria-hidden />{title}</h3>
              <p>{pitch}</p>
              <ul className="lp-checks">{points.map((p) => <li key={p}><Check size={17} aria-hidden />{p}</li>)}</ul>
              <Link to={`/solutions#${id}`} className="lp-more">Learn more <ArrowRight size={16} aria-hidden /><span className="lp-sr"> about Ractify for {title}</span></Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) { el.classList.add('is-in'); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add('is-in'); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el); return () => io.disconnect();
  }, []);
  const steps: { n: string; c: Accent; title: string; text: string }[] = [
    { n: '01', c: 'red', title: 'Discover', text: 'Utility records from connected public sources, your permits and your files, in one place for every job.' },
    { n: '02', c: 'blue', title: 'Map', text: 'See every recorded asset and your planned work on one layered map, with how sure you are of each position.' },
    { n: '03', c: 'green', title: 'Understand', text: 'Conflict screening, smart checks and the AI assistant flag what needs a locate or a closer look before anyone breaks ground.' },
  ];
  return (
    <section id="how-it-works" className="lp-section lp-red" aria-labelledby="how-title">
      <div className="lp-wrap">
        <Head color="red" label="How it works" title="From scattered records to a clear plan in three steps." />
        <div className="lp-how" ref={ref}>
          <svg className="lp-how__line" viewBox="0 0 1000 4" preserveAspectRatio="none" aria-hidden>
            <defs><linearGradient id="lp-howg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1000" y2="0"><stop offset="0" stopColor="#E3262B" /><stop offset=".5" stopColor="#2B6FD6" /><stop offset="1" stopColor="#2FB35A" /></linearGradient></defs>
            <path d="M0 2 H1000" stroke="url(#lp-howg)" strokeWidth="3" style={{ filter: 'drop-shadow(0 0 6px rgba(227,38,43,.8))' }} />
          </svg>
          {steps.map((s, i) => (
            <div key={s.n} className={`lp-step lp-${s.c}`} data-reveal style={{ ['--d' as string]: `${0.2 + i * 0.25}s` }}>
              <div className="lp-step__num">{s.n}</div>
              <h3>{s.title}</h3><p>{s.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function AiInAction() {
  return (
    <section className="lp-section lp-blue lp-glow-bg" aria-labelledby="ai-title">
      <div className="lp-wrap lp-split">
        <div>
          <div className="lp-head lp-head--left" data-reveal>
            <Pill color="blue">AI research</Pill>
            <h2 id="ai-title">Ask Ractify anything about a job site.</h2>
            <p>The AI assistant reads the records your team keeps in Ractify (utilities, permits, plans, field notes and crews) and answers in plain language.</p>
          </div>
          <ul className="lp-ai-points" style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
            {[['Shows its sources', 'Every answer links to the records it used, so you can check them.'], ["Can't change your data", 'It reads and summarizes. Edits stay with your team.'], ['Never a substitute for 811', 'It helps you prepare; locates and field verification still decide.']].map(([t, d]) => (
              <li key={t} data-reveal><span className="lp-ico lp-blue"><Check size={18} aria-hidden /></span><div><strong style={{ color: '#fff' }}>{t}</strong><p style={{ fontSize: 15 }}>{d}</p></div></li>
            ))}
          </ul>
        </div>
        <ChatDemo />
      </div>
    </section>
  );
}

function WhyRactify() {
  const items: { icon: typeof MapIcon; title: string; text: string; c: Accent }[] = [
    { icon: TriangleAlert, c: 'red', title: 'Catch conflicts early', text: 'Screen planned bores and trenches against recorded utilities before the rig shows up.' },
    { icon: Zap, c: 'blue', title: 'Faster job planning', text: 'Permits, locates, routes and materials tracked in one plan instead of scattered spreadsheets.' },
    { icon: ShieldCheck, c: 'green', title: 'Records you can trust', text: 'Every utility record labeled verified, source-reported, approximate or unverified, with its source.' },
    { icon: Layers, c: 'red', title: 'Everything in one place', text: 'Maps, records, documents, photos and reports for every project, together.' },
    { icon: Users, c: 'blue', title: 'Share with your team', text: 'Invite office, engineering and field leads, each with the right level of access.' },
    { icon: Smartphone, c: 'green', title: 'Works in the field', text: 'Mobile-friendly, and changes made without signal sync when the connection returns.' },
  ];
  return (
    <section className="lp-section lp-green" aria-labelledby="why-title">
      <div className="lp-wrap">
        <Head color="green" label="Why Ractify" title="Less guessing. More confident digging." />
        <div className="lp-grid lp-grid--3">
          {items.map(({ icon: Icon, title, text, c }, i) => (
            <article key={title} className={`lp-card lp-benefit lp-${c}`} data-reveal style={{ ['--d' as string]: `${(i % 3) * 0.08}s` }}>
              <span className="lp-ico"><Icon size={20} aria-hidden /></span><div><h3>{title}</h3><p>{text}</p></div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Testimonials() {
  return (
    <section className="lp-section lp-red" aria-labelledby="quotes-title">
      <div className="lp-wrap">
        <Head color="red" label="From the field" title="What crews say about Ractify." />
        <div className="lp-grid lp-grid--3">
          {TESTIMONIALS.map((t) => (
            <figure key={t.name} className={`lp-card lp-card--top lp-quote lp-${t.color}`} data-reveal style={{ margin: 0 }}>
              <blockquote>“{t.quote}”</blockquote>
              <figcaption><b>{t.name}</b>{t.role}, {t.company}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

function DataAndSecurity() {
  const chips: { icon: typeof MapIcon; label: string }[] = [
    { icon: FileText, label: 'PDF plans & permits' }, { icon: Camera, label: 'Photos with GPS' }, { icon: MapPin, label: 'Map drawing & field capture' },
    { icon: ClipboardList, label: 'Locate & permit tracking' }, { icon: Files, label: 'Documents & as-builts' }, { icon: Download, label: 'CSV export' },
  ];
  const sec: { icon: typeof MapIcon; title: string; text: string }[] = [
    { icon: Lock, title: 'Encrypted', text: 'Data is encrypted in transit and at rest.' },
    { icon: KeyRound, title: 'Role-based access', text: 'Owners, admins, managers and field roles each see what they should.' },
    { icon: Building2, title: 'Private company workspaces', text: "Each company's data is isolated from every other company's at the database level." },
    { icon: Cloud, title: 'Secure sign-in', text: 'Sessions stay signed in safely, with the long-lived token kept out of reach of page scripts.' },
  ];
  return (
    <section className="lp-section lp-blue" aria-labelledby="data-title">
      <div className="lp-wrap lp-grid lp-grid--2" style={{ gap: 24 }}>
        <div className="lp-card lp-blue" data-reveal>
          <Pill color="blue">Your data</Pill>
          <h2 id="data-title" style={{ fontSize: 'clamp(26px, 3vw, 36px)', margin: '16px 0 10px' }}>Works with your data</h2>
          <p>Add the plans, permits and photos you already have, draw and capture assets on the map, and export your data whenever you need it.</p>
          <div className="lp-chips">{chips.map(({ icon: Icon, label }) => <span key={label} className="lp-chip lp-blue"><Icon size={15} aria-hidden />{label}</span>)}</div>
        </div>
        <div className="lp-card lp-green" data-reveal style={{ ['--d' as string]: '.1s' }}>
          <Pill color="green">Security</Pill>
          <h2 style={{ fontSize: 'clamp(26px, 3vw, 36px)', margin: '16px 0 10px' }}>Secure by design</h2>
          <ul className="lp-sec-list">
            {sec.map(({ icon: Icon, title, text }) => <li key={title}><span className="lp-ico lp-green"><Icon size={18} aria-hidden /></span><div><b>{title}</b>{text}</div></li>)}
          </ul>
          <Link to="/security" className="lp-more" style={{ marginTop: 18 }}>How we protect your data <ArrowRight size={16} aria-hidden /></Link>
        </div>
      </div>
    </section>
  );
}

function PricingSection() {
  const [annual, setAnnual] = useState(true);
  const { status } = useAuth();
  const interval = annual ? 'year' : 'month';
  const next = (key: string) => `/billing?plan=${key}&interval=${interval}`;
  const choose = (key: string) => (status === 'signed_in' ? next(key) : `/signup?next=${encodeURIComponent(next(key))}`);
  const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
  return (
    <section id="pricing" className="lp-section lp-red lp-glow-bg" aria-labelledby="pricing-title">
      <div className="lp-wrap">
        <Head color="red" label="Pricing" title="Simple plans that grow with your crews." sub="Every plan includes every module. Plans differ by team size and support." />
        <div style={{ display: 'flex', justifyContent: 'center' }} data-reveal>
          <div className="lp-toggle" role="radiogroup" aria-label="Billing period">
            <button type="button" role="radio" aria-checked={!annual} onClick={() => setAnnual(false)}>Monthly</button>
            <button type="button" role="radio" aria-checked={annual} onClick={() => setAnnual(true)}>Annual <span className="lp-save">{12 - ANNUAL_MONTHS_CHARGED} months free</span></button>
          </div>
        </div>
        <div className="lp-prices">
          {PLANS.map((p, i) => {
            const perMonth = annual ? (p.listMonthly * ANNUAL_MONTHS_CHARGED) / 12 : p.listMonthly;
            return (
              <article key={p.key} className={`lp-card lp-price${p.highlight ? ' lp-price--hot' : ''}`} data-reveal style={{ ['--d' as string]: `${i * 0.08}s` }}>
                {p.highlight && <span className="lp-price__flag">Recommended</span>}
                <h3>{p.name}</h3>
                <p className="lp-price__tag">{p.tagline}</p>
                <div className="lp-price__amt"><strong>{money(Math.round(perMonth * 100) / 100)}</strong><span>/ month</span></div>
                <p className="lp-price__note">{annual ? `Billed ${money(p.listMonthly * ANNUAL_MONTHS_CHARGED)} yearly` : 'Billed monthly'} · up to {p.seats} team members</p>
                <ul className="lp-checks lp-green">{p.features.map((f) => <li key={f}><Check size={16} aria-hidden />{f}</li>)}</ul>
                <Link to={choose(p.key)} className={`lp-btn ${p.highlight ? 'lp-btn--red' : 'lp-btn--ghost'} lp-btn--block`}>Choose {p.name}</Link>
              </article>
            );
          })}
          <article className="lp-card lp-price" data-reveal style={{ ['--d' as string]: '.24s' }}>
            <h3>{ENTERPRISE.name}</h3>
            <p className="lp-price__tag">{ENTERPRISE.tagline}</p>
            <div className="lp-price__amt"><strong>Custom</strong></div>
            <p className="lp-price__note">For multi-division and prime contractors</p>
            <ul className="lp-checks lp-green">{ENTERPRISE.features.map((f) => <li key={f}><Check size={16} aria-hidden />{f}</li>)}</ul>
            <a href="#demo" className="lp-btn lp-btn--ghost lp-btn--block">Contact sales</a>
          </article>
        </div>
        <p className="lp-price__foot">Prices in USD. <Link to="/pricing">Compare every plan side by side</Link>.</p>
      </div>
    </section>
  );
}

const FAQS: [string, string][] = [
  ['What is Ractify?', 'Ractify is a workspace for underground infrastructure work. It keeps your utility records, layered maps, permits, documents, crews and field reports together, screens planned work against recorded utilities, and includes an AI assistant that answers questions from your own records.'],
  ['Who is it for?', 'Fiber optic, telecommunications and underground construction contractors: office staff, engineers, project managers and field crews.'],
  ['Does it replace 811?', 'No. Ractify helps you plan and keep track of what you know, but it never replaces a locate request. Always call 811 before you dig, and verify positions in the field.'],
  ['What can I add to a project?', 'PDF plans, permits, as-builts, documents and photos (with GPS when available). You can draw and record routes, structures and existing utilities on the map, and export your data as CSV.'],
  ['Can my whole crew use it?', 'Yes. Invite your team and give each person a role. Plans include 3, 10 or 25 team members, and Enterprise is sized to your company. It works on phones and tablets in the field.'],
  ['Is my data secure?', "Your data is encrypted in transit and at rest, access is role-based, and each company's workspace is isolated from every other company at the database level."],
];

function Faq() {
  return (
    <section id="faq" className="lp-section lp-blue" aria-labelledby="faq-title">
      <div className="lp-wrap">
        <Head color="blue" label="FAQ" title="Questions, answered." />
        <div className="lp-faq">
          {FAQS.map(([q, a], i) => (
            <details key={q} data-reveal open={i === 0}>
              <summary>{q}<Plus size={20} aria-hidden /></summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function About() {
  return (
    <section id="about" className="lp-section lp-green" aria-labelledby="about-title">
      <div className="lp-wrap">
        <div className="lp-head" data-reveal>
          <Pill color="green">About</Pill>
          <h2 id="about-title">Safer, smarter digging starts with knowing what's there.</h2>
          <p>Every strike starts with a gap: a record nobody found, a map that was out of date, a note that never reached the crew. Ractify exists to close those gaps by putting what's known about the ground in front of the people about to dig, so contractors can plan with confidence, protect their crews and keep projects moving.</p>
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section id="demo" className="lp-section" aria-labelledby="demo-title">
      <div className="lp-wrap">
        <div className="lp-final" data-reveal>
          <img className="lp-final__mark" src="/logo-mark.svg" alt="" aria-hidden loading="lazy" width={520} height={520} />
          <div style={{ position: 'relative', zIndex: 1 }}>
            <Pill>Request a demo</Pill>
            <h2 id="demo-title">Ready to see what's beneath?</h2>
            <p style={{ fontSize: 18 }}>Tell us about your crews and projects. We'll walk you through Ractify with the kind of work you do every day.</p>
            <ul className="lp-checks lp-red" style={{ marginTop: 24 }}>
              {['A walkthrough tailored to your work', 'Answers about setup, data and pricing', 'No obligation'].map((t) => <li key={t}><Check size={17} aria-hidden />{t}</li>)}
            </ul>
          </div>
          <DemoForm />
        </div>
      </div>
    </section>
  );
}
