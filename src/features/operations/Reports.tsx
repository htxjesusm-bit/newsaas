import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { REPORT_STATUS } from '@/core/ops/logic';
import { formatDate } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { ButtonLink } from '@/components/ui/Button';
import { crewName, ProjectLink, ReportBadge } from './shared';

export function Reports() {
  const { data: d, can } = useSession();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const status = sp.get('status') ?? 'all'; const project = sp.get('project') ?? 'all';
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v === 'all') n.delete(k); else n.set(k, v); setSp(n, { replace: true }); };
  const rows = useMemo(() => d.ops.reports.filter((r) => {
    const t = q.trim().toLowerCase();
    return (status === 'all' || r.status === status) && (project === 'all' || r.projectId === project)
      && (!t || [r.date, r.author, r.completed, r.locations, r.notes, r.obstacles].join(' ').toLowerCase().includes(t));
  }).sort((a, b) => b.date.localeCompare(a.date)), [d.ops.reports, q, status, project]);
  return (
    <Card title="Daily construction reports" subtitle={`${rows.length} of ${d.ops.reports.length}`} action={can('field.submit') && <ButtonLink size="sm" variant="primary" to="/operations/reports/new" icon={<Plus size={14} />}>New daily report</ButtonLink>}>
      <div className="toolbar">
        <input className="input toolbar__search" aria-label="Search reports" placeholder="Search text, author, location" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select select--sm" aria-label="Status" value={status} onChange={(e) => set('status', e.target.value)}><option value="all">All statuses</option>{Object.entries(REPORT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        <select className="select select--sm" aria-label="Project" value={project} onChange={(e) => set('project', e.target.value)}><option value="all">All projects</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </div>
      {rows.length === 0 ? <p className="empty">No reports match.</p> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Date</th><th>Project</th><th>Crew</th><th>Author</th><th>Production</th><th>Status</th></tr></thead><tbody>
          {rows.map((r) => (
            <tr key={r.id}><td><Link className="link" to={`/operations/reports/${r.id}`}><strong>{formatDate(r.date)}</strong></Link></td><td><ProjectLink d={d} id={r.projectId} /></td><td>{crewName(d, r.crewId)}</td><td>{r.author}</td>
              <td className="sub">{[r.production.boreFt && `${r.production.boreFt} ft bore`, r.production.trenchFt && `${r.production.trenchFt} ft trench`, r.production.cableFt && `${r.production.cableFt} ft cable`, r.production.laborHours && `${r.production.laborHours} hrs`].filter(Boolean).join(' · ') || '—'}</td>
              <td><ReportBadge s={r.status} /></td></tr>
          ))}
        </tbody></table></div>
      )}
    </Card>
  );
}
