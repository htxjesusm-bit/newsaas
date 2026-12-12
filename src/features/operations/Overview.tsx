import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ClipboardCheck, FileWarning, HardHat } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { formatDue, formatNumber, timeAgo, todayIso } from '@/core/format';
import { missingUpdates, openIssues, reportsAwaitingReview, sumProduction, woOverdue, woPct } from '@/core/ops/logic';
import { ProgressBar } from '@/components/ui/Badge';
import { crewName, ProjectLink, WoBadge } from './shared';

export function Overview() {
  const { data: d, can } = useSession();
  const o = d.ops;
  const active = o.workOrders.filter((w) => w.status === 'in_progress' || w.status === 'scheduled');
  const blocked = o.workOrders.filter((w) => w.status === 'blocked');
  const overdue = o.workOrders.filter(woOverdue);
  const review = reportsAwaitingReview(d);
  const issues = openIssues(d);
  const missing = missingUpdates(d);
  const today = todayIso();
  const recent = o.reports.filter((r) => r.status !== 'draft' && r.status !== 'returned');
  const lastDate = recent.map((r) => r.date).sort().pop();
  const lastProd = sumProduction(recent.filter((r) => r.date === lastDate));
  const notes = o.logs.filter((l) => l.forPm);

  const next: { to: string; icon: ReactNode; text: string }[] = [];
  if (review.length && can('approvals.decide')) next.push({ to: '/operations/reports?status=submitted', icon: <ClipboardCheck size={16} />, text: `Review ${review.length} submitted daily report${review.length > 1 ? 's' : ''}` });
  if (issues.some((i) => i.severity === 'high')) next.push({ to: '/operations/issues', icon: <AlertTriangle size={16} />, text: `${issues.filter((i) => i.severity === 'high').length} high-severity field issue(s) are open` });
  if (blocked.length) next.push({ to: '/operations/work-orders?status=blocked', icon: <HardHat size={16} />, text: `${blocked.length} work order(s) are blocked` });
  if (missing.length) next.push({ to: '/operations/reports/new', icon: <FileWarning size={16} />, text: `${missing.length} active crew(s) have no report for today` });

  return (
    <div className="stack">
      <div className="fb-stats">
        <div><strong>{active.length}</strong><span>Active work orders</span></div>
        <div><strong>{blocked.length}</strong><span>Blocked</span></div>
        <div><strong>{overdue.length}</strong><span>Overdue</span></div>
        <div><strong>{review.length}</strong><span>Reports awaiting review</span></div>
        <div><strong>{issues.length}</strong><span>Open field issues</span></div>
      </div>

      <Card title="What needs attention" subtitle="Most important first">
        {next.length === 0 ? <p className="empty">Nothing urgent. All reviews are done and no work is blocked.</p> : (
          <ul className="list">{next.map((n) => <li key={n.text} className="list__item"><span>{n.icon}</span><Link className="link" to={n.to}>{n.text}</Link></li>)}</ul>
        )}
      </Card>

      <div className="grid--main">
        <Card title="Crew assignments" subtitle="Where each crew is working today">
          <div className="table-wrap"><table className="table"><thead><tr><th>Crew</th><th>Foreman</th><th>Work order</th><th>Status</th><th>Progress</th></tr></thead><tbody>
            {d.crews.map((c) => {
              const w = o.workOrders.find((x) => x.crewId === c.id && x.status !== 'completed');
              return (
                <tr key={c.id}><td><strong>{c.crew}</strong></td><td>{c.lead}</td>
                  <td>{w ? <Link className="link" to={`/operations/work-orders/${w.id}`}>{w.code} {w.title}</Link> : <span className="sub">No open work order</span>}</td>
                  <td>{w ? <WoBadge s={w.status} /> : '—'}</td><td style={{ minWidth: 120 }}>{w ? <ProgressBar value={woPct(w)} label={`${w.code} progress`} /> : '—'}</td></tr>
              );
            })}
          </tbody></table></div>
        </Card>
        <Card title="Latest production" subtitle={lastDate ? `Reports dated ${lastDate} (submitted or approved)` : 'No reports yet'}>
          <dl className="facts">
            <div><dt>Bore footage</dt><dd>{formatNumber(lastProd.boreFt)} ft</dd></div>
            <div><dt>Trench footage</dt><dd>{formatNumber(lastProd.trenchFt)} ft</dd></div>
            <div><dt>Conduit installed</dt><dd>{formatNumber(lastProd.conduitFt)} ft</dd></div>
            <div><dt>Cable pulled</dt><dd>{formatNumber(lastProd.cableFt)} ft</dd></div>
            <div><dt>Labor hours</dt><dd>{formatNumber(lastProd.laborHours)} hrs</dd></div>
          </dl>
          <Link className="link" to="/operations/production">See production by project</Link>
        </Card>
      </div>

      <div className="grid--main">
        <Card title="Delays and blocked work">
          {blocked.length + overdue.length === 0 ? <p className="empty">No delays recorded.</p> : (
            <ul className="list">
              {[...new Set([...blocked, ...overdue])].map((w) => (
                <li key={w.id} className="list__item list__item--stack"><div><Link className="link" to={`/operations/work-orders/${w.id}`}><strong>{w.code}</strong> {w.title}</Link> <WoBadge s={w.status} /></div>
                  <span className="sub"><ProjectLink d={d} id={w.projectId} /> · due {formatDue(w.dueDate)} · {crewName(d, w.crewId)}</span></li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Outstanding field updates" subtitle={`Today is ${today}`}>
          {missing.length === 0 ? <p className="empty">Every active crew has a report for today.</p> : (
            <ul className="list">{missing.map((c) => <li key={c.id} className="list__item"><span><strong>{c.crew}</strong> <span className="sub">{c.lead}</span></span><Link className="link" to={`/operations/reports/new?crew=${c.id}`}>Start report</Link></li>)}</ul>
          )}
          {notes.length > 0 && <>
            <h3 className="sub-heading">Foreman notes for project managers</h3>
            <ul className="list">{notes.map((n) => <li key={n.id} className="list__item list__item--stack"><span>{n.text}</span><span className="sub">{n.by} · {timeAgo(n.at)} <Badge tone="info">For PM</Badge></span></li>)}</ul>
          </>}
        </Card>
      </div>
    </div>
  );
}
