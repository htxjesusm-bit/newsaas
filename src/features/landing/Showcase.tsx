import type { CSSProperties } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { CONFIDENCE, CONFIDENCE_ORDER } from '@/core/gis/meta';
import { CATALOG, CATALOG_STATS } from '@/features/site/facts';
import { Tabs } from './Tabs';

/** What Ractify is connected to, counted from its own catalog. */
export function Numbers() {
  return (
    <section className="lp-section lp-numbers" aria-labelledby="numbers-title">
      <div className="lp-wrap">
        <h2 id="numbers-title" className="lp-numbers__title">What Ractify can read</h2>
        <dl>{CATALOG_STATS.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>
        <p>Counted in the Ractify catalog on {CATALOG.on}. Records are held by their publishers. Coverage varies by location and is not complete anywhere.</p>
      </div>
    </section>
  );
}

/** A real screen of the product with public records. How to take it again: docs/BRANDING.md, "Screens". */
export function MapTour() {
  return (
    <figure className="lp-tour">
      <img src="/screens/ractify-map-satellite.webp" srcSet="/screens/ractify-map-satellite-1080.webp 1080w, /screens/ractify-map-satellite.webp 2160w" sizes="(max-width: 1240px) 100vw, 1200px" alt="The Ractify map of downtown Seattle on satellite imagery, with water, sewer, storm and fiber lines drawn along the streets and the map tools beside it." width={2160} height={1215} loading="lazy" />
      <figcaption>
        <div><h3>Every published line on the street</h3><p>Water, sewer, storm, gas, electric and telecom, each in its own color. Click a line to see who published it, when, and what it leaves out.</p></div>
        <div><h3>The same street from below</h3><p>Press 3D and Ractify places pipes and structures at their recorded depth. Where none is on record it uses a typical depth and marks it as an estimate.</p></div>
        <small>Seattle, Washington. Public records shown in Ractify. Powered by Esri. Imagery: Esri, Vantor, Earthstar Geographics, and the GIS User Community. Labels: Esri, HERE, Garmin, USGS, © OpenStreetMap contributors.</small>
      </figcaption>
    </figure>
  );
}

/** What Ractify AI does for each kind of question. The steps are the agent's real tools (api/_lib/research/agent.ts) and the drawing reader. */
const MODES: { id: string; label: string; ask: string; steps: string[]; note: string }[] = [
  { id: 'area', label: 'Research an area', ask: 'What is recorded underground around this address, and who publishes it?',
    steps: ['Finds the address on the map', 'Searches public utility records and your own around it', 'Names each publisher and how reliable the record is', 'Answers in plain words, with a numbered source for every fact'], note: 'If nothing is on record, Ractify AI says so. It never fills a gap with a guess.' },
  { id: 'bore', label: 'Check a bore', ask: 'Does my planned bore cross anything on record?',
    steps: ['Reads the route you drew in Ractify', 'Measures crossings and clearances against mapped utilities', 'Points out missing depths and weak positions', 'Explains each potential conflict and what is still unknown'], note: 'Distances are computed from the map, never estimated by the AI.' },
  { id: 'drawing', label: 'Read a drawing', ask: 'What does this as-built say?',
    steps: ['Reads the PDF or image you upload', 'Lists the utilities, notes and depths it states', 'Flags what is unclear on the sheet', 'Suggests points for lining the drawing up with the map'], note: 'You place the drawing and trace the lines. Ractify AI never draws a utility for you.' },
  { id: 'drive', label: 'Drive the map', ask: 'Take me to 901 Bagby Street and show only water.',
    steps: ['Moves the Ractify map to the place', 'Turns the right layers on and the rest off', 'Opens the record or tool you asked for', 'Leaves every record exactly as it was'], note: 'Ractify AI can look, but it cannot change your data.' },
];

export function AiModes() {
  return (
    <Tabs label="What you can ask Ractify AI" className="lp-ai" tabs={MODES.map((m) => ({ id: m.id, label: m.label, body: (
      <div className="lp-ai__in">
        <div className="lp-ai__ask">
          <p className="lp-ai__who">You ask</p>
          <p className="lp-ai__q">{m.ask}</p>
        </div>
        <div className="lp-ai__do">
          <h3><img src="/logo-symbol.svg" alt="" width={20} height={22} /> Ractify AI</h3>
          <ol>{m.steps.map((s) => <li key={s}><Check size={18} aria-hidden />{s}</li>)}</ol>
          <p className="lp-ai__note"><AlertTriangle size={17} aria-hidden />{m.note}</p>
        </div>
      </div>
    ) }))} />
  );
}

/** The map's own confidence labels, with the map's own colors. */
export function Confidence() {
  return (
    <ul className="lp-sure" data-reveal>
      {CONFIDENCE_ORDER.map((c) => (
        <li key={c} style={{ ['--k' as string]: CONFIDENCE[c].color } as CSSProperties}>
          <i aria-hidden /><div><b>{CONFIDENCE[c].label}</b><span>{CONFIDENCE[c].meaning}</span></div>
        </li>
      ))}
    </ul>
  );
}
