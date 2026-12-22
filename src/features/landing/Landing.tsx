import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Check, Files, Cloud, Database, FileText, HardHat, Layers, Lock, Map as MapIcon,
  MapPin, Plus, Radar, Route, ShieldCheck, Smartphone, Sparkles, TriangleAlert, Users, Zap, Camera, Download, ClipboardList, KeyRound, Building2,
} from 'lucide-react';
import { useAuth } from '@/core/auth/AuthProvider';
import { ANNUAL_MONTHS_CHARGED, PLANS } from '@/config/plans';
import { LandingLayout, Pill, useMeta, type Accent } from './LandingLayout';
import { ChatDemo, IndustryArt, ProductMockup } from './visuals';
import { CtaBand } from '@/features/site/Pages';
import { UndergroundDemo } from './UndergroundDemo';

const TITLE = "Ractify | Artificial Maps";
const DESCRIPTION = 'AI-powered underground infrastructure intelligence. Explore utility records in 2D and 3D, review potential conflicts and plan fiber, telecom and excavation work.';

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
  return (
    <LandingLayout home>
      <UndergroundDemo />
      <Platform />
      <Solutions />
      <HowItWorks />
      <AiInAction />
      <WhyRactify />
      <DataAndSecurity />
      <PricingSection />
      <Faq />
      <About />
      <CtaBand />
    </LandingLayout>
  );
}

function Platform() {
  const cards: { icon: typeof MapIcon; title: string; text: string; c: Accent }[] = [
    { icon: MapIcon, title: 'Intelligent Mapping', c: 'red', text: 'Layered maps of fiber routes, bores, trenches, conduit, structures and recorded utilities, each marked recorded, field-verified or estimated.' },
    { icon: Sparkles, title: 'AI Research', c: 'blue', text: 'Research an area with Ractify AI and review the source records behind its findings.' },
    { icon: Database, title: 'Data Analysis', c: 'green', text: 'Design screening flags where planned bores and trenches cross or run close to recorded utilities.' },
    { icon: Layers, title: 'Underground Visibility', c: 'red', text: "Switch between 2D and 3D. Check recorded depths, estimated positions and source confidence before planning a crossing." },
  ];
  return (
    <section id="platform" className="lp-section lp-blue lp-glow-bg" aria-labelledby="platform-title">
      <div className="lp-wrap">
        <Head color="blue" label="The platform" title="Plan routes around recorded utilities." sub="Review public records alongside field observations. Coverage varies by location. Always call 811 and verify utility positions in the field before excavation." />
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
    { id: 'fiber-optic', c: 'red', icon: Route, title: 'Fiber Optic', pitch: 'Plan, build and document fiber routes end to end.', points: ['See existing utilities along a proposed route', 'Screen proposed bores against recorded utilities', 'Underground records in 3D at their recorded depth'] },
    { id: 'telecommunications', c: 'blue', icon: Radar, title: 'Telecommunications', pitch: 'Know what is in the ground before you build.', points: ['Power, gas, water, sewer and telecom records on one map', 'Ractify AI answers who serves an area and what is recorded there', 'Role-based access for office, engineering and field'] },
    { id: 'underground-construction', c: 'green', icon: HardHat, title: 'Underground Construction', pitch: "Dig with a clearer picture of what's already there.", points: ['Recorded utilities with position confidence', 'Field captures with photos and GPS', 'Underground utilities in 3D at their recorded depth'] },
  ];
  return (
    <section id="solutions" className="lp-section lp-green lp-glow-bg" aria-labelledby="solutions-title">
      <div className="lp-wrap">
        <Head color="green" label="Solutions" title="Built for underground construction." sub="Coordinate fiber deployment, telecom construction and excavation from the same map." />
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
    { n: '02', c: 'blue', title: 'Map', text: 'Compare planned work with available utility records and review position confidence.' },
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
            <Pill color="blue">Ractify AI</Pill>
            <h2 id="ai-title">Research a job site with Ractify AI.</h2>
            <p>Ractify AI searches utility networks, public GIS records and the map data your team keeps, and answers in plain language.</p>
          </div>
          <ul className="lp-ai-points" style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
            {[['Shows its sources', 'Every answer links to the records it used, so you can check them.'], ["Can't change your data", 'It reads and summarizes. Edits stay with your team.'], ['Never a substitute for 811', 'Request locates and verify positions in the field before excavation.']].map(([t, d]) => (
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
    { icon: TriangleAlert, c: 'red', title: 'Catch conflicts early', text: 'Screen planned bores and trenches against recorded utilities before mobilizing equipment.' },
    { icon: Zap, c: 'blue', title: 'Faster job planning', text: 'Review available utility layers in one place to spend less time switching between portals.' },
    { icon: ShieldCheck, c: 'green', title: 'Position confidence', text: 'Check the source and confidence level of a mapped position before using it in a design.' },
    { icon: Layers, c: 'red', title: 'Everything on one map', text: 'Public utility records, your own imports and field captures, layered together.' },
    { icon: Users, c: 'blue', title: 'Share with your team', text: 'Invite office, engineering and field leads, each with the right level of access.' },
    { icon: Smartphone, c: 'green', title: 'Works in the field', text: 'Mobile-friendly, and changes made without signal sync when the connection returns.' },
  ];
  return (
    <section className="lp-section lp-green" aria-labelledby="why-title">
      <div className="lp-wrap">
        <Head color="green" label="Why Ractify" title="Protect project margins during planning." />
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
  const [annual, setAnnual] = useState(false);
  const { status } = useAuth();
  const interval = annual ? 'year' : 'month';
  const next = (key: string) => `/billing?plan=${key}&interval=${interval}`;
  const choose = (key: string) => (status === 'signed_in' ? next(key) : `/signup?next=${encodeURIComponent(next(key))}`);
  const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
  return (
    <section id="pricing" className="lp-section lp-red lp-glow-bg" aria-labelledby="pricing-title">
      <div className="lp-wrap">
        <Head color="red" label="Pricing" title="Choose a plan for your team." sub="All plans include the map and Ractify AI. Choose the team size and support level you need." />
        <div style={{ display: 'flex', justifyContent: 'center' }} data-reveal>
          <div className="lp-toggle" role="radiogroup" aria-label="Billing period">
            <button type="button" role="radio" aria-checked={!annual} onClick={() => setAnnual(false)}>Monthly</button>
            <button type="button" role="radio" aria-checked={annual} onClick={() => setAnnual(true)}>Annual <span className="lp-save">Save two months</span></button>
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
                <Link to={choose(p.key)} className={`lp-btn ${p.highlight ? 'lp-btn--red' : 'lp-btn--ghost'} lp-btn--block`}>Select {p.name}</Link>
              </article>
            );
          })}
        </div>
        <p className="lp-price__foot">Prices in USD. <Link to="/pricing">Compare every plan side by side</Link>.</p>
      </div>
    </section>
  );
}

const FAQS: [string, string][] = [
  ['What is Ractify?', 'Ractify is a map of underground infrastructure. It brings utility records and GIS layers together in 2D and 3D, screens planned work against recorded utilities, and includes Ractify AI, which answers questions about any area.'],
  ['Who is it for?', 'Fiber optic, telecommunications and underground construction contractors: office staff, engineers and field crews.'],
  ['Does it replace 811?', 'No. Ractify helps you plan and keep track of what you know, but it never replaces a locate request. Always call 811 before you dig, and verify positions in the field.'],
  ['What can I add to the map?', 'Your own GIS files (shapefiles, GeoJSON, KML, GPX, GeoPackage and CSV), photos with GPS, and routes, structures and utilities you draw. You can export your data as GeoJSON or CSV.'],
  ['Can my whole crew use it?', 'Yes. Invite your team and give each person a role. Plans include 3, 10 or 25 team members. It works on phones and tablets in the field.'],
  ['Is my data secure?', "Your data is encrypted in transit and at rest, access is role-based, and each company's workspace is isolated from every other company at the database level."],
];

function Faq() {
  return (
    <section id="faq" className="lp-section lp-blue" aria-labelledby="faq-title">
      <div className="lp-wrap">
        <Head color="blue" label="FAQ" title="Frequently asked questions" />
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
          <h2 id="about-title">One planning record for office and field teams.</h2>
          <p>Ractify helps contractors identify potential crossings, document site conditions and share findings before committing crews and equipment. Early review can reduce rework and help protect project margins.</p>
        </div>
      </div>
    </section>
  );
}
