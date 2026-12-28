import type { ReactNode } from 'react';
import { ExternalLink, MapPin, Phone } from 'lucide-react';
import type { AddressReport as Report, NearKind, ReportRow, ReportSection } from '@/core/gis/addressReport';
import { onIt, type PanelRow } from '@/core/gis/nearRow';
import { UTILITY_KINDS } from '@/core/gis/utilityKind';
import { far } from '@/core/gis/words';

const COLOR: Record<NearKind, string> = {
  water: UTILITY_KINDS.water.color, well: UTILITY_KINDS.water.color, sewer: UTILITY_KINDS.sewer.color, septic: UTILITY_KINDS.sewer.color, storm: UTILITY_KINDS.storm.color,
  gas: UTILITY_KINDS.gas.color, electric: UTILITY_KINDS.electric.color, telecom: UTILITY_KINDS.fiber_ug.color,
};

/** "811 or 800-344-8377": each number can be tapped to call. */
function Phones({ text }: { text: string }) {
  return <span className="arpt-phone"><Phone size={13} aria-hidden /> {text.split(/(\(?\b\d{3}\)?[ -]\d{3}-\d{4}\b|\b811\b)/).map((t, i) => {
    const n = t.replace(/\D/g, '');
    return n === '811' || n.length === 10 ? <a key={i} href={`tel:${n === '811' ? n : `+1${n}`}`}>{t}</a> : t;
  })}</span>;
}

function Facts({ rows }: { rows: ReportRow[] }) {
  return <dl className="arpt-facts">{rows.map((r, i) => (
    <div key={r.label + i}>
      <dt>{r.label}</dt>
      <dd>
        <span className="arpt-v">{r.value}</span>
        {(r.phone || r.url) && <span className="arpt-links">{r.phone && <Phones text={r.phone} />}{r.url && <a href={r.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={13} aria-hidden /> {/echo\.epa\.gov/.test(r.url) ? 'EPA record' : 'Website'}</a>}</span>}
        {r.note && <span className="arpt-note">{r.note}</span>}
      </dd>
    </div>
  ))}</dl>;
}

/** The closest record of each utility: what it is, how far and which way, and its facts. */
function Records({ rows, onOpen }: { rows: PanelRow[]; onOpen?: (r: PanelRow) => void }) {
  return <ul className="arpt-near">{rows.map((r, i) => r.kind ? (
    <li key={r.kind} data-kind={r.kind}>
      <i style={{ background: COLOR[r.kind] }} aria-hidden />
      <div className="arpt-near__what">
        <span className="arpt-near__kind">{r.label}</span><strong>{r.what}</strong>{r.note && <span className="arpt-note">{r.note}</span>}
        {onOpen && r.at && <button type="button" className="arpt-near__go" aria-label={`${r.what}: ${r.id ? 'open the record' : 'show on the map'}`} onClick={() => onOpen(r)}><MapPin size={13} aria-hidden /> {r.id ? 'Open record' : 'Show on map'}</button>}
      </div>
      <p className="arpt-near__far"><strong>{onIt(r.distanceM!) ? 'Here' : far(r.distanceM!)}</strong><span>{onIt(r.distanceM!) ? r.value.split(', ').pop() : r.way}</span></p>
    </li>
  ) : <li key={r.label + i} className="arpt-near__none"><strong>{r.label}</strong><span>{r.value}</span></li>)}</ul>;
}

function Part({ s, children, className = '' }: { s: Pick<ReportSection, 'title' | 'note'>; children: ReactNode; className?: string }) {
  return <section className={`arpt-part ${className}`} aria-label={s.title}><h4>{s.title}</h4>{children}{s.note && <p className="arpt-small">{s.note}</p>}</section>;
}

/**
 * The report on one address, the same beside the map and in Ask Ractify: a short summary, then every detail in its own
 * part. `rows` replaces the closest records where the map knows better ones; `lead` is the answer to a question asked about the address.
 */
export function AddressReport({ r, rows, lead, more, onOpen }: { r: Report; rows?: PanelRow[]; lead?: ReactNode; /** Shown under the closest records. */ more?: ReactNode; onOpen?: (r: PanelRow) => void }) {
  const top = r.sections.filter((s) => s.id === 'summary' || s.id === 'records'), rest = r.sections.filter((s) => !top.includes(s));
  return (
    <div className="arpt"><div className="arpt-grid">
      {top.map((s) => s.id === 'records'
        ? <Part key={s.id} s={s}><Records rows={rows ?? s.rows} onOpen={onOpen} />{more}</Part>
        : <Part key={s.id} s={s} className="arpt-part--sum">{lead}<Facts rows={s.rows} /></Part>)}
      <div className="arpt-cols">{rest.map((s) => <Part key={s.id} s={s}><Facts rows={s.rows} /></Part>)}</div>
      {!!r.providers?.length && <p className="arpt-small">Data providers: {r.providers.join(', ')}. The publisher of each pipe or line is named beside it.</p>}
      {r.silent.length > 0 && <p className="arpt-small">Did not answer in time: {r.silent.join(', ')}. Open the address again in a minute for the rest.</p>}
    </div></div>
  );
}

/** The closest records alone, for the moments the full report is not there. */
export function ClosestRecords({ rows, onOpen }: { rows: PanelRow[]; onOpen: (r: PanelRow) => void }) {
  return <div className="arpt"><div className="arpt-grid"><Part s={{ title: 'Closest pipes and lines on the map' }}><Records rows={rows} onOpen={onOpen} /></Part></div></div>;
}
export const ReportFacts = ({ title, rows }: { title: string; rows: ReportRow[] }) => <div className="arpt"><div className="arpt-grid"><Part s={{ title }}><Facts rows={rows} /></Part></div></div>;
