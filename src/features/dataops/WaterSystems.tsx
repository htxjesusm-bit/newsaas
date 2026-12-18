/**
 * Water systems (data operations center): EPA's community water systems as the unit of acquisition. For each system,
 * the water main records Ractify's catalog holds inside its service area, and the utility-by-utility background search
 * for the systems whose mains are missing. A service area tells who serves a place; it is never shown as a pipe.
 */
import { useEffect, useState } from 'react';
import { api } from '@/features/billing/client';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { formatNumber as n } from '@/core/format';
import { systemName } from '@/core/gis/areaStatus';

type Status = 'mapped' | 'partial' | 'missing';
interface StateRow { st: string; systems: number; pop: number; mapped: number; partial: number; missing: number; mappedPop: number; missingPop: number }
interface Report {
  asOf: string; states: StateRow[]; totals: StateRow[];
  largestMissing: { id: string; name: string; st: string; pop: number; mains: number; status: Status; modeled: boolean }[];
  search: { cycle: string; systems: number; searched: number; servicesFound: number; queued: number; lastAt: string | null; inspections: Record<string, number>; layers: Record<string, number>; recent: { name: string; st: string; pop: number; found: number; queued: number; at: string }[] };
}
export const STATUS: Record<Status, { label: string; tone: Tone; meaning: string }> = {
  mapped: { label: 'Mains mapped', tone: 'success', meaning: 'Water main records inside the service area at the network standard (1 per 250 people served, at least 10).' },
  partial: { label: 'Some mains', tone: 'warning', meaning: 'Some water main records inside the service area, fewer than the network standard.' },
  missing: { label: 'Pipes not found', tone: 'danger', meaning: 'EPA confirms the utility serves this area, but none of its water main records were found.' },
};
/** Tribal systems are filed by EPA region ("R6"), not by state. */
const area = (st: string) => (/^R\d+$/.test(st) ? `Tribal, EPA region ${st.slice(1)}` : st);
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '0%');

export function WaterSystems() {
  const [res, setRes] = useState<Report | null>(null), [err, setErr] = useState('');
  useEffect(() => { let on = true; api<Report>('/api/gis/public', { method: 'POST', body: { action: 'ops_systems' } }).then((r) => on && setRes(r)).catch((e) => on && setErr((e as Error).message)); return () => { on = false; }; }, []);
  if (err) return <p className="notice notice--warn">{err}</p>;
  if (!res) return <p className="empty" role="status">Loading…</p>;
  const all = res.states.reduce((t, s) => ({ systems: t.systems + s.systems, pop: t.pop + s.pop, mapped: t.mapped + s.mapped, partial: t.partial + s.partial, missing: t.missing + s.missing, mappedPop: t.mappedPop + s.mappedPop, missingPop: t.missingPop + s.missingPop }), { systems: 0, pop: 0, mapped: 0, partial: 0, missing: 0, mappedPop: 0, missingPop: 0 });
  const k = (o: Record<string, number>, ...keys: string[]) => keys.reduce((s, x) => s + (o[x] ?? 0), 0);
  const s = res.search;
  return (
    <div className="stack" data-testid="water-systems">
      <p className="sub">Every community water system in EPA&apos;s service area dataset (measured {res.asOf}). For each one Ractify counts the water main records its catalog layers hold inside the service area. A service area says which utility serves a place. It is never drawn as a pipe, and no main is ever inferred from it.</p>
      <section className="kpis" aria-label="Water systems">
        <div className="kpi"><span className="kpi__label">Water systems</span><span className="kpi__value">{n(all.systems)}</span><span className="kpi__note">{n(all.pop)} people served</span></div>
        <div className="kpi"><span className="kpi__label">{STATUS.mapped.label}</span><span className="kpi__value">{n(all.mapped)}</span><span className="kpi__note">{pct(all.mappedPop, all.pop)} of people served</span></div>
        <div className="kpi"><span className="kpi__label">{STATUS.partial.label}</span><span className="kpi__value">{n(all.partial)}</span><span className="kpi__note">{pct(all.pop - all.mappedPop - all.missingPop, all.pop)} of people served</span></div>
        <div className="kpi"><span className="kpi__label">{STATUS.missing.label}</span><span className="kpi__value">{n(all.missing)}</span><span className="kpi__note">{pct(all.missingPop, all.pop)} of people served</span></div>
      </section>
      <Card title={`Utility-by-utility search, ${s.cycle}`}>
        <p className="sub">Every quarter the worker takes each water system serving 1,000 or more people whose mains are missing or below the standard, most people first. It searches ArcGIS Online under the utility&apos;s own name and state, and keeps services centred in its service area. New services are inspected; what passes waits for review under Sources like any other find. Progress is saved after each system.</p>
        <section className="kpis" aria-label="Utility search">
          <div className="kpi"><span className="kpi__label">Systems searched</span><span className="kpi__value">{n(s.searched)} of {n(s.systems)}</span><span className="kpi__note">{s.lastAt ? `last ${s.lastAt.slice(0, 16).replace('T', ' ')} UTC` : 'starts at the next worker run'}</span></div>
          <div className="kpi"><span className="kpi__label">New services found</span><span className="kpi__value">{n(s.servicesFound)}</span><span className="kpi__note">{n(s.queued)} sent to inspection</span></div>
          <div className="kpi"><span className="kpi__label">Inspections</span><span className="kpi__value">{n(k(s.inspections, 'done'))} done</span><span className="kpi__note">{n(k(s.inspections, 'queued', 'running'))} waiting · {n(k(s.inspections, 'failed'))} failed</span></div>
          <div className="kpi"><span className="kpi__label">Layers it added</span><span className="kpi__value">{n(k(s.layers, 'pending', 'approved'))}</span><span className="kpi__note">{n(k(s.layers, 'approved'))} approved · {n(k(s.layers, 'pending'))} to review</span></div>
        </section>
        {s.recent.length > 0 && <div className="table-wrap"><table className="table"><thead><tr><th>Utility</th><th>State</th><th>People served</th><th>Services found</th><th>Sent to inspection</th></tr></thead>
          <tbody>{s.recent.map((r) => <tr key={r.name + r.at}><td>{systemName(r.name)}</td><td>{area(r.st)}</td><td>{n(r.pop)}</td><td>{n(r.found)}</td><td>{n(r.queued)}</td></tr>)}</tbody></table></div>}
      </Card>
      <Card flush title="Largest systems whose mains are not mapped">
        <div className="table-wrap"><table className="table"><thead><tr><th>Utility</th><th>EPA id</th><th>State</th><th>People served</th><th>Main records found</th><th>Status</th><th>Service area</th></tr></thead>
          <tbody>{res.largestMissing.map((r) => <tr key={r.id}><td>{systemName(r.name)}</td><td>{r.id}</td><td>{area(r.st)}</td><td>{n(r.pop)}</td><td>{n(r.mains)}</td><td><Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge></td><td>{r.modeled ? 'Estimated by EPA' : 'Supplied by state or utility'}</td></tr>)}</tbody></table></div>
      </Card>
      <Card flush title="By state">
        <div className="table-wrap"><table className="table"><thead><tr><th>State</th><th>Systems</th><th>People served</th><th>{STATUS.mapped.label}</th><th>{STATUS.partial.label}</th><th>{STATUS.missing.label}</th><th>People where mains are mapped</th><th>People where pipes are not found</th></tr></thead>
          <tbody>{[...res.states].sort((a, b) => Number(/^R\d/.test(a.st)) - Number(/^R\d/.test(b.st)) || a.st.localeCompare(b.st, 'en', { numeric: true })).map((r) => <tr key={r.st}><td>{area(r.st)}</td><td>{n(r.systems)}</td><td>{n(r.pop)}</td><td>{n(r.mapped)}</td><td>{n(r.partial)}</td><td>{n(r.missing)}</td><td>{pct(r.mappedPop, r.pop)}</td><td>{pct(r.missingPop, r.pop)}</td></tr>)}</tbody></table></div>
        <p className="sub" style={{ padding: '0.75rem' }}>Counts are records found, never a share of what is buried: no utility publishes what it has not mapped. Systems serving under 1,000 people are counted here but not listed or searched one by one.</p>
      </Card>
    </div>
  );
}
