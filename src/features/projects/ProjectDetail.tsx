import { useState, type ReactElement } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { MapPin, UserRound, CalendarClock, Map as MapIcon, HardHat, ClipboardList, Landmark } from 'lucide-react';
import { useCrumbTitle } from '@/layout/Crumbs';
import { useSession } from '@/core/company/SessionProvider';
import { formatDate } from '@/core/format';
import { STAGES, blockers, reqState, REQ_STATE } from '@/core/projects/meta';
import type { ProjectStage } from '@/core/data/types';
import { TabBar } from '@/components/ui/TabBar';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { HealthBadge, StageBadge, useStaffName } from './shared';
import { OverviewTab } from './tabs/OverviewTab';
import { PlanningTab } from './tabs/PlanningTab';
import { DocumentsTab } from './tabs/DocumentsTab';
import { ScheduleTab } from './tabs/ScheduleTab';
import { TasksTab } from './tabs/TasksTab';
import { TeamTab } from './tabs/TeamTab';
import { MapTab } from './tabs/MapTab';
import { ActivityTab } from './tabs/ActivityTab';
import { SettingsTab } from './tabs/SettingsTab';

const TAB_IDS = ['overview', 'planning', 'documents', 'schedule', 'tasks', 'team', 'map', 'activity', 'settings'] as const;
type TabId = (typeof TAB_IDS)[number];
const LABELS: Record<TabId, string> = { overview: 'Overview', planning: 'Planning', documents: 'Documents', schedule: 'Schedule', tasks: 'Tasks', team: 'Team', map: 'Map', activity: 'Activity', settings: 'Settings' };

export function ProjectDetail() {
  const { id = '', tab = 'overview' } = useParams();
  const navigate = useNavigate();
  const { data, can, updateProject } = useSession();
  const staffName = useStaffName();
  const [pendingStage, setPendingStage] = useState<ProjectStage | null>(null);

  const project = data.projects.find((p) => p.id === id);
  const plan = data.plans[id];
  useCrumbTitle(project?.name);
  if (!project || !plan) {
    return (
      <div className="stack">
        <Card title="Project not found">This project doesn’t exist in the current company. <Link className="link" to="/projects">Back to projects</Link></Card>
      </div>
    );
  }
  if (!(TAB_IDS as readonly string[]).includes(tab)) return <Navigate to={`/projects/${id}`} replace />;

  const canManage = can('projects.manage');
  const open = data.tasks.filter((t) => t.projectId === id && !t.done).length;
  const openRisks = plan.risks.filter((r) => r.status !== 'resolved').length;
  const items = TAB_IDS.map((t) => ({
    id: t, label: LABELS[t],
    count: t === 'documents' ? plan.documents.length : t === 'tasks' ? open : t === 'planning' ? openRisks || undefined : undefined,
  }));

  const applyStage = (stage: ProjectStage) => {
    updateProject(id, { stage }, `Status changed to ${STAGES.find((s) => s.id === stage)!.label}.`);
    setPendingStage(null);
  };
  const requestStage = (stage: ProjectStage) => {
    if (stage === project.stage) return;
    if ((stage === 'ready' || stage === 'in_progress') && blockers(plan).length) setPendingStage(stage);
    else applyStage(stage);
  };

  const common = { project, plan, canManage };
  const body: Record<TabId, ReactElement> = {
    overview: <OverviewTab {...common} />,
    planning: <PlanningTab {...common} />,
    documents: <DocumentsTab {...common} />,
    schedule: <ScheduleTab {...common} />,
    tasks: <TasksTab {...common} />,
    team: <TeamTab {...common} />,
    map: <MapTab {...common} />,
    activity: <ActivityTab {...common} />,
    settings: <SettingsTab {...common} />,
  };
  const pendingBlockers = blockers(plan);

  return (
    <div className="stack">
      <header className="page-head project-head">
        <p className="eyebrow">{project.client}</p>
        <div className="project-head__row">
          <h1>{project.name}</h1>
          <div className="project-head__status">
            <StageBadge stage={project.stage} />
            <HealthBadge status={project.status} />
            {canManage && (
              <select className="select" aria-label="Change project status" value={project.stage} onChange={(e) => requestStage(e.target.value as ProjectStage)}>
                {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            )}
          </div>
        </div>
        <p className="project-meta">
          <span><MapPin size={14} aria-hidden /> {project.location}</span>
          <span><UserRound size={14} aria-hidden /> {staffName(project.managerId)}</span>
          <span><CalendarClock size={14} aria-hidden /> {formatDate(project.startDate)} to {formatDate(project.dueDate)}</span>
        </p>
        <nav className="related" aria-label="Also for this project">
          <span className="related__label">Also for this project</span>
          <Link className="related__link" to={`/mapping?project=${encodeURIComponent(id)}`}><MapIcon size={14} aria-hidden /> Map</Link>
          <Link className="related__link" to={`/operations/work-orders?project=${encodeURIComponent(id)}`}><HardHat size={14} aria-hidden /> Work orders</Link>
          <Link className="related__link" to={`/operations/reports?project=${encodeURIComponent(id)}`}><ClipboardList size={14} aria-hidden /> Daily reports</Link>
          {can('finance.view') && <Link className="related__link" to={`/finance/budgets?project=${encodeURIComponent(id)}`}><Landmark size={14} aria-hidden /> Budget</Link>}
        </nav>
      </header>

      <TabBar items={items} active={tab} label="Project sections" onSelect={(t) => navigate(t === 'overview' ? `/projects/${id}` : `/projects/${id}/${t}`)} />
      <div role="tabpanel">{body[tab as TabId]}</div>

      {pendingStage && (
        <Modal title="Requirements are not complete" onClose={() => setPendingStage(null)}
          footer={<><Button onClick={() => setPendingStage(null)}>Keep current status</Button><Button variant="danger" onClick={() => applyStage(pendingStage)}>Change anyway</Button></>}>
          <p>{pendingBlockers.length} readiness item{pendingBlockers.length > 1 ? 's are' : ' is'} not complete. Crews should not start until these are resolved:</p>
          <ul className="list">
            {pendingBlockers.slice(0, 6).map((r) => <li key={r.id} className="list__item"><span className="list__grow">{r.title}</span><span className="sub">{REQ_STATE[reqState(r)].label}</span></li>)}
          </ul>
        </Modal>
      )}
    </div>
  );
}
