import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, Download, ExternalLink, MapPin } from 'lucide-react';
import { TRUST_HINT, TRUST_LABEL, type ResearchResult, type ResearchTurn } from '@/core/ai/research';
import { addressOf, buildSections, feet, fieldsOf, installedOf, materialOf, nameOf, NOT_CHECKED, placeOf, plainWords, RECORD_LIMIT, reportCsv, sizeOf, sourceOf, countSources, type RecordSet, type Section } from '@/core/ai/report';
import { download } from '@/core/download';

interface Open { focus?: string; cited: Set<string>; onShow?: (r: ResearchResult) => void; onOpen?: (r: ResearchResult) => void }
const FIRST = 5;

/** Everything on record about one row. */
function Details({ r, onShow, onOpen }: { r: ResearchResult } & Pick<Open, 'onShow' | 'onOpen'>) {
  const [raw, setRaw] = useState(false);
  const f = fieldsOf(r), src = sourceOf(r), size = sizeOf(r);
  const facts: [string, string | undefined][] = [
    ['Size', size && (size.noUnit ? `${size.text} (the source does not state the unit)` : size.text)], ['Material', materialOf(r)], ['Installed', installedOf(r)], ['Address', addressOf(r)],
    ...r.dates.filter((d) => d.value !== installedOf(r)).map((d): [string, string] => [d.label, d.value]), ['Position', r.location], ...f.main,
  ];
  return (
    <div className="rpt-detail">
      {r.subtitle && !(r.kind === 'utility' && (size || addressOf(r))) && <p className="rpt-detail__sub">{r.subtitle}</p>}
      <dl className="rpt-facts">
        {facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        <div><dt>How reliable</dt><dd>{TRUST_LABEL[r.trust]} <span className="rsx-muted">· {r.verification}</span></dd></div>
        {r.missing.length > 0 && <div><dt>Not on record</dt><dd>{r.missing.join(', ')}</dd></div>}
      </dl>
      <p className="rpt-detail__src">{r.confidence} Source: {r.sourceUrl ? <a className="link" href={r.sourceUrl} target="_blank" rel="noreferrer noopener">{src.name} <ExternalLink size={11} aria-hidden /></a> : src.name}{src.org ? `, ${src.org}` : ''}{r.lastUpdated ? `, updated ${r.lastUpdated}` : ''}.</p>
      {raw && <dl className="rpt-facts rpt-facts--raw">{f.raw.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      <div className="rsx-actions">
        {onShow && r.geometry && <button type="button" className="btn btn--secondary btn--sm" onClick={() => onShow(r)}><MapPin size={14} /> Show on map</button>}
        {onOpen && r.open && <button type="button" className="btn btn--secondary btn--sm" onClick={() => onOpen(r)}>{r.open.kind === 'project' ? 'Open project' : 'Open record'}</button>}
        {f.raw.length > 0 && <button type="button" className="rsx-linkbtn" aria-expanded={raw} onClick={() => setRaw(!raw)}>{raw ? 'Hide' : 'Show'} the source’s {f.raw.length} original fields</button>}
      </div>
    </div>
  );
}

/** One kind of record as a table: only the columns its records fill. A row opens to everything on record. */
function RecordTable({ set, focus, cited, onShow, onOpen }: { set: RecordSet } & Open) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string>();
  useEffect(() => { if (focus && set.records.some((r) => r.id === focus)) setOpen(focus); }, [focus, set.records]);
  const rows = all ? set.records : set.records.filter((r, i) => i < FIRST || cited.has(r.id) || r.id === focus);
  const has = (f: (r: ResearchResult) => unknown) => set.records.some((r) => f(r));
  const utility = set.records[0].kind === 'utility';
  const col = { size: has(sizeOf), material: has(materialOf), installed: has(installedOf), address: has(addressOf), distance: has((r) => r.distanceM !== undefined) };
  const bare = !col.size || !col.material; // hydrants, service lines: the address tells them apart, also where it is narrow
  const span = 3 + Number(col.size) + Number(col.material) + Number(col.installed) + Number(col.address) + Number(col.distance) + Number(!utility);
  const noUnit = rows.some((r) => sizeOf(r)?.noUnit);
  return (
    <div className="rpt-set">
      <h5 className="rpt-set__title">{set.title} <span>{set.records.length}</span></h5>
      {plainWords(set.title) && <p className="rpt-plain">{plainWords(set.title)}</p>}
      <table className="rpt-table">
        <thead><tr>
          <th scope="col" className="rpt-no"><abbr title="Number on the map">No.</abbr></th><th scope="col">{utility ? 'Record' : 'Name'}</th>
          {!utility && <th scope="col">Organization</th>}
          {col.size && <th scope="col">Size</th>}{col.material && <th scope="col">Material</th>}
          {col.installed && <th scope="col" className="is-wide">Installed</th>}{col.address && <th scope="col" className={bare ? undefined : 'is-wide'}>Address</th>}
          {col.distance && <th scope="col" className="is-num">Distance</th>}
          <th scope="col" className="is-wide">How reliable</th>
        </tr></thead>
        <tbody>
          {rows.map((r) => {
            const on = open === r.id, size = sizeOf(r), name = utility ? nameOf(r).name : r.title;
            return (
              <Fragment key={r.id}>
                <tr id={`rsx-${r.id}`} className={`rpt-row${on ? ' is-open' : ''}${cited.has(r.id) ? ' is-cited' : ''}`} onClick={() => setOpen(on ? undefined : r.id)}>
                  <td className="rpt-no"><span className="rpt-pin">{r.id.slice(1)}</span></td>
                  <th scope="row"><button type="button" className="rpt-open" aria-expanded={on} aria-label={`${r.title}: details`} onClick={(e) => { e.stopPropagation(); setOpen(on ? undefined : r.id); }}><ChevronDown size={14} aria-hidden /> <span>{name}</span></button></th>
                  {!utility && <td>{sourceOf(r).org ?? '–'}</td>}
                  {col.size && <td className="is-nowrap">{size ? <>{size.text}{size.noUnit && <sup>†</sup>}</> : '–'}</td>}
                  {col.material && <td>{materialOf(r) ?? '–'}</td>}
                  {col.installed && <td className="is-wide is-nowrap">{installedOf(r) ?? '–'}</td>}
                  {col.address && <td className={bare ? undefined : 'is-wide'}>{addressOf(r) ?? '–'}</td>}
                  {col.distance && <td className="is-num is-nowrap">{r.crosses ? <span className="rpt-cross"><AlertTriangle size={12} aria-hidden /> Crosses</span> : r.distanceM === undefined ? '–' : feet(r.distanceM)}</td>}
                  <td className="is-wide"><span className={`rsx-tag rsx-trust--${r.trust}`} title={TRUST_HINT[r.trust]}>{TRUST_LABEL[r.trust]}</span></td>
                </tr>
                {on && <tr className="rpt-more"><td colSpan={span}><Details r={r} onShow={onShow} onOpen={onOpen} /></td></tr>}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {noUnit && <p className="rpt-note">† The source gives a number without a unit.</p>}
      {set.records.length > FIRST && (all || rows.length < set.records.length) && <button type="button" className="rsx-linkbtn rpt-all" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${set.records.length}`}</button>}
    </div>
  );
}

function ReportSection({ s, start, ...rest }: { s: Section; start: boolean } & Open) {
  const [open, setOpen] = useState(start);
  const { focus } = rest;
  useEffect(() => { if (focus && s.sets.some((x) => x.records.some((r) => r.id === focus))) setOpen(true); }, [focus, s]);
  return (
    <section className={`rpt-section${open ? ' is-open' : ''}`} aria-label={s.title}>
      <h4><button type="button" className="rpt-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i style={{ background: s.color ?? 'var(--edge)' }} aria-hidden />
        <span className="rpt-head__t">{s.title}</span><span className="rpt-head__s">{s.summary}</span><ChevronDown size={18} aria-hidden />
      </button></h4>
      {open && s.sets.map((set) => <RecordTable key={set.title} set={set} {...rest} />)}
    </section>
  );
}

/** Is there anything to put in the tables? (The searched place alone is not a record.) */
export const hasRecords = (t: Pick<ResearchTurn, 'results'>) => t.results.some((r) => r.kind !== 'place');

/** The records found, for a crew: what is closest, then all of it by utility. `children` are buttons under the heading. */
export function ResearchReport({ t, brief, focus, onJump, onShow, onOpen, children }: { t: ResearchTurn; /** An address report above already names the closest ones. */ brief?: boolean; onJump: (id: string) => void; children?: ReactNode } & Omit<Open, 'cited'>) {
  const sections = useMemo(() => buildSections(t.results, t.cited), [t.results, t.cited]);
  const cited = useMemo(() => new Set(t.cited), [t.cited]);
  const sources = useMemo(() => countSources(t.results), [t.results]);
  const count = sections.reduce((n, s) => n + s.count, 0);
  const place = placeOf(t), date = new Date(t.askedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return (
    <section className="rpt-card" aria-label="Records found">
      <header className="rpt-title">
        <div>
          <h3>Records found</h3>
          {place && <p>{t.area ? `Within ${feet(t.area.radiusM)} of ${place}` : place}</p>}
          <p className="rsx-muted">{count} record{count === 1 ? '' : 's'}{sources ? ` from ${sources} source${sources === 1 ? '' : 's'}` : ''} · {date}</p>
        </div>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => download(`ractify-research-${t.askedAt.slice(0, 10)}.csv`, `\uFEFF${reportCsv(t.results, t.cited)}`, 'text/csv')}><Download size={14} /> Spreadsheet</button>
      </header>
      {t.results.filter((r) => r.kind === 'utility').length >= RECORD_LIMIT && <p className="rpt-note">These are the closest ones. There may be more: ask about one utility or a smaller area.</p>}
      {t.activity.some((a) => a.summary?.includes(NOT_CHECKED)) && <p className="rpt-note">Some sources did not answer, so records may be missing. Ask again later to check them.</p>}
      {t.stopped && <p className="notice">The search stopped before it finished, so records may be missing.</p>}
      {children}
      {!brief && sections.some((s) => s.closest) && (
        <div className="rpt-near">
          <h4>Closest pipes and lines</h4>
          <ul>{sections.map((s) => s.closest && (
            <li key={s.id}><button type="button" onClick={() => onJump(s.closest!.id)}>
              <i style={{ background: s.color ?? 'var(--edge)' }} aria-hidden />
              <span>{s.title}</span><strong className={s.closest.crosses ? 'is-cross' : undefined}>{s.closest.distance}</strong><span>{s.closest.what}</span>
            </button></li>
          ))}</ul>
        </div>
      )}
      {cited.size > 0 && cited.size < count && <p className="rpt-note"><span className="rpt-key" aria-hidden /> A red number marks a record that best answers your question.</p>}
      {sections.map((s, i) => <ReportSection key={s.id} s={s} start={i === 0 || s.cited} focus={focus} cited={cited} onShow={onShow} onOpen={onOpen} />)}
    </section>
  );
}
