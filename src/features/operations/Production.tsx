import { useMemo, useState } from 'react';
import { useSession } from '@/core/company/SessionProvider';
import { sumProduction } from '@/core/ops/logic';
import { PRODUCTION_FIELDS, type DailyReport } from '@/core/ops/types';
import { addDays, formatDate, formatNumber, todayIso } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { projectName } from './shared';

export function Production() {
  const { data: d } = useSession();
  const [range, setRange] = useState('14'); const [group, setGroup] = useState<'project' | 'crew'>('project');
  const from = addDays(todayIso(), -Number(range));
  const inRange = d.ops.reports.filter((r) => r.date >= from && r.status !== 'draft');
  const approved = inRange.filter((r) => r.status === 'approved');
  const pending = inRange.filter((r) => r.status === 'submitted');
  const groups = useMemo(() => {
    const m = new Map<string, DailyReport[]>();
    for (const r of inRange) { const k = group === 'project' ? r.projectId : r.crewId ?? 'none'; m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()];
  }, [inRange, group]);
  const label = (k: string) => (group === 'project' ? projectName(d, k) : d.crews.find((c) => c.id === k)?.crew ?? 'No crew');
  const tot = sumProduction(approved);
  const byDay = [...new Set(inRange.map((r) => r.date))].sort();
  const max = Math.max(1, ...byDay.map((dt) => { const p = sumProduction(inRange.filter((r) => r.date === dt)); return p.boreFt + p.trenchFt + p.cableFt; }));
  return (
    <div className="stack">
      <p className="notice" role="note">Totals are shown for <strong>approved</strong> reports. Reports still awaiting review ({pending.length}) are listed separately and are not counted as final. Drafts and returned reports are excluded.</p>
      <div className="toolbar">
        <select className="select select--sm" aria-label="Date range" value={range} onChange={(e) => setRange(e.target.value)}><option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select>
        <select className="select select--sm" aria-label="Group by" value={group} onChange={(e) => setGroup(e.target.value as 'project' | 'crew')}><option value="project">Group by project</option><option value="crew">Group by crew</option></select>
      </div>
      <div className="fb-stats">{PRODUCTION_FIELDS.map((p) => <div key={p.key}><strong>{formatNumber(tot[p.key])}</strong><span>{p.label} ({p.unit}), approved</span></div>)}</div>
      <Card title="Production by day" subtitle="Bore + trench + cable footage, submitted or approved reports">
        {byDay.length === 0 ? <p className="empty">No submitted reports in this range.</p> : (
          <div className="op-bars" role="img" aria-label="Daily production bars">{byDay.map((dt) => { const p = sumProduction(inRange.filter((r) => r.date === dt)); const v = p.boreFt + p.trenchFt + p.cableFt; return <div key={dt} className="op-bars__col"><span className="op-bars__val">{formatNumber(v)}</span><div className="op-bars__bar" style={{ height: `${Math.max(4, (v / max) * 100)}%` }} /><span className="op-bars__lbl">{formatDate(dt).replace(/, \d{4}/, '')}</span></div>; })}</div>
        )}
      </Card>
      <Card title={`Production by ${group}`} subtitle="Approved totals with pending review shown separately">
        {groups.length === 0 ? <p className="empty">Nothing to show.</p> : (
          <div className="table-wrap"><table className="table"><thead><tr><th>{group === 'project' ? 'Project' : 'Crew'}</th><th>Bore ft</th><th>Trench ft</th><th>Conduit ft</th><th>Cable ft</th><th>Structures</th><th>Restoration sq ft</th><th>Labor hrs</th><th>Pending review</th></tr></thead><tbody>
            {groups.map(([k, rs]) => { const a = sumProduction(rs.filter((r) => r.status === 'approved')); const pn = rs.filter((r) => r.status === 'submitted').length; return (
              <tr key={k}><td><strong>{label(k)}</strong></td><td>{formatNumber(a.boreFt)}</td><td>{formatNumber(a.trenchFt)}</td><td>{formatNumber(a.conduitFt)}</td><td>{formatNumber(a.cableFt)}</td><td>{a.structures}</td><td>{formatNumber(a.restorationSf)}</td><td>{formatNumber(a.laborHours)}</td><td>{pn ? `${pn} report(s)` : '—'}</td></tr>
            ); })}
          </tbody></table></div>
        )}
      </Card>
    </div>
  );
}
