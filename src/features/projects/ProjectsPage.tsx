import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LayoutList, Columns3, Plus, Search } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { daysFromToday, formatDue } from '@/core/format';
import { HEALTH, STAGES, WORK_TYPES, readiness } from '@/core/projects/meta';
import type { Project, ProjectStage } from '@/core/data/types';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/Badge';
import { Button, ButtonLink } from '@/components/ui/Button';
import { HealthBadge, StageBadge, useStaffName } from './shared';

type Sort = 'urgency' | 'due' | 'name' | 'progress';

export function ProjectsPage() {
  const { data, can, company } = useSession();
  const staffName = useStaffName();
  const [q, setQ] = useState('');
  const [stage, setStage] = useState<ProjectStage | 'all'>('all');
  const [type, setType] = useState('all');
  const [manager, setManager] = useState('all');
  const [health, setHealth] = useState('all');
  const [sort, setSort] = useState<Sort>('urgency');
  const [view, setView] = useState<'list' | 'board'>('list');
  const [showArchived, setShowArchived] = useState(false);
  const archivedCount = data.projects.filter((p) => p.archivedAt).length;

  const counts = useMemo(() => {
    const c = Object.fromEntries(STAGES.map((s) => [s.id, 0])) as Record<ProjectStage, number>;
    data.projects.forEach((p) => { if (!p.archivedAt) c[p.stage] += 1; });
    return c;
  }, [data.projects]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = data.projects.filter((p) =>
      (showArchived ? !!p.archivedAt : !p.archivedAt) &&
      (stage === 'all' || p.stage === stage) &&
      (type === 'all' || p.workType === type) &&
      (manager === 'all' || p.managerId === manager) &&
      (health === 'all' || p.status === health) &&
      (!term || `${p.name} ${p.client} ${p.location} ${p.address} ${staffName(p.managerId)}`.toLowerCase().includes(term)));
    const by: Record<Sort, (a: Project, b: Project) => number> = {
      urgency: (a, b) => HEALTH[a.status].order - HEALTH[b.status].order || a.dueDate.localeCompare(b.dueDate),
      due: (a, b) => a.dueDate.localeCompare(b.dueDate),
      name: (a, b) => a.name.localeCompare(b.name),
      progress: (a, b) => b.progress - a.progress,
    };
    return [...list].sort(by[sort]);
  }, [data.projects, q, stage, type, manager, health, sort, staffName, showArchived]);

  const filtered = showArchived || q || stage !== 'all' || type !== 'all' || manager !== 'all' || health !== 'all';
  const reset = () => { setQ(''); setStage('all'); setType('all'); setManager('all'); setHealth('all'); setShowArchived(false); };
  const managers = data.staff.filter((s) => s.canManageProjects);

  const readinessCell = (p: Project) => {
    if (p.stage === 'completed') return <span className="muted">Done</span>;
    const r = readiness(data.plans[p.id]?.requirements ?? []);
    return r.total === 0 ? <span className="muted">No checklist</span> : (
      <span className="readiness-mini">
        <ProgressBar value={r.percent} tone={r.ready ? 'success' : r.overdue ? 'danger' : 'warning'} label={`${p.name} readiness`} />
        <span>{r.complete}/{r.total}</span>
      </span>
    );
  };

  return (
    <div className="stack">
      <header className="page-head page-head--row">
        <div>
          <p className="eyebrow">{company.name}</p>
          <h1>Projects</h1>
          <p className="lede">Every project from first assignment to construction readiness and closeout.</p>
        </div>
        {can('projects.manage') ? (
          <ButtonLink to="/projects/new" variant="primary" icon={<Plus size={16} />}>New project</ButtonLink>
        ) : <span className="muted">Your role can view projects but not create them.</span>}
      </header>

      <div className="stage-chips" role="group" aria-label="Filter by status">
        <button className={`chip${stage === 'all' ? ' is-active' : ''}`} onClick={() => { setStage('all'); setShowArchived(false); }}>All <b>{data.projects.length - archivedCount}</b></button>
        {STAGES.map((s) => (
          <button key={s.id} className={`chip${stage === s.id ? ' is-active' : ''}`} onClick={() => setStage(s.id)} title={s.hint}>
            {s.label} <b>{counts[s.id]}</b>
          </button>
        ))}
        {archivedCount > 0 && <button className={`chip${showArchived ? ' is-active' : ''}`} aria-pressed={showArchived} onClick={() => setShowArchived(!showArchived)}>Archived <b>{archivedCount}</b></button>}
      </div>

      <Card flush>
        <div className="toolbar">
          <label className="toolbar__search">
            <Search size={16} aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, customer, location or manager" aria-label="Search projects" />
          </label>
          <select className="select" value={type} onChange={(e) => setType(e.target.value)} aria-label="Project type">
            <option value="all">All types</option>
            {WORK_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
          <select className="select" value={manager} onChange={(e) => setManager(e.target.value)} aria-label="Project manager">
            <option value="all">All managers</option>
            {managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <select className="select" value={health} onChange={(e) => setHealth(e.target.value)} aria-label="Schedule health">
            <option value="all">Any health</option>
            {Object.entries(HEALTH).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
            <option value="urgency">Sort: Needs attention</option>
            <option value="due">Sort: Due date</option>
            <option value="name">Sort: Name</option>
            <option value="progress">Sort: Progress</option>
          </select>
          <div className="seg" role="group" aria-label="View">
            <button className={view === 'list' ? 'is-active' : ''} onClick={() => setView('list')} aria-label="List view" title="List view"><LayoutList size={16} /></button>
            <button className={view === 'board' ? 'is-active' : ''} onClick={() => setView('board')} aria-label="Board view" title="Board view"><Columns3 size={16} /></button>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="empty-block">
            <p><strong>{filtered ? 'No projects match these filters.' : 'No projects yet.'}</strong></p>
            {filtered ? <Button onClick={reset}>Clear filters</Button> : can('projects.manage') && <ButtonLink to="/projects/new" variant="primary">Create your first project</ButtonLink>}
          </div>
        ) : view === 'list' ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Project</th><th>Customer</th><th>Status</th><th>Progress</th><th>Readiness</th><th>Manager</th><th>Due</th></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td><Link className="row-link" to={`/projects/${p.id}`}>{p.name}</Link><span className="sub">{p.workType} · {p.location}</span></td>
                    <td>{p.client}</td>
                    <td><StageBadge stage={p.stage} /> {p.stage !== 'completed' && p.status !== 'on_track' && <HealthBadge status={p.status} />}</td>
                    <td className="progress-cell"><ProgressBar value={p.progress} label={`${p.name} progress`} /><span>{p.progress}%</span></td>
                    <td>{readinessCell(p)}</td>
                    <td>{staffName(p.managerId)}</td>
                    <td className={p.stage !== 'completed' && daysFromToday(p.dueDate) < 0 ? 'text-danger' : ''}>{formatDue(p.dueDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="board">
            {STAGES.filter((s) => stage === 'all' || s.id === stage).map((s) => {
              const col = rows.filter((p) => p.stage === s.id);
              return (
                <section key={s.id} className="board__col" aria-label={s.label}>
                  <h3>{s.label} <b>{col.length}</b></h3>
                  {col.length === 0 && <p className="sub">None</p>}
                  {col.map((p) => (
                    <Link key={p.id} to={`/projects/${p.id}`} className="board__card">
                      <strong>{p.name}</strong>
                      <span className="sub">{p.client}</span>
                      <ProgressBar value={p.progress} label={`${p.name} progress`} />
                      <span className="board__meta"><HealthBadge status={p.status} /><span className="sub">{formatDue(p.dueDate)}</span></span>
                    </Link>
                  ))}
                </section>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
