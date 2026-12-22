import { Link } from 'react-router-dom';
import {
  ArrowRight, Check, Files, Cloud, Database, FileText, HardHat, Layers, Lock, Map as MapIcon,
  MapPin, Plus, Radar, Route, ShieldCheck, Smartphone, Sparkles, TriangleAlert, Users, Zap, Camera, Download, ClipboardList, KeyRound, Building2,
} from 'lucide-react';
import { PlanSelection } from '@/features/billing/PlanSelection';
import { LandingLayout, Pill, useMeta, type Accent } from './LandingLayout';
import { ChatDemo, IndustryArt, ProductMockup } from './visuals';
import { CtaBand } from '@/features/site/Pages';
import { UndergroundDemo } from './UndergroundDemo';

const TITLE = "Ractify | Artificial Maps";
const DESCRIPTION = 'AI-powered underground infrastructure intelligence. Explore utility records in 2D and 3D, review potential conflicts and plan fiber, telecom and excavation work.';

function Head({ id, color, label, title, sub, left = false }: { id: string; color: Accent; label: string; title: string; sub?: string; left?: boolean }) {
  return (
    <div className={`lp-head${left ? ' lp-head--left' : ''}`} data-reveal>
      <Pill color={color}>{label}</Pill>
      <h2 id={id}>{title}</h2>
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
    { icon: MapIcon, title: 'Route mapping', c: 'red', text: 'Plot fiber routes, bores and trenches alongside recorded utilities and structures.' },
    { icon: Sparkles, title: 'Site research', c: 'blue', text: 'Research an area with Ractify AI and review the source records behind its findings.' },
    { icon: Database, title: 'Conflict screening', c: 'green', text: 'Identify where proposed work crosses or runs close to a mapped utility.' },
    { icon: Layers, title: '2D and 3D views', c: 'red', text: "Compare positions and inspect depths where the source record includes them." },
  ];
  return (
    <section id="platform" className="lp-section lp-blue lp-glow-bg" aria-labelledby="platform-title">
      <div className="lp-wrap">
        <Head id="platform-title" color="blue" label="The platform" title="Plan routes around recorded utilities." sub="Review public records alongside field observations. Coverage varies by location. Always call 811 and verify utility positions in the field before excavation." />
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
    { id: 'fiber-optic', c: 'red', icon: Route, title: 'Fiber Optic', pitch: 'Plan, build and document fiber routes end to end.', points: ['Review mapped utilities along a proposed route', 'Screen proposed bores against recorded utilities', 'Inspect recorded depths in 3D where available'] },
    { id: 'telecommunications', c: 'blue', icon: Radar, title: 'Telecommunications', pitch: 'Check recorded utilities along the proposed route.', points: ['Power, gas, water, sewer and telecom records on one map', 'Research service providers and available records with Ractify AI', 'Role-based access for office, engineering and field'] },
    { id: 'underground-construction', c: 'green', icon: HardHat, title: 'Underground Construction', pitch: "Review site conditions before excavation.", points: ['Recorded utilities with position confidence', 'Field captures with photos and GPS', 'Compare planned work with mapped crossings'] },
  ];
  return (
    <section id="solutions" className="lp-section lp-green lp-glow-bg" aria-labelledby="solutions-title">
      <div className="lp-wrap">
        <Head id="solutions-title" color="green" label="Solutions" title="Built for underground construction." sub="Coordinate fiber deployment, telecom construction and excavation from the same map." />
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
  const steps = [
    { title: 'Locate the site', text: 'Search a U.S. address, then turn on the utility layers relevant to your project.' },
    { title: 'Review the route', text: 'Compare planned bores and trenches with mapped utilities. Check the source, position confidence and any recorded depth.' },
    { title: 'Verify in the field', text: 'Flag potential crossings for the crew. Request 811 locates and confirm utility positions in the field before excavation.' },
  ];
  return (
    <section id="how-it-works" className="lp-section lp-red" aria-labelledby="how-title">
      <div className="lp-wrap">
        <Head id="how-title" color="red" label="How it works" title="From address search to field verification." />
        <ol className="lp-how">
          {steps.map(({ title, text }, index) => (
            <li key={title} className="lp-step">
              <span className="lp-step__num" aria-hidden>0{index + 1}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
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
            <h2 id="ai-title">Ask about the proposed route.</h2>
            <p>Ask Ractify AI to summarize mapped utilities, identify potential crossings and explain gaps in the available records.</p>
          </div>
          <ul className="lp-ai-points" style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
            {[['Shows its sources', 'Review the cited records before using a finding in a design.'], ['Read-only research', 'Your team controls changes to project records.'], ['Never a substitute for 811', 'Request locates and verify positions in the field before excavation.']].map(([t, d]) => (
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
    { icon: Layers, c: 'red', title: 'Shared project map', text: 'Overlay public records, imported plans and field observations.' },
    { icon: Users, c: 'blue', title: 'Share with your team', text: 'Invite office, engineering and field leads, each with the right level of access.' },
    { icon: Smartphone, c: 'green', title: 'Works in the field', text: 'Document site conditions with photos and location details from a phone or tablet.' },
  ];
  return (
    <section className="lp-section lp-green" aria-labelledby="why-title">
      <div className="lp-wrap">
        <Head id="why-title" color="green" label="Why Ractify" title="Protect project margins during planning." />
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
    { icon: KeyRound, title: 'Role-based access', text: 'Assign permissions by role for office staff and field crews.' },
    { icon: Building2, title: 'Private company workspaces', text: "Each company's data is isolated from every other company's at the database level." },
    { icon: Cloud, title: 'Secure sign-in', text: 'Each team member signs in with an individual account.' },
  ];
  return (
    <section className="lp-section lp-blue" aria-labelledby="data-title">
      <div className="lp-wrap lp-grid lp-grid--2" style={{ gap: 24 }}>
        <div className="lp-card lp-blue" data-reveal>
          <Pill color="blue">Your data</Pill>
          <h2 id="data-title" style={{ fontSize: 'clamp(26px, 3vw, 36px)', margin: '16px 0 10px' }}>Project files and field records</h2>
          <p>Add the plans, permits and photos you already have, draw and capture assets on the map, and export your data whenever you need it.</p>
          <div className="lp-chips">{chips.map(({ icon: Icon, label }) => <span key={label} className="lp-chip lp-blue"><Icon size={15} aria-hidden />{label}</span>)}</div>
        </div>
        <div className="lp-card lp-green" data-reveal style={{ ['--d' as string]: '.1s' }}>
          <Pill color="green">Security</Pill>
          <h2 style={{ fontSize: 'clamp(26px, 3vw, 36px)', margin: '16px 0 10px' }}>Workspace access and security</h2>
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
  return (
    <section id="pricing" className="lp-section lp-red lp-glow-bg" aria-labelledby="pricing-title">
      <div className="lp-wrap">
        <Head id="pricing-title" color="red" label="Pricing" title="Choose a plan for your team." sub="Every plan includes mapping and Ractify AI. Compare team limits and support options." />
        <PlanSelection overview />
        <p className="lp-price__foot">Prices in USD before applicable taxes. <Link to="/pricing">Compare every plan side by side</Link>.</p>
      </div>
    </section>
  );
}

const FAQS: [string, string][] = [
  ['What is Ractify?', 'Ractify helps contractors review underground utility records, plan routes and identify potential conflicts before excavation.'],
  ['Can I see every underground utility?', 'Coverage varies by location and source. A blank area does not rule out buried utilities. Depth is shown only when recorded.'],
  ['Who is it for?', 'Estimators, engineers and field crews working on fiber, telecommunications and underground construction projects.'],
  ['Does it replace 811?', 'No. Always request 811 locates and verify utility positions in the field before excavation.'],
  ['What can I add to the map?', 'Your own GIS files (shapefiles, GeoJSON, KML, GPX, GeoPackage and CSV), photos with GPS, and routes, structures and utilities you draw. You can export your data as GeoJSON or CSV.'],
  ['Can my whole crew use it?', 'Yes. Invite your team and give each person a role. Plans include 3, 10 or 25 team members. It works on phones and tablets in the field.'],
  ['Is my data secure?', "Your data is encrypted in transit and at rest, access is role-based, and each company's workspace is isolated from every other company at the database level."],
];

function Faq() {
  return (
    <section id="faq" className="lp-section lp-blue" aria-labelledby="faq-title">
      <div className="lp-wrap">
        <Head id="faq-title" color="blue" label="FAQ" title="Frequently asked questions" />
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
