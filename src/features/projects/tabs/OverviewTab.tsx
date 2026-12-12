import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { formatDate, formatDue, formatNumber } from '@/core/format';
import { REQ_STATE, nextRequiredAction, readiness, reqState, blockers } from '@/core/projects/meta';
import { Card } from '@/components/ui/Card';
import { Badge, ProgressBar } from '@/components/ui/Badge';
import { ButtonLink } from '@/components/ui/Button';
import { money, ReqBadge, useStaffName, type TabProps } from '../shared';

export function OverviewTab({ project, plan }: TabProps) {
  const { can } = useSession();
  const staffName = useStaffName();
  const r = readiness(plan.requirements);
  const base = `/projects/${project.id}`;
  const next = plan.milestones.filter((m) => !m.done).sort((a, b) => a.date.localeCompare(b.date))[0];
  const risks = plan.risks.filter((x) => x.status !== 'resolved');
  const facts: [string, string][] = [
    ['Customer', project.client], ['Project type', project.workType], ['Address', project.address],
    ['Manager', staffName(project.managerId)], ['Start', formatDate(project.startDate)], ['End', formatDate(project.dueDate)],
    ['Contract value', can('finance.view') ? money(project.contractValueUsd) : 'Restricted to finance roles'],
  ];

  return (
    <div className="stack">
      <div className="next-action">
        <div><p className="eyebrow">Next required action</p><strong>{nextRequiredAction(project, plan)}</strong></div>
        <ButtonLink to={`${base}/planning`} size="sm" icon={<ArrowRight size={14} />}>Open checklist</ButtonLink>
      </div>
      <div className="grid grid--main">
        <div className="stack">
          <Card title="Construction readiness" subtitle={r.ready ? 'All requirements complete' : `${r.total - r.complete} of ${r.total} requirements still open`}>
            <div className="ready-bar"><ProgressBar value={r.percent} tone={r.ready ? 'success' : 'warning'} label="Readiness" /><strong>{r.percent}%</strong></div>
            <div className="ready-counts">
              {(['complete', 'pending', 'missing', 'overdue'] as const).map((k) => <Badge key={k} tone={REQ_STATE[k].tone}>{r[k]} {REQ_STATE[k].label.toLowerCase()}</Badge>)}
            </div>
            <ul className="list">
              {blockers(plan).slice(0, 4).map((b) => (
                <li key={b.id} className="list__item"><div className="list__grow"><strong>{b.title}</strong><span className="sub">{b.category}{b.dueDate ? ` · ${formatDue(b.dueDate)}` : ''}</span></div><ReqBadge state={reqState(b)} /></li>
              ))}
            </ul>
          </Card>
          <Card title="Project summary">
            <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <p className="scope">{project.scope || 'No scope entered yet.'}</p>
          </Card>
        </div>
        <div className="stack">
          <Card title="Progress" subtitle="Construction completed">
            <div className="ready-bar"><ProgressBar value={project.progress} label="Project progress" /><strong>{project.progress}%</strong></div>
            <ul className="list">
              {plan.quantities.map((q) => (
                <li key={q.id} className="list__item list__item--stack"><div className="list__row"><span>{q.item}</span><span className="sub">{formatNumber(q.actual)} / {formatNumber(q.target)} {q.unit}</span></div><ProgressBar value={q.target ? (q.actual / q.target) * 100 : 0} label={q.item} /></li>
              ))}
              {plan.quantities.length === 0 && <li className="empty">No quantity targets yet. Add them in Planning.</li>}
            </ul>
          </Card>
          <Card title="Next milestone">{next ? <><strong>{next.title}</strong><p className="sub">{formatDue(next.date)} · {formatDate(next.date)}</p></> : <p className="empty">No open milestones.</p>}</Card>
          <Card title="Open risks & issues" action={<Link className="link" to={`${base}/planning?view=risks`}>Manage</Link>}>
            {risks.length === 0 ? <p className="empty">No open risks.</p> : (
              <ul className="list">{risks.slice(0, 3).map((x) => <li key={x.id} className="list__item"><div className="list__grow"><strong>{x.title}</strong><span className="sub">{x.kind}</span></div><Badge tone={x.severity === 'high' ? 'danger' : x.severity === 'medium' ? 'warning' : 'neutral'}>{x.severity}</Badge></li>)}</ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
