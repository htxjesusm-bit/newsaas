import { isUtilityLayer } from '@/core/gis/meta';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { useOpsActions } from '@/core/ops/actions';
import { WORK_TYPES, type OpsWorkType, type Priority } from '@/core/ops/types';
import { woOverdue, woPct, WO_STATUS } from '@/core/ops/logic';
import { formatDue } from '@/core/format';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { ProgressBar } from '@/components/ui/Badge';
import { crewName, num, PriorityBadge, ProjectLink, WoBadge } from './shared';

export function WorkOrders() {
  const { data: d, can } = useSession();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(''); const [adding, setAdding] = useState(false);
  const status = sp.get('status') ?? 'all'; const type = sp.get('type') ?? 'all'; const project = sp.get('project') ?? 'all';
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v === 'all') n.delete(k); else n.set(k, v); setSp(n, { replace: true }); };
  const rows = useMemo(() => d.ops.workOrders.filter((w) => {
    const t = q.trim().toLowerCase();
    return (status === 'all' || w.status === status) && (type === 'all' || w.workType === type) && (project === 'all' || w.projectId === project)
      && (!t || [w.code, w.title, w.location, w.foreman, w.workType].join(' ').toLowerCase().includes(t));
  }), [d.ops.workOrders, q, status, type, project]);
  return (
    <Card title="Work orders" subtitle={`${rows.length} of ${d.ops.workOrders.length}`} action={can('projects.manage') && <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setAdding(true)}>New work order</Button>}>
      <div className="toolbar">
        <input className="input toolbar__search" aria-label="Search work orders" placeholder="Search code, title, location, foreman" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select select--sm" aria-label="Status" value={status} onChange={(e) => set('status', e.target.value)}><option value="all">All statuses</option>{Object.entries(WO_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        <select className="select select--sm" aria-label="Work type" value={type} onChange={(e) => set('type', e.target.value)}><option value="all">All work types</option>{WORK_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        <select className="select select--sm" aria-label="Project" value={project} onChange={(e) => set('project', e.target.value)}><option value="all">All projects</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </div>
      {rows.length === 0 ? <p className="empty">No work orders match.</p> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Work order</th><th>Project</th><th>Type</th><th>Crew / foreman</th><th>Due</th><th>Status</th><th>Progress</th></tr></thead><tbody>
          {rows.map((w) => (
            <tr key={w.id}>
              <td><Link className="link" to={`/operations/work-orders/${w.id}`}><strong>{w.code}</strong> {w.title}</Link><span className="sub">{w.location}</span></td>
              <td><ProjectLink d={d} id={w.projectId} /></td><td>{w.workType}</td><td>{crewName(d, w.crewId)}<span className="sub">{w.foreman}</span></td>
              <td className={woOverdue(w) ? 'text-danger' : ''}>{formatDue(w.dueDate)}</td><td><WoBadge s={w.status} /><PriorityBadge p={w.priority} /></td>
              <td style={{ minWidth: 120 }}><ProgressBar value={woPct(w)} label={`${w.code} progress`} /><span className="sub">{w.completedQty.toLocaleString()} / {w.plannedQty.toLocaleString()} {w.unit}</span></td>
            </tr>
          ))}
        </tbody></table></div>
      )}
      {adding && <NewWorkOrder onClose={() => setAdding(false)} />}
    </Card>
  );
}

const UNIT: Record<OpsWorkType, string> = {
  'Directional boring': 'ft', 'Open trenching': 'ft', Potholing: 'ea', 'Conduit installation': 'ft', 'Cable pulling': 'ft', 'Handhole installation': 'ea',
  Restoration: 'sq ft', 'Aerial / pole work': 'ft', 'Fiber splicing': 'splices', Testing: 'strands',
};

function NewWorkOrder({ onClose }: { onClose: () => void }) {
  const { data: d } = useSession();
  const act = useOpsActions(); const nav = useNavigate();
  const [v, setV] = useState({ projectId: d.projects.find((p) => p.stage === 'in_progress' || p.stage === 'ready')?.id ?? d.projects[0]?.id ?? '', title: '', location: '', workType: 'Directional boring' as OpsWorkType, instructions: '', crewId: '', foreman: '', equipment: '', priority: 'normal' as Priority, dueDate: '', plannedQty: '', gisName: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const s = (k: keyof typeof v, x: string) => setV((o) => ({ ...o, [k]: x }));
  const gis = d.gis.features.filter((f) => f.projectId === v.projectId && !isUtilityLayer(f.layer) && f.layer !== 'boundary');
  const save = () => {
    const e: Record<string, string> = {};
    if (!v.title.trim()) e.title = 'Enter a title.';
    if (!v.location.trim()) e.location = 'Enter the work location.';
    if (!v.dueDate) e.dueDate = 'Choose a due date.';
    if (!(Number(v.plannedQty) > 0)) e.plannedQty = 'Enter a planned quantity above zero.';
    if (!v.instructions.trim()) e.instructions = 'Add instructions the crew can follow.';
    setErr(e); if (Object.keys(e).length) return;
    const crew = d.crews.find((c) => c.id === v.crewId);
    const id = act.addWorkOrder({ projectId: v.projectId, title: v.title.trim(), location: v.location.trim(), workType: v.workType, instructions: v.instructions.trim(), crewId: v.crewId || undefined, foreman: v.foreman.trim() || crew?.lead || 'Unassigned', equipment: v.equipment.split(',').map((x) => x.trim()).filter(Boolean), priority: v.priority, dueDate: v.dueDate, plannedQty: num(v.plannedQty), unit: UNIT[v.workType], gisName: v.gisName || undefined });
    onClose(); nav(`/operations/work-orders/${id}`);
  };
  return (
    <Modal title="New work order" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Create work order</Button></>}>
      <div className="form__grid">
        <Field label="Project *"><select className="select" value={v.projectId} onChange={(e) => { s('projectId', e.target.value); s('gisName', ''); }}>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Work type *" hint={`Measured in ${UNIT[v.workType]}`}><select className="select" value={v.workType} onChange={(e) => s('workType', e.target.value)}>{WORK_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label="Title *" error={err.title} wide><input className="input" value={v.title} onChange={(e) => s('title', e.target.value)} /></Field>
        <Field label="Location *" error={err.location}><input className="input" value={v.location} onChange={(e) => s('location', e.target.value)} /></Field>
        <Field label={`Planned quantity (${UNIT[v.workType]}) *`} error={err.plannedQty}><input className="input" inputMode="decimal" value={v.plannedQty} onChange={(e) => s('plannedQty', e.target.value)} /></Field>
        <Field label="Due date *" error={err.dueDate}><input className="input" type="date" value={v.dueDate} onChange={(e) => s('dueDate', e.target.value)} /></Field>
        <Field label="Priority"><select className="select" value={v.priority} onChange={(e) => s('priority', e.target.value)}><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></Field>
        <Field label="Crew"><select className="select" value={v.crewId} onChange={(e) => s('crewId', e.target.value)}><option value="">Unassigned</option>{d.crews.map((c) => <option key={c.id} value={c.id}>{c.crew}</option>)}</select></Field>
        <Field label="Foreman" hint="Defaults to the crew lead"><input className="input" value={v.foreman} onChange={(e) => s('foreman', e.target.value)} /></Field>
        <Field label="Equipment" hint="Comma separated" wide><input className="input" value={v.equipment} onChange={(e) => s('equipment', e.target.value)} /></Field>
        <Field label="Related map feature" wide><select className="select" value={v.gisName} onChange={(e) => s('gisName', e.target.value)}><option value="">None</option>{gis.map((f) => <option key={f.id} value={f.name}>{f.name} · {f.label}</option>)}</select></Field>
        <Field label="Instructions *" error={err.instructions} wide><textarea className="textarea" rows={4} value={v.instructions} onChange={(e) => s('instructions', e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
