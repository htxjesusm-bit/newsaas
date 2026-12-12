import { Link } from 'react-router-dom';
import { useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { uid } from '@/core/ids';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useStaffName, type TabProps } from '../shared';

export function TeamTab({ project, plan, canManage }: TabProps) {
  const { data, updatePlan } = useSession();
  const staffName = useStaffName();
  const [adding, setAdding] = useState(false);
  const [staffId, setStaffId] = useState(''); const [role, setRole] = useState('');
  const crews = data.crews.filter((c) => c.projectId === project.id);
  const available = data.staff.filter((s) => !plan.team.some((m) => m.staffId === s.id));

  const save = () => {
    const s = data.staff.find((x) => x.id === staffId);
    if (!s) return;
    updatePlan(project.id, (p) => ({ ...p, team: [...p.team, { id: uid('tm'), staffId: s.id, name: s.name, role: role.trim() || s.title }] }), `${s.name} added to the team.`);
    setAdding(false); setStaffId(''); setRole('');
  };

  return (
    <div className="grid grid--two">
      <Card title="Project team" subtitle={`Project manager: ${staffName(project.managerId)}`}
        action={canManage && <Button size="sm" variant="primary" icon={<UserPlus size={14} />} onClick={() => setAdding(true)} disabled={available.length === 0}>Add member</Button>}>
        <ul className="list">
          {plan.team.map((m) => (
            <li key={m.id} className="list__item">
              <div className="list__grow"><strong>{m.name}</strong><span className="sub">{m.role}</span></div>
              {m.staffId === project.managerId && <Badge tone="brand">Manager</Badge>}
              {canManage && m.staffId !== project.managerId && <button className="icon-btn" aria-label={`Remove ${m.name}`} onClick={() => updatePlan(project.id, (p) => ({ ...p, team: p.team.filter((x) => x.id !== m.id) }), `${m.name} removed from the team.`)}><X size={16} /></button>}
            </li>
          ))}
          {plan.team.length === 0 && <li className="empty">No team members yet.</li>}
        </ul>
      </Card>
      <Card title="Crews working on this project" subtitle="From today’s crew activity" action={<Link className="link" to="/resources/schedule">Crew schedule →</Link>}>
        {crews.length === 0 ? <p className="empty">No crews are currently active on this project.</p> : (
          <ul className="list">{crews.map((c) => <li key={c.id} className="list__item"><div className="list__grow"><strong>{c.crew}</strong><span className="sub">Lead {c.lead} · {c.headcount} people · {c.task}</span></div><Badge tone={c.state === 'working' ? 'success' : c.state === 'standby' ? 'warning' : 'info'} dot>{c.state}</Badge></li>)}</ul>
        )}
      </Card>
      {adding && (
        <Modal title="Add team member" onClose={() => setAdding(false)} footer={<><Button onClick={() => setAdding(false)}>Cancel</Button><Button variant="primary" onClick={save} disabled={!staffId}>Add</Button></>}>
          <div className="form__grid form__grid--one">
            <Field label="Person"><select className="select" value={staffId} onChange={(e) => { setStaffId(e.target.value); setRole(data.staff.find((s) => s.id === e.target.value)?.title ?? ''); }}><option value="">Choose a person</option>{available.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.title}</option>)}</select></Field>
            <Field label="Role on this project"><input className="input" value={role} onChange={(e) => setRole(e.target.value)} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
