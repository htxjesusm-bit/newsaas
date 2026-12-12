import { Link } from 'react-router-dom';
import { useSession } from '@/core/company/SessionProvider';
import { approvedReports, scheduleElapsedPct, sumProduction } from '@/core/ops/logic';
import { formatDue, formatNumber } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { Badge, ProgressBar } from '@/components/ui/Badge';
import { mapTo } from './shared';

export function Progress() {
  const { data: d } = useSession();
  const projects = d.projects.filter((p) => p.stage === 'in_progress' || p.stage === 'on_hold' || d.ops.workOrders.some((w) => w.projectId === p.id));
  return (
    <div className="stack">
      <p className="notice" role="note"><strong>How to read this.</strong> “Planned” is the share of the schedule window that has passed. “Actual” is the project progress recorded in Projects. Production totals come from <strong>approved</strong> daily reports and are shown beside the project’s quantity targets. Nothing here is calculated from live equipment or GPS data.</p>
      {projects.length === 0 && <p className="empty">No projects with field work yet.</p>}
      {projects.map((p) => {
        const plan = p.stage === 'in_progress' || p.stage === 'on_hold' ? scheduleElapsedPct(p) : 0;
        const gap = p.progress - plan;
        const prod = sumProduction(approvedReports(d, p.id));
        const wos = d.ops.workOrders.filter((w) => w.projectId === p.id);
        const q = d.plans[p.id]?.quantities ?? [];
        return (
          <Card key={p.id} title={<Link className="link" to={`/projects/${p.id}`}>{p.name}</Link>} subtitle={`${p.location} · due ${formatDue(p.dueDate)} · ${wos.filter((w) => w.status === 'completed').length} of ${wos.length} work orders completed`}
            action={<Link className="link" to={mapTo(p.id)}>Open project map</Link>}>
            <div className="op-compare">
              <div><span className="sub">Planned (schedule elapsed)</span><ProgressBar value={plan} tone="neutral" label={`${p.name} planned`} /><strong>{plan}%</strong></div>
              <div><span className="sub">Actual (recorded progress)</span><ProgressBar value={p.progress} tone={gap < -10 ? 'danger' : gap < 0 ? 'warning' : 'success'} label={`${p.name} actual`} /><strong>{p.progress}%</strong></div>
              <div><Badge tone={gap < -10 ? 'danger' : gap < 0 ? 'warning' : 'success'} dot>{gap >= 0 ? 'On or ahead of schedule' : `${-gap} points behind schedule`}</Badge></div>
            </div>
            {q.length > 0 && <div className="table-wrap"><table className="table"><thead><tr><th>Quantity target</th><th>Target</th><th>Recorded actual</th><th>%</th></tr></thead><tbody>
              {q.map((t) => <tr key={t.id}><td>{t.item}</td><td>{formatNumber(t.target)} {t.unit}</td><td>{formatNumber(t.actual)} {t.unit}</td><td>{t.target ? Math.round((t.actual / t.target) * 100) : 0}%</td></tr>)}
            </tbody></table></div>}
            <p className="sub">Approved field production to date: {formatNumber(prod.boreFt)} ft bore · {formatNumber(prod.trenchFt)} ft trench · {formatNumber(prod.conduitFt)} ft conduit · {formatNumber(prod.cableFt)} ft cable · {formatNumber(prod.laborHours)} labor hrs</p>
          </Card>
        );
      })}
    </div>
  );
}
