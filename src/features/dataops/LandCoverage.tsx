/**
 * Land coverage and publisher connections (data operations center). Two things are tracked apart: the map opens over
 * every square of land, and a square counts as covered only where a publisher has a record in it.
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '@/features/billing/client';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { formatNumber as n } from '@/core/format';

interface Totals { squares: number; any: number; local: number; none: number; kinds: number[]; byCount: number[]; score: number }
type Run = [number, number, number, number, string];
interface LandReport { countedOn: string; kinds: string[]; partly?: number; silent?: number; nation?: Totals; states?: ({ state: string; name: string } & Totals)[]; state?: string; total?: Totals; counties?: ({ id: string; name: string } & Totals)[]; runs?: Run[] }
interface ConnReport {
  checkedOn: string; layers: number; failed: { id: string; title: string; provider: string; url: string }[]; updates: { recent: number; older: number; unknown: number };
  providers: { name: string; layers: number; records: number; kinds: string[]; edit: string | null }[]; notConnected: { name: string; status: string; reason: string }[];
}
function useOps<T>(body: Record<string, unknown>): { res: T | null; err: string } {
  const [res, setRes] = useState<T | null>(null), [err, setErr] = useState(''), key = JSON.stringify(body);
  useEffect(() => { let on = true; setRes(null); setErr(''); api<T>('/api/gis/public', { method: 'POST', body: JSON.parse(key) as Record<string, unknown> }).then((r) => on && setRes(r)).catch((e) => on && setErr((e as Error).message)); return () => { on = false; }; }, [key]);
  return { res, err };
}
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(a && a / b < 0.1 ? 1 : 0)}%` : '0%');
/** One hue, dark to light, by how many of the 13 categories have a record; neutral where none has. */
const STEPS = [['#34343c', 'None found'], ['#234a80', '1 category'], ['#3a74c4', '2'], ['#74a9ec', '3 or 4'], ['#c9e0fb', '5 or more']] as const;
const WANTED = 13;
const found = (m: number) => { let c = 0; for (let i = 0; i < WANTED; i++) if (m & (1 << i)) c++; return c; };
const step = (c: number) => (c > 4 ? 4 : c > 2 ? 3 : c);
const sum = (a: number[], from: number) => a.slice(from).reduce((s, v) => s + v, 0);

export function Land() {
  const [state, setState] = useState(''), [q, setQ] = useState('');
  const { res, err } = useOps<LandReport>({ action: 'ops_land', state });
  if (err) return <p className="notice notice--warn">{err}</p>;
  if (!res) return <p className="empty" role="status">Loading…</p>;
  const t = res.nation ?? res.total!, areas = res.states?.map((s) => ({ ...s, id: s.state })) ?? res.counties ?? [];
  return (
    <div className="stack">
      <p className="sub">All land in the 50 states, DC and Puerto Rico in squares of 0.1 degree (about 6 by 7 miles), whether anyone lives there or not, counted on {res.countedOn}. The map opens over every square in 2D and 3D; that is not the same as having utility records there. “None found” is unknown, never proof that nothing is buried: always call 811.</p>
      <section className="kpis" aria-label="Land totals">
        <div className="kpi"><span className="kpi__label">Land the map covers</span><span className="kpi__value">100%</span><span className="kpi__note">{n(t.squares)} squares</span></div>
        <div className="kpi"><span className="kpi__label">At least 1 of 13 categories</span><span className="kpi__value">{pct(t.any, t.squares)}</span><span className="kpi__note">{n(t.none)} squares have none</span></div>
        <div className="kpi"><span className="kpi__label">At least 3 of 13 categories</span><span className="kpi__value">{pct(sum(t.byCount, 3), t.squares)}</span><span className="kpi__note">{n(sum(t.byCount, 3))} squares</span></div>
        <div className="kpi"><span className="kpi__label">All 13 categories</span><span className="kpi__value">{pct(t.byCount[WANTED], t.squares)}</span><span className="kpi__note">{n(t.byCount[WANTED])} squares</span></div>
        <div className="kpi"><span className="kpi__label">Category score</span><span className="kpi__value">{pct(t.score, 1)}</span><span className="kpi__note">categories found, of 13 looked for in every square</span></div>
      </section>
      <p className="sub">One record never makes a square fully covered: it counts for its own category only, and even then says nothing about how much of that category is mapped there.{!!(res.silent || res.partly) && ` ${n(res.silent ?? 0)} layers did not answer and ${n(res.partly ?? 0)} answered only in part, so real coverage may be higher.`}</p>
      <Card flush title="Each category, measured on its own"><div className="table-wrap"><table className="table"><thead><tr><th>Category</th><th>Squares with a record</th><th>Share of land</th><th>Squares without</th></tr></thead>
        <tbody>{res.kinds.map((k, i) => <tr key={k}><td>{k}</td><td>{n(t.kinds[i])}</td><td>{pct(t.kinds[i], t.squares)}</td><td>{n(t.squares - t.kinds[i])}</td></tr>)}</tbody></table></div></Card>
      {!state && <Homes />}
      {res.runs && <Card title={`Land in ${state}`}><LandMap runs={res.runs} kinds={res.kinds} names={new Map(res.counties?.map((c) => [c.id, c.name]))} /></Card>}
      <div className="toolbar">
        {state && <Button size="sm" onClick={() => { setState(''); setQ(''); }}>All states</Button>}
        <input className="input toolbar__search" placeholder={state ? 'Filter counties' : 'Filter states'} aria-label={state ? 'Filter counties' : 'Filter states'} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Card flush title={`${state ? 'Counties' : 'States'}, lowest category score first`}><div className="table-wrap"><table className="table">
        <thead><tr><th>{state ? 'County' : 'State'}</th><th>Squares</th><th>Category score</th><th>1 or more</th><th>3 or more</th><th>None found</th>{res.kinds.map((k) => <th key={k}>{k}</th>)}</tr></thead>
        <tbody>{areas.filter((s) => `${s.id} ${s.name}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.score - b.score).map((s) => <tr key={s.id}>
          <td>{state ? s.name : <Button size="sm" onClick={() => { setState(s.id); setQ(''); }}>{s.name}</Button>}</td><td>{n(s.squares)}</td><td>{pct(s.score, 1)}</td><td>{pct(s.any, s.squares)}</td><td>{pct(sum(s.byCount, 3), s.squares)}</td><td>{n(s.none)}</td>{s.kinds.map((k, i) => <td key={res.kinds[i]}>{pct(k, s.squares)}</td>)}</tr>)}</tbody>
      </table></div></Card>
    </div>
  );
}

function LandMap({ runs, kinds, names }: { runs: Run[]; kinds: string[]; names: Map<string, string> }) {
  const ref = useRef<HTMLCanvasElement>(null); const [tip, setTip] = useState('Point at a square to see what was found there.'), [only, setOnly] = useState(-1);
  // Alaska crosses the date line: squares east of it are drawn past the western end.
  const at = (x: number) => (x > 0 ? x - 3600 : x);
  const x0 = Math.min(...runs.map((r) => at(r[0]))), x1 = Math.max(...runs.map((r) => at(r[0]) + r[2])), y0 = Math.min(...runs.map((r) => r[1])), y1 = Math.max(...runs.map((r) => r[1])) + 1;
  const squash = Math.cos((((y0 + y1) / 20) * Math.PI) / 180), px = Math.max(2, Math.min(14, Math.floor(900 / ((x1 - x0) * squash)), Math.floor(560 / (y1 - y0))));
  const w = Math.round((x1 - x0) * px * squash), h = (y1 - y0) * px;
  useEffect(() => {
    const c = ref.current?.getContext('2d'); if (!c) return;
    c.clearRect(0, 0, w, h);
    for (const [x, y, len, m] of runs) { c.fillStyle = STEPS[only < 0 ? step(found(m)) : m & (1 << only) ? 3 : 0][0]; for (let i = 0; i < len; i++) { const a = Math.round((at(x) + i - x0) * px * squash), b = Math.round((at(x) + i + 1 - x0) * px * squash), gap = px > 5 ? 1 : 0; c.fillRect(a, (y1 - 1 - y) * px, b - a - gap, px - gap); } }
  });
  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = Math.floor(((e.clientX - r.left) / r.width) * (x1 - x0)) + x0, y = y1 - 1 - Math.floor(((e.clientY - r.top) / r.height) * (y1 - y0));
    const s = runs.find((k) => k[1] === y && x >= at(k[0]) && x < at(k[0]) + k[2]);
    setTip(s ? `${names.get(s[4]) ?? ''} ${(y / 10 + 0.05).toFixed(2)}, ${(x / 10 + 0.05).toFixed(2)}: ${found(s[3])} of 13${s[3] ? ` (${kinds.filter((_, i) => s[3] & (1 << i)).join(', ')})` : ', none found'}` : 'Outside the state.');
  };
  const legend = only < 0 ? STEPS : [STEPS[0], [STEPS[3][0], kinds[only]] as const];
  return (<>
    <div className="toolbar"><select className="input" aria-label="Category on the map" value={only} onChange={(e) => setOnly(Number(e.target.value))}><option value={-1}>How many categories</option>{kinds.map((k, i) => <option key={k} value={i}>{k}</option>)}</select></div>
    <p className="sub">{legend.map(([c, l]) => <span key={l} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginRight: 16 }}><span aria-hidden style={{ width: 12, height: 12, background: c, borderRadius: 2 }} />{l}</span>)}</p>
    <canvas ref={ref} width={w} height={h} style={{ maxWidth: '100%', touchAction: 'manipulation' }} role="img" aria-label="Squares of land by the utility categories found in them. The county table gives the same figures." onPointerMove={point} onPointerDown={point} />
    <p className="sub" aria-live="polite">{tip}</p>
  </>);
}

const WHY: Record<string, string> = { restricted: 'Restricted', not_physical: 'Not line locations', not_utility: 'Not utilities', download_only: 'Download only', requires_agreement: 'Needs an agreement' };
interface HomeTotals { homes: number; anyRecord: number; none: number; communityOnly: number; core: number; service: number; confirmed: number; nearby: Record<string, number> }
interface HomeRun { squares: number; withHomes: number; all: HomeTotals; states: Record<string, HomeTotals> }
interface HomesReport extends HomeRun { cycle: string; kinds: string[]; near: number; service: number; scanned: number; lastAt: string | null; sample: (HomeRun & { on: string; of: number }) | null; recent: { county: string; state: string; homes: number; anyRecord: number; at: string }[] }
const HOME_NAMES: Record<string, string> = { water: 'Water', sewer: 'Sewer', storm: 'Storm', electric: 'Electric (distribution)', gas: 'Gas (distribution)', fiber: 'Fiber', telecom: 'Telecom', conduit: 'Conduits and duct banks', pole: 'Poles', handhole: 'Handholes', vault: 'Vaults', cabinet: 'Cabinets', transmission: 'Transmission lines and pipelines (not counted as the home\'s)', other: 'Other' };
/**
 * Every home: residential buildings (FEMA USA Structures), each measured against the records the map shows around it.
 * A record nearby is not a connection: the rows keep nearby, service records and address matches apart.
 */
export function Homes() {
  const { res, err } = useOps<HomesReport>({ action: 'ops_homes' });
  if (err) return <p className="notice notice--warn">Every home: {err}</p>;
  if (!res) return null;
  const runs = [...(res.sample ? [{ label: `Nationwide measurement, ${res.sample.on}`, ...res.sample }] : []), ...(res.scanned ? [{ label: `Worker, ${res.cycle}`, ...res }] : [])];
  const big = runs.reduce<(typeof runs)[number] | null>((a, r) => (!a || r.all.homes > a.all.homes ? r : a), null);
  const rows: [string, (t: HomeTotals) => number][] = [
    [`An official or utility record within ${res.near} m`, (t) => t.anyRecord], ['Only community (OpenStreetMap) records', (t) => t.communityOnly], ['No record found', (t) => t.none],
    ['Water, sewer, electric and gas each on its own record', (t) => t.core], [`A service, lateral or meter record within ${res.service} m`, (t) => t.service], ['A service record naming this address', (t) => t.confirmed],
  ];
  return (
    <Card title="Every home">
      <p className="sub">Every residential building in FEMA's USA Structures (public domain, FEMA and Oak Ridge National Laboratory), outbuildings left out, is measured against the records the map itself shows around it, street tile by street tile. A main or pole within {res.near} m is <em>nearby</em>, never a connection; a service record within {res.service} m is counted apart, and only a service record naming the home's own address counts as confirmed. "No record found" means none is published, not that nothing is buried. The worker walks all {n(res.squares)} land squares every quarter, most populous counties first, and resumes where it stopped.</p>
      <section className="kpis" aria-label="Every home">
        <div className="kpi"><span className="kpi__label">Worker, {res.cycle}</span><span className="kpi__value">{n(res.scanned)} of {n(res.squares)}</span><span className="kpi__note">{res.scanned ? `squares; ${n(res.all.homes)} homes evaluated` : 'squares; starts at the next worker run'}</span></div>
        {res.sample && <div className="kpi"><span className="kpi__label">Nationwide measurement</span><span className="kpi__value">{n(res.sample.all.homes)} homes</span><span className="kpi__note">{n(res.sample.squares)} squares spread over the country, {res.sample.on}</span></div>}
        {big && <div className="kpi"><span className="kpi__label">With an official record within {res.near} m</span><span className="kpi__value">{pct(big.all.anyRecord, big.all.homes)}</span><span className="kpi__note">{pct(big.all.none, big.all.homes)} with no record found</span></div>}
        {big && <div className="kpi"><span className="kpi__label">All four core utilities on record</span><span className="kpi__value">{pct(big.all.core, big.all.homes)}</span><span className="kpi__note">water, sewer, electric and gas</span></div>}
      </section>
      {!!runs.length && <div className="table-wrap"><table className="table"><thead><tr><th>Homes</th>{runs.map((r) => <th key={r.label}>{r.label}</th>)}</tr></thead>
        <tbody><tr><td>Evaluated</td>{runs.map((r) => <td key={r.label}>{n(r.all.homes)}</td>)}</tr>
          {rows.map(([k, f]) => <tr key={k}><td>{k}</td>{runs.map((r) => <td key={r.label}>{n(f(r.all))} ({pct(f(r.all), r.all.homes)})</td>)}</tr>)}
          {res.kinds.map((k) => <tr key={k}><td>{HOME_NAMES[k] ?? k} within {res.near} m</td>{runs.map((r) => <td key={r.label}>{pct(r.all.nearby[k] ?? 0, r.all.homes)}</td>)}</tr>)}</tbody></table></div>}
      {big && <div className="table-wrap"><table className="table" aria-label="Homes by state"><thead><tr><th>State</th><th>Homes evaluated</th><th>Any official record</th><th>No record found</th><th>Water</th><th>Sewer</th><th>Storm</th><th>Electric</th><th>Gas</th><th>Fiber or telecom</th></tr></thead>
        <tbody>{Object.entries(big.states).sort((a, b) => a[1].anyRecord / (a[1].homes || 1) - b[1].anyRecord / (b[1].homes || 1)).map(([s, t]) => <tr key={s}><td>{s}</td><td>{n(t.homes)}</td><td>{pct(t.anyRecord, t.homes)}</td><td>{pct(t.none, t.homes)}</td>
          {['water', 'sewer', 'storm', 'electric', 'gas'].map((k) => <td key={k}>{pct(t.nearby[k] ?? 0, t.homes)}</td>)}<td>{pct(Math.max(t.nearby.fiber ?? 0, t.nearby.telecom ?? 0), t.homes)}</td></tr>)}</tbody></table></div>}
    </Card>
  );
}

interface GapReport { cycle: string; counties: number; searched: number; servicesFound: number; queued: number; lastAt: string | null; inspections: Record<string, number>; layers: Record<string, number>; recent: { county: string; found: number; queued: number; at: string }[] }
/** This month's background search of land without records: it runs in the database scheduler, not in a browser. */
function GapSweep() {
  const { res, err } = useOps<GapReport>({ action: 'ops_gaps' });
  if (err) return <p className="notice notice--warn">Background search: {err}</p>;
  if (!res) return null;
  const k = (o: Record<string, number>, ...keys: string[]) => keys.reduce((s, x) => s + (o[x] ?? 0), 0);
  return (
    <Card title={`Background search of land without records, ${res.cycle}`}>
      <p className="sub">Every month the worker names each county that has squares with no record, or no water, sewer or storm record, worst first, and asks ArcGIS Online for its utility services. New services are inspected; what passes waits for review here like any other find. Progress is saved after every county, so the search carries on after any interruption.</p>
      <section className="kpis" aria-label="Background search">
        <div className="kpi"><span className="kpi__label">Counties searched</span><span className="kpi__value">{n(res.searched)} of {n(res.counties)}</span><span className="kpi__note">{res.lastAt ? `last ${res.lastAt.slice(0, 16).replace('T', ' ')} UTC` : 'starts at the next worker run'}</span></div>
        <div className="kpi"><span className="kpi__label">New services found</span><span className="kpi__value">{n(res.servicesFound)}</span><span className="kpi__note">{n(res.queued)} sent to inspection</span></div>
        <div className="kpi"><span className="kpi__label">Inspections</span><span className="kpi__value">{n(k(res.inspections, 'done'))} done</span><span className="kpi__note">{n(k(res.inspections, 'queued', 'running'))} waiting · {n(k(res.inspections, 'failed'))} failed</span></div>
        <div className="kpi"><span className="kpi__label">Utility layers it added</span><span className="kpi__value">{n(k(res.layers, 'pending', 'approved'))}</span><span className="kpi__note">{n(k(res.layers, 'approved'))} approved · {n(k(res.layers, 'pending'))} to review · {n(k(res.layers, 'rejected'))} rejected</span></div>
      </section>
    </Card>
  );
}

export function Connections() {
  const { res, err } = useOps<ConnReport>({ action: 'ops_connections' }); const [q, setQ] = useState('');
  if (err) return <p className="notice notice--warn">{err}</p>;
  if (!res) return <p className="empty" role="status">Loading…</p>;
  const list = res.providers.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack">
      <GapSweep />
      <section className="kpis" aria-label="Connection totals">
        <div className="kpi"><span className="kpi__label">Connected layers</span><span className="kpi__value">{n(res.layers)}</span><span className="kpi__note">{n(res.providers.length)} publishers</span></div>
        <div className="kpi"><span className="kpi__label">Not answering</span><span className="kpi__value">{n(res.failed.length)}</span><span className="kpi__note">asked on {res.checkedOn}</span></div>
        <div className="kpi"><span className="kpi__label">Edited in the past year</span><span className="kpi__value">{n(res.updates.recent)}</span><span className="kpi__note">{n(res.updates.older)} older · {n(res.updates.unknown)} give no date</span></div>
      </section>
      <Card flush title="Layers that did not answer">{res.failed.length ? <div className="table-wrap"><table className="table"><thead><tr><th>Layer</th><th>Publisher</th><th>Address</th></tr></thead><tbody>{res.failed.slice(0, 200).map((f) => <tr key={f.id}><td>{f.title}</td><td>{f.provider}</td><td style={{ wordBreak: 'break-all' }}>{f.url}</td></tr>)}</tbody></table></div> : <p className="empty">Every layer answered.</p>}</Card>
      <Card flush title="Not connected, and why"><div className="table-wrap"><table className="table"><thead><tr><th>Dataset</th><th>Status</th><th>Reason</th></tr></thead><tbody>{res.notConnected.map((u) => <tr key={u.name}><td>{u.name}</td><td><Badge tone="neutral">{WHY[u.status] ?? u.status}</Badge></td><td>{u.reason}</td></tr>)}</tbody></table></div></Card>
      <div className="toolbar"><input className="input toolbar__search" placeholder="Filter publishers" aria-label="Filter publishers" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <Card flush title={`${n(list.length)} publishers, most layers first`}><div className="table-wrap"><table className="table"><thead><tr><th>Publisher</th><th>Layers</th><th>Records listed</th><th>Kinds</th><th>Newest edit</th></tr></thead>
        <tbody>{list.slice(0, 100).map((p) => <tr key={p.name}><td>{p.name}</td><td>{n(p.layers)}</td><td>{p.records ? n(p.records) : 'Not stated'}</td><td>{p.kinds.join(', ')}</td><td>{p.edit ?? 'Not stated'}</td></tr>)}</tbody></table></div>
        {list.length > 100 && <p className="sub" style={{ padding: '0.75rem' }}>The first 100 are shown. Filter by name to find others.</p>}</Card>
    </div>
  );
}
