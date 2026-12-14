import { isActiveProject } from '@/core/projects/meta';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { monthlyPerformance } from '@/core/dashboard/metrics';
import { Check, X } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { daysFromToday, formatDue, formatNumber, formatUsd, formatUsdCompact, timeAgo } from '@/core/format';
import type { CrewState, ProjectStatus, Severity } from '@/core/data/types';
import { Card, EmptyState } from '@/components/ui/Card';
import { Badge, ProgressBar, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

const STATUS: Record<ProjectStatus, { label: string; tone: Tone }> = {
  on_track: { label: 'On track', tone: 'success' },
  at_risk: { label: 'At risk', tone: 'warning' },
  delayed: { label: 'Delayed', tone: 'danger' },
};
const STATUS_ORDER: Record<ProjectStatus, number> = { delayed: 0, at_risk: 1, on_track: 2 };
const SEV_TONE: Record<Severity, Tone> = { critical: 'danger', warning: 'warning', info: 'info' };
const CREW: Record<CrewState, { label: string; tone: Tone }> = {
  working: { label: 'Working', tone: 'success' },
  traveling: { label: 'Traveling', tone: 'info' },
  standby: { label: 'Standby', tone: 'warning' },
  off: { label: 'Off', tone: 'neutral' },
};

const useProjectName = () => {
  const { data } = useSession();
  return (id?: string) => data.projects.find((p) => p.id === id)?.name;
};

/** The project an item belongs to, as a link to that project (optionally one of its tabs). */
function ProjectLink({ id, tab }: { id?: string; tab?: string }) {
  const name = useProjectName()(id);
  if (!id || !name) return null;
  return <Link className="row-link row-link--sub" to={`/projects/${id}${tab ? `/${tab}` : ''}`}>{name}</Link>;
}
const More = ({ to, children }: { to: string; children: string }) => <Link className="card-more" to={to}>{children} →</Link>;

export function ProjectsCard() {
  const { data } = useSession();
  const rows = data.projects.filter(isActiveProject).sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  return (
    <Card id="projects" flush title="Active projects" subtitle="Sorted by what needs attention first" action={<More to="/projects">All projects</More>}>
      {rows.length === 0 ? <EmptyState>No active projects.</EmptyState> : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Project</th><th>Status</th><th>Progress</th><th>Due</th><th>Next step</th></tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const s = STATUS[p.status];
                const late = daysFromToday(p.dueDate) < 0;
                return (
                  <tr key={p.id}>
                    <td>
                      <Link className="row-link" to={`/projects/${p.id}`}>{p.name}</Link>
                      <span className="sub">{p.workType} · {p.location}</span>
                    </td>
                    <td><Badge tone={s.tone} dot>{s.label}</Badge></td>
                    <td className="progress-cell">
                      <ProgressBar value={p.progress} tone={s.tone === 'success' ? 'brand' : s.tone} label={`${p.name} progress`} />
                      <span>{p.progress}%</span>
                    </td>
                    <td className={late ? 'text-danger' : ''}>{formatDue(p.dueDate)}</td>
                    <td className="muted">{p.nextAction ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function AlertsCard() {
  const { data } = useSession();
  const order: Severity[] = ['critical', 'warning', 'info'];
  const rows = [...data.alerts].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  return (
    <Card id="alerts" title="Alerts" subtitle={`${data.alerts.filter((a) => a.severity !== 'info').length} need attention`}>
      {rows.length === 0 ? <EmptyState>No alerts.</EmptyState> : (
        <ul className="list">
          {rows.map((a) => (
            <li key={a.id} className="list__item">
              <span className={`sev-dot sev-dot--${a.severity}`} aria-hidden />
              <div className="list__grow">
                <strong>{a.title} <Badge tone={SEV_TONE[a.severity]}>{a.severity}</Badge></strong>
                <span className="sub">{a.detail}{a.projectId ? ' · ' : ''}<ProjectLink id={a.projectId} /></span>
              </div>
              <span className="sub list__time">{timeAgo(a.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function ApprovalsCard() {
  const { data, can, decideApproval } = useSession();
  const pending = data.approvals.filter((a) => a.status === 'pending');
  const decided = data.approvals.filter((a) => a.status !== 'pending');
  const projectName = useProjectName();
  const canDecide = can('approvals.decide');
  return (
    <Card id="approvals" title="Pending approvals" subtitle={pending.length ? `${pending.length} waiting on a decision` : 'Nothing waiting'}>
      {pending.length === 0 && decided.length === 0 && <EmptyState>No approvals.</EmptyState>}
      <ul className="list">
        {pending.map((a) => (
          <li key={a.id} className="list__item list__item--stack">
            <div className="list__grow">
              <strong>{a.title}</strong>
              <span className="sub">{a.kind} · {a.requestedBy}{a.amountUsd ? ` · ${formatUsd(a.amountUsd)}` : ''}{projectName(a.projectId) ? ' · ' : ''}<ProjectLink id={a.projectId} /></span>
            </div>
            {canDecide ? (
              <div className="btn-row">
                <Button size="sm" variant="primary" icon={<Check size={14} />} onClick={() => decideApproval(a.id, 'approved')}>Approve</Button>
                <Button size="sm" variant="secondary" icon={<X size={14} />} onClick={() => decideApproval(a.id, 'rejected')}>Reject</Button>
              </div>
            ) : <Badge tone="neutral">Awaiting approver</Badge>}
          </li>
        ))}
        {decided.map((a) => (
          <li key={a.id} className="list__item is-done">
            <div className="list__grow"><strong>{a.title}</strong></div>
            <Badge tone={a.status === 'approved' ? 'success' : 'danger'}>{a.status === 'approved' ? 'Approved' : 'Rejected'}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function TasksCard() {
  const { data, toggleTask } = useSession();
  const projectName = useProjectName();
  const rows = [...data.tasks].sort((a, b) => Number(a.done) - Number(b.done) || a.dueDate.localeCompare(b.dueDate));
  const open = data.tasks.filter((t) => !t.done).length;
  return (
    <Card id="tasks" title="Outstanding tasks" subtitle={`${open} open`}>
      {rows.length === 0 ? <EmptyState>No tasks.</EmptyState> : (
        <ul className="list">
          {rows.map((t) => {
            const overdue = !t.done && daysFromToday(t.dueDate) < 0;
            return (
              <li key={t.id} className={`list__item${t.done ? ' is-done' : ''}`}>
                <input type="checkbox" className="check" checked={t.done} onChange={() => toggleTask(t.id)} aria-label={`Mark “${t.title}” ${t.done ? 'not done' : 'done'}`} />
                <div className="list__grow">
                  <strong>{t.title}</strong>
                  <span className="sub">{t.owner}{projectName(t.projectId) ? ' · ' : ''}<ProjectLink id={t.projectId} tab="tasks" /></span>
                </div>
                <span className={`sub list__time${overdue ? ' text-danger' : ''}`}>{formatDue(t.dueDate)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export function DeadlinesCard() {
  const { data } = useSession();
  const rows = [...data.deadlines].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Card id="deadlines" title="Upcoming deadlines" subtitle="Next 2 weeks" action={<More to="/resources/schedule">Schedule</More>}>
      {rows.length === 0 ? <EmptyState>No upcoming deadlines.</EmptyState> : (
        <ul className="list">
          {rows.map((d) => (
            <li key={d.id} className="list__item">
              <div className="list__grow">
                <strong>{d.title}</strong>
                <span className="sub">{d.kind} · <ProjectLink id={d.projectId} tab="schedule" /></span>
              </div>
              <Badge tone={daysFromToday(d.date) <= 2 ? 'warning' : 'neutral'}>{formatDue(d.date)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function MaterialsCard() {
  const { data } = useSession();
  return (
    <Card id="materials" title="Material shortages" subtitle="Needed before work can continue" action={<More to="/resources/materials">Materials</More>}>
      {data.shortages.length === 0 ? <EmptyState>No shortages.</EmptyState> : (
        <ul className="list">
          {data.shortages.map((m) => {
            const pct = Math.round((m.onHand / m.needed) * 100);
            return (
              <li key={m.id} className="list__item list__item--stack">
                <div className="list__row">
                  <strong>{m.item}</strong>
                  <span className="sub">Needed {formatDue(m.neededBy).toLowerCase()}</span>
                </div>
                <ProgressBar value={pct} tone={pct < 50 ? 'danger' : 'warning'} label={`${m.item} on hand`} />
                <span className="sub">{formatNumber(m.onHand)} of {formatNumber(m.needed)} {m.unit} on hand · <ProjectLink id={m.projectId} /></span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export function CrewsCard() {
  const { data } = useSession();
  const projectName = useProjectName();
  return (
    <Card id="crews" title="Crew activity" subtitle="Current status by crew" flush action={<More to="/resources/crews">Crews</More>}>
      {data.crews.length === 0 ? <EmptyState>No crews.</EmptyState> : (
        <ul className="list list--pad">
          {data.crews.map((c) => (
            <li key={c.id} className="list__item">
              <div className="list__grow">
                <strong>{c.crew}</strong>
                <span className="sub">{c.task}{projectName(c.projectId) ? ' · ' : ''}<ProjectLink id={c.projectId} /></span>
                <span className="sub">Lead: {c.lead} · {c.headcount} people</span>
              </div>
              <Badge tone={CREW[c.state].tone} dot>{CREW[c.state].label}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function PerformanceCard() {
  const { data } = useSession();
  const rows = useMemo(() => monthlyPerformance(data), [data]);
  const billed = rows.reduce((s, r) => s + r.billedUsd, 0);
  const cost = rows.reduce((s, r) => s + r.costUsd, 0);
  const margin = billed ? Math.round(((billed - cost) / billed) * 100) : 0;
  const max = Math.max(1, ...rows.map((r) => r.billedUsd));
  return (
    <Card id="performance" title="Business performance" subtitle="Billed vs. cost, last 6 months (current month partial)"
      action={<More to="/finance">Finance</More>}>
      <div className="perf-summary">
        <div><span className="sub">Billed</span><strong>{formatUsdCompact(billed)}</strong></div>
        <div><span className="sub">Cost</span><strong>{formatUsdCompact(cost)}</strong></div>
        <div><span className="sub">Gross margin</span><strong>{margin}%</strong></div>
      </div>
      <div className="chart" role="img" aria-label={`Monthly billed and cost. ${rows.map((r) => `${r.month}: billed ${formatUsdCompact(r.billedUsd)}, cost ${formatUsdCompact(r.costUsd)}`).join('; ')}`}>
        {rows.map((r) => (
          <div key={r.month} className="chart__col">
            <div className="chart__bars">
              <div className="chart__bar chart__bar--billed" style={{ height: `${(r.billedUsd / max) * 100}%` }} title={`Billed ${formatUsd(r.billedUsd)}`} />
              <div className="chart__bar chart__bar--cost" style={{ height: `${(r.costUsd / max) * 100}%` }} title={`Cost ${formatUsd(r.costUsd)}`} />
            </div>
            <span className="sub">{r.month}</span>
          </div>
        ))}
      </div>
      <div className="legend"><span><i className="legend__sw legend__sw--billed" /> Billed</span><span><i className="legend__sw legend__sw--cost" /> Cost</span></div>
    </Card>
  );
}
