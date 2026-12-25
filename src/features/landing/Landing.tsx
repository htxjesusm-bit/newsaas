import { Link } from 'react-router-dom';
import {
  ArrowRight, Check, Cloud, FileText, HardHat, Lock, MapPin, Plus, Radar, Route, Ruler, Bookmark, Camera, Download, KeyRound, Building2,
} from 'lucide-react';
import { PlanSelection } from '@/features/billing/PlanSelection';
import { LandingLayout, Pill, useMeta } from './LandingLayout';
import { IndustryArt, type Industry } from './visuals';
import { AiModes, Confidence, MapTour, Numbers } from './Showcase';
import { CtaBand } from '@/features/site/Pages';
import { UndergroundDemo } from './UndergroundDemo';

const TITLE = 'Ractify | Artificial Maps';
const DESCRIPTION = 'Ractify is AI-powered underground infrastructure intelligence. Explore utility records in 2D and 3D, ask Ractify AI, review potential conflicts and plan fiber, telecom and excavation work.';

function Head({ id, label, title, sub, left = false }: { id: string; label: string; title: string; sub?: string; left?: boolean }) {
  return (
    <div className={`lp-head${left ? ' lp-head--left' : ''}`} data-reveal>
      <Pill>{label}</Pill>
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
      <Numbers />
      <Platform />
      <AiInAction />
      <HowSure />
      <Compare />
      <Solutions />
      <HowItWorks />
      <DataAndSecurity />
      <PricingSection />
      <Faq />
      <About />
      <CtaBand />
    </LandingLayout>
  );
}

function Platform() {
  return (
    <section id="platform" className="lp-section" aria-labelledby="platform-title">
      <div className="lp-wrap">
        <Head id="platform-title" label="The Ractify map" title="Look down before you dig in." sub="Ractify draws what cities, counties and utilities have published about the ground beneath your job. These are real records, loaded live." />
        <MapTour />
      </div>
    </section>
  );
}

function AiInAction() {
  return (
    <section id="ai" className="lp-section" aria-labelledby="ai-title">
      <div className="lp-wrap">
        <Head id="ai-title" label="Ractify AI" title="Ask the ground a question." sub="Ractify AI does the research a person would do by hand: it finds the place, searches the records, measures the distances and shows you where every fact came from." />
        <AiModes />
      </div>
    </section>
  );
}

function HowSure() {
  return (
    <section id="confidence" className="lp-section" aria-labelledby="sure-title">
      <div className="lp-wrap lp-split lp-split--top">
        <div className="lp-head lp-head--left" data-reveal>
          <Pill>Position confidence</Pill>
          <h2 id="sure-title">Ractify tells you how sure it is.</h2>
          <p>A line on a map is a claim, not a fact. Ractify labels every record with where it came from and how far to trust it, and says so when a depth or an owner is missing.</p>
          <p>Only field work makes a record verified. Always request 811 locates and confirm positions on site before excavation.</p>
        </div>
        <Confidence />
      </div>
    </section>
  );
}

function Compare() {
  const rows: [string, string, string][] = [
    ['Finding the records', 'A separate portal for each city, county and utility', 'One Ractify map, loaded from each publisher'],
    ['Knowing the source', 'A PDF or a screenshot with no history', 'Publisher and confidence on every record, with its date when stated'],
    ['Seeing depth', 'Notes in the margin of a drawing', '3D view with recorded depths, and estimates marked as estimates'],
    ['Checking a bore route', 'Compare drawings by eye', 'Ractify screens the route for crossings and close passes'],
    ['Asking a question', 'Call around and wait', 'Ask Ractify AI and read the records it cites'],
    ['Sharing with the crew', 'Marked-up prints and group texts', 'The same map in the office and on a phone in the field'],
  ];
  return (
    <section id="why-ractify" className="lp-section" aria-labelledby="why-title">
      <div className="lp-wrap">
        <Head id="why-title" label="Why Ractify" title="The records exist. Finding them was the hard part." />
        <div className="lp-compare-wrap" tabIndex={0} aria-label="Planning without and with Ractify, scrolls sideways on small screens" data-reveal>
          <table className="lp-compare lp-compare--text">
            <thead><tr><th scope="col"><span className="lp-sr">Task</span></th><th scope="col">Without Ractify</th><th scope="col" className="is-hot">With Ractify</th></tr></thead>
            <tbody>{rows.map(([t, w, r]) => <tr key={t}><th scope="row">{t}</th><td>{w}</td><td className="is-hot">{r}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function Solutions() {
  const cols: { id: Industry; icon: typeof Route; title: string; pitch: string; points: string[] }[] = [
    { id: 'fiber-optic', icon: Route, title: 'Fiber Optic', pitch: 'Plan, build and document fiber routes end to end.', points: ['Review mapped utilities along a proposed route', 'Screen proposed bores against recorded utilities', 'Inspect recorded depths in 3D where available'] },
    { id: 'telecommunications', icon: Radar, title: 'Telecommunications', pitch: 'Check recorded utilities along the proposed route.', points: ['Power, gas, water, sewer and telecom records on one map', 'Research service providers and available records with Ractify AI', 'Role-based access for office, engineering and field'] },
    { id: 'underground-construction', icon: HardHat, title: 'Underground Construction', pitch: "Review site conditions before excavation.", points: ['Recorded utilities with position confidence', 'Field captures with photos and GPS', 'Compare planned work with mapped crossings'] },
  ];
  return (
    <section id="solutions" className="lp-section" aria-labelledby="solutions-title">
      <div className="lp-wrap">
        <Head id="solutions-title" label="Solutions" title="Ractify is built for the people who break ground." sub="Coordinate fiber deployment, telecom construction and excavation from the same Ractify map." />
        <div className="lp-grid lp-grid--3">
          {cols.map(({ id, icon: Icon, title, pitch, points }, i) => (
            <article key={title} className="lp-card lp-ind" data-reveal style={{ ['--d' as string]: `${i * 0.1}s` }}>
              <div className="lp-ind__art"><IndustryArt id={id} /></div>
              <h3><Icon size={20} aria-hidden />{title}</h3>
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
    { title: 'Launch Ractify', text: 'Search a U.S. address and Ractify brings up the utility records published for that street.' },
    { title: 'Question the route', text: 'Draw a bore or trench. Ractify flags what it crosses, and Ractify AI explains the source, confidence and recorded depth.' },
    { title: 'Verify in the field', text: 'Flag potential crossings for the crew. Request 811 locates and confirm utility positions in the field before excavation.' },
  ];
  return (
    <section id="how-it-works" className="lp-section" aria-labelledby="how-title">
      <div className="lp-wrap">
        <Head id="how-title" label="How it works" title="From an address to field verification." />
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

function DataAndSecurity() {
  const chips: { icon: typeof MapPin; label: string }[] = [
    { icon: FileText, label: 'As-builts, plans and permits' }, { icon: Camera, label: 'Photos and video with GPS' }, { icon: MapPin, label: 'Drawing and field capture' },
    { icon: Ruler, label: 'Distance and area' }, { icon: Bookmark, label: 'Saved map views' }, { icon: Download, label: 'GeoJSON and CSV export' },
  ];
  const sec: { icon: typeof MapPin; title: string; text: string }[] = [
    { icon: Lock, title: 'Encrypted', text: 'Data is encrypted in transit and at rest.' },
    { icon: KeyRound, title: 'Role-based access', text: 'Assign permissions by role for office staff and field crews.' },
    { icon: Building2, title: 'Private company workspaces', text: "Each company's data is isolated from every other company's at the database level." },
    { icon: Cloud, title: 'Secure sign-in', text: 'Each team member signs in with an individual account.' },
  ];
  return (
    <section className="lp-section" aria-labelledby="data-title">
      <div className="lp-wrap lp-grid lp-grid--2">
        <div className="lp-card" data-reveal>
          <Pill>Your data</Pill>
          <h2 id="data-title" className="lp-card__title">Your knowledge belongs on the Ractify map</h2>
          <p>Upload the drawings and photos you already have, capture what crews find on site, and export your records from Ractify whenever you need them.</p>
          <ul className="lp-chips">{chips.map(({ icon: Icon, label }) => <li key={label} className="lp-chip"><Icon size={22} aria-hidden />{label}</li>)}</ul>
        </div>
        <div className="lp-card" data-reveal style={{ ['--d' as string]: '.1s' }}>
          <Pill>Security</Pill>
          <h2 className="lp-card__title">What you put in Ractify stays yours</h2>
          <ul className="lp-sec-list">
            {sec.map(({ icon: Icon, title, text }) => <li key={title}><span className="lp-ico"><Icon size={18} aria-hidden /></span><div><b>{title}</b>{text}</div></li>)}
          </ul>
          <Link to="/security" className="lp-more">How Ractify protects your data <ArrowRight size={16} aria-hidden /></Link>
        </div>
      </div>
    </section>
  );
}

function PricingSection() {
  return (
    <section id="pricing" className="lp-section" aria-labelledby="pricing-title">
      <div className="lp-wrap">
        <Head id="pricing-title" label="Pricing" title="Put Ractify to work for your team." sub="Every plan includes the full Ractify map and Ractify AI. Plans differ by team size and support." />
        <PlanSelection overview />
        <p className="lp-price__foot">Prices in USD before applicable taxes. <Link to="/pricing">Compare every plan side by side</Link>.</p>
      </div>
    </section>
  );
}

const FAQS: [string, string][] = [
  ['What is Ractify?', 'Ractify is an AI-powered map of underground infrastructure. Contractors use it to review utility records, plan routes and identify potential conflicts before excavation.'],
  ['Does Ractify show every underground utility?', 'No map does. Coverage varies by location and source. A blank area does not rule out buried utilities. Depth is shown only when recorded.'],
  ['Who is Ractify for?', 'Estimators, engineers and field crews working on fiber, telecommunications and underground construction projects.'],
  ['Does Ractify replace 811?', 'No. Always request 811 locates and verify utility positions in the field before excavation.'],
  ['What can I add to Ractify?', 'As-built drawings, plans and permits (PDF or image), photos and video with GPS, and the routes, structures and utilities you draw. You can export your records as GeoJSON or CSV. To bring existing GIS files into Ractify, contact our team.'],
  ['Can my whole crew use Ractify?', 'Yes. Invite your team and give each person a role. Plans include 3, 10 or 25 team members. Ractify works on phones and tablets in the field.'],
  ['Is my data secure in Ractify?', "Your data is encrypted in transit and at rest, access is role-based, and each company's workspace is isolated from every other company at the database level."],
];

function Faq() {
  return (
    <section id="faq" className="lp-section" aria-labelledby="faq-title">
      <div className="lp-wrap">
        <Head id="faq-title" label="FAQ" title="What people ask about Ractify" />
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
    <section id="about" className="lp-section" aria-labelledby="about-title">
      <div className="lp-wrap">
        <div className="lp-head" data-reveal>
          <Pill>About Ractify</Pill>
          <h2 id="about-title">Under every street is a second street.</h2>
          <p>Water, gas, power and fiber run beneath the roads we drive on, and what is known about them is scattered across thousands of offices. Ractify brings those records to one map and gives them a voice: an AI that answers with its sources.</p>
          <p>We built Ractify for the people who have to dig there.</p>
        </div>
      </div>
    </section>
  );
}
