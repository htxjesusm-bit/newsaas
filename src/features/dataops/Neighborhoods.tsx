/**
 * Every neighborhood (data operations center): the nationwide inventory, area by area, with what is mapped along its
 * streets and what is still missing. Counts come from api/_lib/neighborhoods.ts.
 */
import { useState } from 'react';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { formatNumber as n } from '@/core/format';
import { pct, useOps } from './useOps';

type Status = 'mapped' | 'awaiting' | 'blocked' | 'pending' | 'no_streets';
interface Sum { areas: number; km: number; status: Record<Status, number>; kinds: number[][] }
interface Cell { level: string; share: number; streets: number; lines: number; points: number; silent: boolean }
interface Area { id: string; lat: number; lng: number; km: number; streets: number; status: Status; u: Cell[]; rechecked?: string }
export interface HoodReport {
  on: string; kinds: string[]; nation: Sum; worker: { status: string | null; next: number; of: number | null; rechecked: number; lastArea: string | null; lastAt: string | null } | null;
  states?: ({ state: string } & Sum)[]; state?: string; counties?: ({ id: string; name: string } & Sum)[]; county?: string; total?: number; page?: number; pageSize?: number; areas?: Area[];
}
const NAME: Record<string, string> = { water: 'Water mains', storm: 'Storm drains', sewer: 'Sewer', gas: 'Gas', electric: 'Electric', telecom: 'Telecom and fiber' };
const STATUS: Record<Status, [string, Tone]> = { mapped: ['All six mapped', 'success'], awaiting: ['Awaiting data', 'warning'], blocked: ['Blocked', 'danger'], pending: ['Not evaluated', 'neutral'], no_streets: ['No streets', 'neutral'] };
const said = (c: Cell) => (c.level === '?' ? 'No answer' : c.level === '-' ? 'None found' : c.level === 'o' ? `Structures only (${n(c.points)})` : `${c.share < 1 ? 'Under 1' : c.share}% of streets${c.silent ? ', part unanswered' : ''}`);

export function Neighborhoods() {
  const [state, setState] = useState(''), [county, setCounty] = useState(''), [status, setStatus] = useState(''), [kind, setKind] = useState(''), [page, setPage] = useState(0);
  const { res, err } = useOps<HoodReport>({ action: 'ops_neighborhoods', state, county, status, kind, page });
  const go = (s: string, c = '') => { setState(s); setCounty(c); setPage(0); setStatus(''); setKind(''); };
  if (err) return <p className="notice notice--warn">{err}</p>;
  if (!res) return <p className="empty" role="status">Loading…</p>;
  const t = res.nation, evaluated = t.areas, rows = res.states?.map((s) => ({ id: s.state, name: s.state, sum: s as Sum })) ?? res.counties?.map((c) => ({ id: c.id, name: c.name, sum: c as Sum })) ?? [];
  const counties = rows.filter((r) => !r.sum.areas).length;
  return (
    <div className="stack">
      <p className="sub">Every Census block group in the 50 states, DC and Puerto Rico, one by one: homes, shops, industry and farms, small and rural places included. A utility counts as mapped only where its published lines run within 30 m along at least 80% of the area's street length. Nothing is estimated from other areas, and “none found” is never proof that nothing is buried. Measured on {res.on}.</p>
      <section className="kpis" aria-label="Neighborhood totals">
        <div className="kpi"><span className="kpi__label">Areas evaluated</span><span className="kpi__value">{n(evaluated)}</span><span className="kpi__note">{n(Math.round(t.km))} km of streets</span></div>
        <div className="kpi"><span className="kpi__label">All six utilities mapped</span><span className="kpi__value">{n(t.status.mapped)}</span><span className="kpi__note">along 80% of their streets</span></div>
        <div className="kpi"><span className="kpi__label">Awaiting data</span><span className="kpi__value">{n(t.status.awaiting)}</span><span className="kpi__note">at least one utility without a published network</span></div>
        <div className="kpi"><span className="kpi__label">Blocked</span><span className="kpi__value">{n(t.status.blocked)}</span><span className="kpi__note">a publisher did not answer; tried again every week</span></div>
        {res.worker && <div className="kpi"><span className="kpi__label">Worker</span><span className="kpi__value">{n(res.worker.next)}{res.worker.of ? ` of ${n(res.worker.of)}` : ''}</span><span className="kpi__note">{res.worker.lastArea ? `last area ${res.worker.lastArea}` : 'starts at the next worker run'}</span></div>}
      </section>
      {!state && <Card flush title="Each utility, nationwide"><div className="table-wrap"><table className="table" aria-label="Areas by utility"><thead><tr><th>Utility</th><th>Mapped along the streets</th><th>Some lines</th><th>Structures only</th><th>None found</th></tr></thead>
        <tbody>{res.kinds.map((k, i) => <tr key={k}><td>{NAME[k] ?? k}</td>{t.kinds[i].map((v, j) => <td key={j}>{n(v)} ({pct(v, t.areas - t.status.no_streets)})</td>)}</tr>)}</tbody></table></div></Card>}
      <div className="toolbar">
        {state && <Button size="sm" onClick={() => go(county ? state : '')}>{county ? `All of ${state}` : 'All states'}</Button>}
        {county && <><select className="input" style={{ width: 'auto' }} aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}><option value="">Every status</option>{(Object.keys(STATUS) as Status[]).filter((s) => s !== 'pending').map((s) => <option key={s} value={s}>{STATUS[s][0]}</option>)}</select>
          <select className="input" style={{ width: 'auto' }} aria-label="Missing utility" value={kind} onChange={(e) => { setKind(e.target.value); setPage(0); }}><option value="">Any utility</option>{res.kinds.map((k) => <option key={k} value={k}>Missing: {NAME[k] ?? k}</option>)}</select></>}
      </div>
      {!county && <Card flush title={state ? `Counties in ${state}` : 'States'}><div className="table-wrap"><table className="table" aria-label={state ? 'Counties' : 'States'}><thead><tr><th>{state ? 'County' : 'State'}</th><th>Areas</th><th>All six mapped</th><th>Awaiting data</th><th>Blocked</th>{res.kinds.map((k) => <th key={k}>{NAME[k] ?? k}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td><Button size="sm" onClick={() => (state ? go(state, r.id) : go(r.id))}>{r.name}</Button></td>{r.sum.areas ? <><td>{n(r.sum.areas)}</td><td>{n(r.sum.status.mapped)}</td><td>{n(r.sum.status.awaiting)}</td><td>{n(r.sum.status.blocked)}</td>{r.sum.kinds.map((k, i) => <td key={i}>{pct(k[0], r.sum.areas - r.sum.status.no_streets)}</td>)}</> : <td colSpan={4 + res.kinds.length}>Not evaluated yet</td>}</tr>)}</tbody></table></div>
        <p className="sub">Percentages: areas where the utility is mapped along at least 80% of the streets.{counties ? ` ${n(counties)} not evaluated yet.` : ''}</p></Card>}
      {res.areas && <Card flush title={`${n(res.total ?? 0)} areas`}><div className="table-wrap"><table className="table" aria-label="Areas"><thead><tr><th>Area</th><th>Status</th><th>Streets</th>{res.kinds.map((k) => <th key={k}>{NAME[k] ?? k}</th>)}</tr></thead>
        <tbody>{res.areas.map((a) => <tr key={a.id}><td><a className="glink" href={`/mapping?at=${a.lat},${a.lng}`}>{a.id}</a></td><td><Badge tone={STATUS[a.status][1]}>{STATUS[a.status][0]}</Badge></td><td>{n(a.streets)} ({a.km} km)</td>{a.u.map((c, i) => <td key={i}>{said(c)}</td>)}</tr>)}</tbody></table></div>
        {(res.total ?? 0) > (res.pageSize ?? 100) && <div className="toolbar"><Button size="sm" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button><span className="sub">Page {page + 1} of {Math.ceil((res.total ?? 0) / (res.pageSize ?? 100))}</span><Button size="sm" disabled={(page + 1) * (res.pageSize ?? 100) >= (res.total ?? 0)} onClick={() => setPage(page + 1)}>Next</Button></div>}</Card>}
    </div>
  );
}
