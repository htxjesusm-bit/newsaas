import { isActiveProject } from '@/core/projects/meta';
import { useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertOctagon, ArrowRight, CircleCheck, PackageX } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { daysFromToday, formatNumber } from '@/core/format';
import { Button } from '@/components/ui/Button';
import { KpiCard } from './KpiCard';
import { GettingStarted } from './GettingStarted';
import { ProjectsCard, AlertsCard, TasksCard, DeadlinesCard, CrewsCard, MaterialsCard } from './widgets';

interface Action { id: string; icon: typeof AlertOctagon; tone: 'danger' | 'warning' | 'brand'; title: string; detail: string; target: string; cta: string }

function scrollToCard(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 1600);
}

export function Dashboard() {
  const { user, company, data } = useSession();
  const { hash } = useLocation();

  useEffect(() => { if (hash) setTimeout(() => scrollToCard(hash.slice(1)), 50); }, [hash]);

  const m = useMemo(() => {
    const projects = data.projects.filter(isActiveProject);
    const criticalAlerts = data.alerts.filter((a) => a.severity === 'critical');
    const delayed = projects.filter((p) => p.status === 'delayed');
    const atRisk = projects.filter((p) => p.status === 'at_risk');
    const openTasks = data.tasks.filter((t) => !t.done);
    const overdue = openTasks.filter((t) => daysFromToday(t.dueDate) < 0);
    const working = data.crews.filter((c) => c.state === 'working').length;
    const avg = projects.length ? Math.round(projects.reduce((s, p) => s + p.progress, 0) / projects.length) : 0;
    return { projects, criticalAlerts, delayed, atRisk, openTasks, overdue, working, avg };
  }, [data]);

  const actions: Action[] = [];
  if (m.criticalAlerts.length) actions.push({ id: 'crit', icon: AlertOctagon, tone: 'danger', title: m.criticalAlerts[0].title, detail: m.criticalAlerts[0].detail, target: 'alerts', cta: 'View alerts' });
  if (data.shortages.length) actions.push({ id: 'short', icon: PackageX, tone: 'warning', title: `${data.shortages.length} material shortage${data.shortages.length > 1 ? 's' : ''}`, detail: `${data.shortages[0].item} is short for ${data.projects.find((p) => p.id === data.shortages[0].projectId)?.name ?? 'a project'}.`, target: 'materials', cta: 'See shortages' });

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const now = new Date();

  return (
    <div className="stack">
      <header className="page-head">
        <time className="datepill" dateTime={now.toLocaleDateString('en-CA')}>
          <span className="datepill__day">{now.toLocaleDateString('en-US', { weekday: 'long' })}</span>
          <span className="datepill__date">{now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</span>
        </time>
        <h1>{greeting}, {user.name.split(' ')[0]}</h1>
        <p className="lede">Here is where {company.name} stands today.</p>
      </header>

      <GettingStarted />

      <section aria-labelledby="needs-attention" className="attention">
        <h2 id="needs-attention" className="section-label">Needs Your Attention</h2>
        {actions.length === 0 ? (
          <div className="attention__clear"><CircleCheck size={20} aria-hidden /> Nothing urgent. All clear.</div>
        ) : (
          <div className="attention__grid">
            {actions.slice(0, 3).map((a) => (
              <div key={a.id} className={`action action--${a.tone}`}>
                <a.icon size={22} aria-hidden className="action__icon" />
                <div className="action__text">
                  <strong>{a.title}</strong>
                  <span>{a.detail}</span>
                </div>
                <Button size="sm" variant="secondary" onClick={() => scrollToCard(a.target)} icon={<ArrowRight size={14} />}>{a.cta}</Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section aria-label="Key figures" className="kpis">
        <KpiCard to="/projects" label="Active projects" value={String(m.projects.length)} note={`${m.delayed.length} delayed · ${m.atRisk.length} at risk`} tone={m.delayed.length ? 'danger' : m.atRisk.length ? 'warning' : 'success'} />
        <KpiCard to="/projects" label="Average progress" value={`${m.avg}%`} note="Across active projects" />
        <KpiCard to="/operations" label="Crews working" value={`${m.working} / ${data.crews.length}`} note={`${data.crews.reduce((s, c) => s + c.headcount, 0)} people assigned`} />
        <KpiCard to="/#tasks" label="Open tasks" value={formatNumber(m.openTasks.length)} note={m.overdue.length ? `${m.overdue.length} overdue` : 'None overdue'} tone={m.overdue.length ? 'danger' : 'success'} />
      </section>

      <div className="grid grid--main">
        <ProjectsCard />
        <div className="stack">
          <AlertsCard />
        </div>
      </div>

      <div className="grid grid--three">
        <TasksCard />
        <DeadlinesCard />
        <MaterialsCard />
      </div>

      <div className="grid grid--two">
        <CrewsCard />
      </div>
    </div>
  );
}
