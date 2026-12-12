import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { uid } from '@/core/ids';
import { daysFromToday, formatDate, formatDue } from '@/core/format';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import type { TabProps } from '../shared';

export function MilestoneList({ project, plan, canManage }: TabProps) {
  const { updatePlan } = useSession();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState(''); const [date, setDate] = useState(''); const [err, setErr] = useState('');
  const rows = [...plan.milestones].sort((a, b) => a.date.localeCompare(b.date));
  const save = () => {
    if (!title.trim() || !date) { setErr('Enter a title and a date.'); return; }
    updatePlan(project.id, (p) => ({ ...p, milestones: [...p.milestones, { id: uid('ms'), title: title.trim(), date, done: false }] }), `Milestone “${title.trim()}” added.`);
    setAdding(false); setTitle(''); setDate(''); setErr('');
  };
  return (
    <>
      {rows.length === 0 ? <p className="empty">No milestones yet.</p> : (
        <ul className="list">
          {rows.map((m) => (
            <li key={m.id} className={`list__item${m.done ? ' is-done' : ''}`}>
              <input type="checkbox" className="check" checked={m.done} disabled={!canManage} aria-label={`Milestone ${m.title} complete`}
                onChange={() => updatePlan(project.id, (p) => ({ ...p, milestones: p.milestones.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)) }), `Milestone “${m.title}” ${m.done ? 'reopened' : 'completed'}.`)} />
              <div className="list__grow"><strong>{m.title}</strong><span className="sub">{formatDate(m.date)}</span></div>
              <span className={`sub list__time${!m.done && daysFromToday(m.date) < 0 ? ' text-danger' : ''}`}>{formatDue(m.date)}</span>
              {canManage && <button className="icon-btn" aria-label={`Remove ${m.title}`} onClick={() => updatePlan(project.id, (p) => ({ ...p, milestones: p.milestones.filter((x) => x.id !== m.id) }), `Milestone “${m.title}” removed.`)}><Trash2 size={16} /></button>}
            </li>
          ))}
        </ul>
      )}
      {canManage && <div className="form__actions"><Button size="sm" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Add milestone</Button></div>}
      {adding && (
        <Modal title="Add milestone" onClose={() => setAdding(false)} footer={<><Button onClick={() => setAdding(false)}>Cancel</Button><Button variant="primary" onClick={save}>Add</Button></>}>
          <div className="form__grid form__grid--one">
            <Field label="Title *" error={err}><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="Date *"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          </div>
        </Modal>
      )}
    </>
  );
}
