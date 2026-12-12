import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { daysFromToday, formatDue } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import type { TabProps } from '../shared';
import { MilestoneList } from './MilestoneList';

export function TasksTab({ project, plan, canManage }: TabProps) {
  const { data, toggleTask, updateTask, addTask } = useSession();
  const [show, setShow] = useState<'open' | 'done' | 'all'>('open');
  const [owner, setOwner] = useState('all');
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState(''); const [who, setWho] = useState(''); const [due, setDue] = useState(''); const [priority, setPriority] = useState<'high' | 'normal'>('normal'); const [err, setErr] = useState('');

  const all = data.tasks.filter((t) => t.projectId === project.id);
  const rows = all.filter((t) => (show === 'all' || (show === 'done') === t.done) && (owner === 'all' || t.owner === owner))
    .sort((a, b) => Number(a.done) - Number(b.done) || a.dueDate.localeCompare(b.dueDate));
  const done = all.filter((t) => t.done).length;

  const save = () => {
    if (!title.trim() || !who || !due) { setErr('Enter a title, owner and due date.'); return; }
    addTask({ title: title.trim(), owner: who, dueDate: due, priority, projectId: project.id });
    setAdding(false); setTitle(''); setWho(''); setDue(''); setPriority('normal'); setErr('');
  };

  return (
    <div className="grid grid--main">
      <Card title="Tasks" subtitle={`${done} of ${all.length} complete`}
        action={<div className="btn-row">
          <select className="select select--sm" value={show} onChange={(e) => setShow(e.target.value as typeof show)} aria-label="Show tasks"><option value="open">Open</option><option value="done">Done</option><option value="all">All</option></select>
          <select className="select select--sm" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Owner"><option value="all">Everyone</option>{[...new Set(all.map((t) => t.owner))].map((o) => <option key={o}>{o}</option>)}</select>
          {canManage && <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Add task</Button>}
        </div>}>
        {rows.length === 0 ? <p className="empty">No tasks here.</p> : (
          <ul className="list">
            {rows.map((t) => (
              <li key={t.id} className={`list__item${t.done ? ' is-done' : ''}`}>
                <input type="checkbox" className="check" checked={t.done} onChange={() => toggleTask(t.id)} aria-label={`Mark “${t.title}” ${t.done ? 'not done' : 'done'}`} />
                <div className="list__grow"><strong>{t.title}</strong><span className="sub">{t.owner}</span></div>
                {canManage && !t.done ? (
                  <select className="select select--sm" value={t.priority} aria-label={`Priority of ${t.title}`} onChange={(e) => updateTask(t.id, { priority: e.target.value as 'high' | 'normal' })}><option value="high">High</option><option value="normal">Normal</option></select>
                ) : t.priority === 'high' && <Badge tone="danger">High</Badge>}
                <span className={`sub list__time${!t.done && daysFromToday(t.dueDate) < 0 ? ' text-danger' : ''}`}>{formatDue(t.dueDate)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Milestones"><MilestoneList project={project} plan={plan} canManage={canManage} /></Card>
      {adding && (
        <Modal title="Add task" onClose={() => setAdding(false)} footer={<><Button onClick={() => setAdding(false)}>Cancel</Button><Button variant="primary" onClick={save}>Add task</Button></>}>
          <div className="form__grid form__grid--one">
            <Field label="Task *" error={err}><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="Assigned to *"><select className="select" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choose a person</option>{[...new Set(data.staff.map((s) => s.name))].map((n) => <option key={n}>{n}</option>)}</select></Field>
            <Field label="Due date *"><input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
            <Field label="Priority"><select className="select" value={priority} onChange={(e) => setPriority(e.target.value as 'high' | 'normal')}><option value="normal">Normal</option><option value="high">High</option></select></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
