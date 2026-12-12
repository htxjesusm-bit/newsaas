import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { useFiberActions } from '@/core/fiber/actions';
import type { NetNode } from '@/core/fiber/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { NODE_KIND, NODE_STATUS, RecordBadge } from './shared';

export function ClosuresTab() {
  const { data, can } = useSession();
  const [q, setQ] = useState(''); const [kind, setKind] = useState('all'); const [adding, setAdding] = useState(false);
  const f = data.fiber;
  const rows = f.nodes.filter((n) => (kind === 'all' || n.kind === kind) && (!q.trim() || [n.name, n.location, n.model].join(' ').toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <Card title="Closures, cabinets & nodes" subtitle={`${rows.length} of ${f.nodes.length}`} action={can('projects.manage') && <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Add closure or node</Button>}>
      <div className="toolbar">
        <input className="input toolbar__search" aria-label="Search closures" placeholder="Search name, location, model" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select select--sm" aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value)}><option value="all">All types</option>{Object.entries(NODE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      {rows.length === 0 ? <p className="empty">Nothing matches.</p> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Name</th><th>Type</th><th>Location</th><th>Cables</th><th>Splices</th><th>Status</th><th>Record</th></tr></thead><tbody>
          {rows.map((n) => (
            <tr key={n.id}><td><Link className="link" to={`/fiber/closures/${n.id}`}><strong>{n.name}</strong></Link><span className="sub">{n.model}</span></td><td>{NODE_KIND[n.kind]}</td><td>{n.location}</td>
              <td>{f.cables.filter((c) => c.originNodeId === n.id || c.destNodeId === n.id).length}{n.ports ? ` of ${n.ports} entries` : ''}</td><td>{f.splices.filter((s) => s.nodeId === n.id).length}</td><td>{NODE_STATUS[n.status]}</td><td><RecordBadge r={n.record} /></td></tr>
          ))}
        </tbody></table></div>
      )}
      {adding && <AddNode onClose={() => setAdding(false)} />}
    </Card>
  );
}

function AddNode({ onClose }: { onClose: () => void }) {
  const { data } = useSession();
  const act = useFiberActions();
  const [v, setV] = useState({ name: '', kind: 'closure' as NetNode['kind'], location: '', model: '', ports: '', projectId: '' }); const [err, setErr] = useState('');
  const set = (k: keyof typeof v, x: string) => setV((s) => ({ ...s, [k]: x }));
  const save = () => {
    const name = v.name.trim().toUpperCase();
    if (!name) return setErr('Enter a name.');
    if (data.fiber.nodes.some((n) => n.name.toUpperCase() === name)) return setErr('That name already exists.');
    if (!v.location.trim()) return setErr('Describe the location.');
    act.addNode({ name, kind: v.kind, location: v.location.trim(), model: v.model.trim() || 'Not recorded', ports: v.ports ? Number(v.ports) : undefined, projectId: v.projectId || undefined, status: 'planned' });
    onClose();
  };
  return (
    <Modal title="Add closure or node" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Add</Button></>}>
      <div className="form__grid">
        <Field label="Name *" error={err}><input className="input" autoFocus value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="SC-XX-01" /></Field>
        <Field label="Type"><select className="select" value={v.kind} onChange={(e) => set('kind', e.target.value)}>{Object.entries(NODE_KIND).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></Field>
        <Field label="Location *"><input className="input" value={v.location} onChange={(e) => set('location', e.target.value)} /></Field>
        <Field label="Model"><input className="input" value={v.model} onChange={(e) => set('model', e.target.value)} /></Field>
        <Field label="Cable entries (max)"><input className="input" inputMode="numeric" value={v.ports} onChange={(e) => set('ports', e.target.value)} /></Field>
        <Field label="Project"><select className="select" value={v.projectId} onChange={(e) => set('projectId', e.target.value)}><option value="">None</option>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      </div>
    </Modal>
  );
}
