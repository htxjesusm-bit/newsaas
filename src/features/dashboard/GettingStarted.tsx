import { Link } from 'react-router-dom';
import { CheckCircle2, Circle } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { useSession } from '@/core/company/SessionProvider';

/** First-run checklist for a new company. Each step's state is read from real records. */
export function GettingStarted() {
  const { data, can } = useSession();
  if (data.projects.length > 0 || !can('projects.manage')) return null;
  const steps = [
    { done: data.resources.employees.length > 0, label: 'Add your employees', hint: 'People you assign to crews and projects.', to: '/resources/people' },
    { done: data.resources.crews.length > 0, label: 'Set up your crews', hint: 'Boring, aerial, splicing and other crews with their foreman.', to: '/resources/crews' },
    { done: false, label: 'Create your first project', hint: 'Customer, location, dates and scope. Readiness checks start automatically.', to: '/projects/new' },
    ...(can('company.settings') ? [{ done: false, label: 'Invite your team and add your company logo', hint: 'Each team member gets their own sign-in and role.', to: '/account' }] : []),
  ];
  return (
    <Card title="Get started" subtitle="Set up your company workspace">
      <ol className="getting-started">
        {steps.map((s) => (
          <li key={s.label} className={s.done ? 'is-done' : ''}>
            {s.done ? <CheckCircle2 size={20} aria-label="Done" /> : <Circle size={20} aria-label="Not done" />}
            <div><Link className="link" to={s.to}>{s.label}</Link><span className="sub">{s.hint}</span></div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
