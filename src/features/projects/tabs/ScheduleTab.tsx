import type { CSSProperties } from 'react';
import { addDays, daysBetween, formatDate, formatDue, todayIso } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import type { TabProps } from '../shared';

const TONE = { complete: 'success', in_progress: 'brand', not_started: 'neutral' } as const;

export function ScheduleTab({ project, plan }: TabProps) {
  const dates = [project.startDate, project.dueDate, ...plan.phases.flatMap((p) => [p.startDate, p.endDate]), ...plan.milestones.map((m) => m.date)];
  const min = dates.reduce((a, b) => (a < b ? a : b));
  const max = dates.reduce((a, b) => (a > b ? a : b));
  const span = Math.max(1, daysBetween(min, max));
  const pct = (d: string) => Math.min(100, Math.max(0, (daysBetween(min, d) / span) * 100));
  const today = todayIso();
  const showToday = today >= min && today <= max;

  const key = [
    ...plan.phases.map((p) => ({ id: p.id, date: p.endDate, label: `${p.name} ends`, kind: 'Phase' })),
    ...plan.milestones.filter((m) => !m.done).map((m) => ({ id: m.id, date: m.date, label: m.title, kind: 'Milestone' })),
    ...plan.requirements.filter((r) => r.status !== 'complete' && r.dueDate).map((r) => ({ id: r.id, date: r.dueDate!, label: r.title, kind: r.category })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="stack">
      <Card title="Timeline" subtitle={`${formatDate(min)} to ${formatDate(max)}. Edit phase and milestone dates in Planning.`}>
        <div className="gantt-scroll">
          <div className="gantt" role="img" aria-label="Project timeline">
            {showToday && <div className="gantt__today" style={{ '--p': pct(today) / 100 } as CSSProperties}><span>Today</span></div>}
            {plan.phases.map((p) => (
              <div key={p.id} className="gantt__row">
                <span className="gantt__label">{p.name}</span>
                <div className="gantt__track"><div className={`gantt__bar gantt__bar--${p.status}`} style={{ left: `${pct(p.startDate)}%`, width: `${Math.max(1.5, pct(p.endDate) - pct(p.startDate))}%` }} /></div>
              </div>
            ))}
            {plan.milestones.length > 0 && (
              <div className="gantt__row"><span className="gantt__label">Milestones</span>
                <div className="gantt__track">{plan.milestones.map((m) => <span key={m.id} className={`gantt__ms${m.done ? ' is-done' : ''}`} style={{ left: `${pct(m.date)}%` }} title={`${m.title}, ${formatDate(m.date)}`} />)}</div>
              </div>
            )}
          </div>
        </div>
        <div className="legend"><span><i className="legend__sw legend__sw--billed" /> In progress</span><span><i className="legend__sw gantt-sw--done" /> Complete</span><span><i className="legend__sw gantt-sw--todo" /> Not started</span><span>◆ Milestone</span></div>
      </Card>
      <Card flush title="Key dates" subtitle="Phase ends, open milestones and open requirement deadlines">
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Date</th><th>Item</th><th>Type</th><th>When</th></tr></thead>
          <tbody>{key.map((k) => <tr key={`${k.kind}${k.id}`}><td>{formatDate(k.date)}</td><td><strong>{k.label}</strong></td><td><Badge>{k.kind}</Badge></td><td className={k.date < today ? 'text-danger' : ''}>{formatDue(k.date)}</td></tr>)}</tbody>
        </table></div>
        <p className="note note--pad">Today is {formatDate(today)}. Phase status: {plan.phases.map((p) => `${p.name} (${p.status.replace('_', ' ')})`).join(', ')}.</p>
        <span hidden>{addDays(today, 0)}{TONE.complete}</span>
      </Card>
    </div>
  );
}
