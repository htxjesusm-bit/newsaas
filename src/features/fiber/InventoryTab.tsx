import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { useFiberActions } from '@/core/fiber/actions';
import { capacity } from '@/core/fiber/logic';
import type { Cable } from '@/core/fiber/types';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { CABLE_STATUS, CableStatusBadge, RecordBadge } from './shared';

const COUNTS = [12, 24, 48, 72, 96, 144, 288];
const PLACEMENTS: Cable['placement'][] = ['Aerial', 'Underground (conduit)', 'Direct buried', 'Indoor / riser'];

export function InventoryTab() {
  const { data, can } = useSession();
  const [q, setQ] = useState(''); const [status, setStatus] = useState('all'); const [place, setPlace] = useState('all'); const [project, setProject] = useState('all'); const [rec, setRec] = useState('all');
  const [adding, setAdding] = useState(false);
  const f = data.fiber;
  const nodeName = (id?: string) => f.nodes.find((n) => n.id === id)?.name;
  const projName = (id?: string) => data.projects.find((p) => p.id === id)?.name ?? '—';

  const rows = useMemo(() => f.cables.filter((c) => {
    const t = q.trim().toLowerCase();
    return (!t || [c.name, c.manufacturer, c.model, c.cableType, c.owner, nodeName(c.originNodeId), nodeName(c.destNodeId), c.originNote, c.destNote].join(' ').toLowerCase().includes(t))
      && (status === 'all' || c.status === status) && (place === 'all' || c.placement === place) && (project === 'all' || c.projectId === project) && (rec === 'all' || c.record === rec);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [f, q, status, place, project, rec]);

  const totalF = f.cables.reduce((a, c) => a + c.fiberCount, 0);
  const needsAttention = f.cables.filter((c) => c.record !== 'verified').length;

  return (
    <div className="stack">
      <div className="fb-stats">
        <div><strong>{f.cables.length}</strong><span>Cables</span></div>
        <div><strong>{totalF.toLocaleString()}</strong><span>Total fibers</span></div>
        <div><strong>{f.nodes.length}</strong><span>Closures &amp; nodes</span></div>
        <div><strong>{needsAttention}</strong><span>Records not yet verified</span></div>
      </div>
      <Card title="Cable inventory" subtitle={`${rows.length} of ${f.cables.length} cables`}
        action={can('projects.manage') && <Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={() => setAdding(true)}>Add cable</Button>}>
        <div className="toolbar">
          <input className="input toolbar__search" aria-label="Search cables" placeholder="Search cable ID, manufacturer, route, owner" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="select select--sm" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="all">All statuses</option>{Object.entries(CABLE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          <select className="select select--sm" aria-label="Placement" value={place} onChange={(e) => setPlace(e.target.value)}><option value="all">All placements</option>{PLACEMENTS.map((p) => <option key={p}>{p}</option>)}</select>
          <select className="select select--sm" aria-label="Project" value={project} onChange={(e) => setProject(e.target.value)}><option value="all">All projects</option>{data.projects.filter((p) => f.cables.some((c) => c.projectId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <select className="select select--sm" aria-label="Record status" value={rec} onChange={(e) => setRec(e.target.value)}><option value="all">All record statuses</option><option value="verified">Verified</option><option value="unconfirmed">Unconfirmed</option><option value="incomplete">Incomplete</option></select>
        </div>
        {rows.length === 0 ? <p className="empty">No cables match these filters.</p> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Cable ID</th><th>Fibers</th><th>Type / manufacturer</th><th>Route</th><th>Placement</th><th>Owner</th><th>Status</th><th>Record</th><th>Capacity</th></tr></thead>
              <tbody>
                {rows.map((c) => {
                  const cap = capacity(f, c);
                  return (
                    <tr key={c.id}>
                      <td><Link className="link" to={`/fiber/cables/${c.id}`}><strong>{c.name}</strong></Link><span className="sub">{projName(c.projectId)}</span></td>
                      <td>{c.fiberCount}</td>
                      <td>{c.cableType}<span className="sub">{c.manufacturer} {c.model}</span></td>
                      <td>{nodeName(c.originNodeId) ?? c.originNote ?? 'Not documented'} → {nodeName(c.destNodeId) ?? c.destNote ?? 'Not documented'}</td>
                      <td>{c.placement}</td><td>{c.owner}</td>
                      <td><CableStatusBadge s={c.status} /></td><td><RecordBadge r={c.record} /></td>
                      <td>{cap.available} free<span className="sub">{cap.unrecorded} not recorded</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {adding && <AddCable onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddCable({ onClose }: { onClose: () => void }) {
  const { data } = useSession();
  const act = useFiberActions();
  const [v, setV] = useState({ name: '', count: '48', manufacturer: '', model: '', cableType: 'Loose tube, gel-free', placement: PLACEMENTS[1] as Cable['placement'], owner: '', projectId: '', origin: '', dest: '', length: '', status: 'planned' as Cable['status'] });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof v, val: string) => setV((s) => ({ ...s, [k]: val }));
  const save = () => {
    const name = v.name.trim().toUpperCase();
    if (!name) return setErr('Enter a cable ID.');
    if (data.fiber.cables.some((c) => c.name.toUpperCase() === name)) return setErr('That cable ID already exists.');
    const count = Number(v.count);
    if (!Number.isInteger(count) || count < 1 || count > 864) return setErr('Fiber count must be a whole number from 1 to 864.');
    if (!v.manufacturer.trim()) return setErr('Enter the manufacturer (use “Unknown” if not known).');
    act.addCable({ name, fiberCount: count, manufacturer: v.manufacturer.trim(), model: v.model.trim() || 'Not recorded', cableType: v.cableType, placement: v.placement, owner: v.owner.trim() || 'Not recorded', status: v.status, projectId: v.projectId || undefined, originNodeId: v.origin || undefined, destNodeId: v.dest || undefined, lengthFt: v.length ? Number(v.length) : undefined });
    onClose();
  };
  return (
    <Modal title="Add cable" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Add cable</Button></>}>
      <p className="note">New cables start as <strong>Incomplete</strong>. Verify them on the cable page after checking the reel tag or field records. This session has no backend, so new records are lost on reload.</p>
      <div className="form__grid">
        <Field label="Cable ID *" error={err}><input className="input" autoFocus value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="FC-XX-000-01" /></Field>
        <Field label="Fiber count *"><input className="input" list="fiber-counts" inputMode="numeric" value={v.count} onChange={(e) => set('count', e.target.value)} /><datalist id="fiber-counts">{COUNTS.map((c) => <option key={c} value={c} />)}</datalist></Field>
        <Field label="Manufacturer *"><input className="input" value={v.manufacturer} onChange={(e) => set('manufacturer', e.target.value)} /></Field>
        <Field label="Model / part no."><input className="input" value={v.model} onChange={(e) => set('model', e.target.value)} /></Field>
        <Field label="Cable type"><select className="select" value={v.cableType} onChange={(e) => set('cableType', e.target.value)}>{['Loose tube, gel-free', 'Rolled ribbon', 'Central tube', 'ADSS (all-dielectric self-supporting)', 'Armored', 'Microduct / blown'].map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label="Placement"><select className="select" value={v.placement} onChange={(e) => set('placement', e.target.value)}>{PLACEMENTS.map((p) => <option key={p}>{p}</option>)}</select></Field>
        <Field label="Owner"><input className="input" value={v.owner} onChange={(e) => set('owner', e.target.value)} /></Field>
        <Field label="Status"><select className="select" value={v.status} onChange={(e) => set('status', e.target.value)}>{Object.entries(CABLE_STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select></Field>
        <Field label="Project"><select className="select" value={v.projectId} onChange={(e) => set('projectId', e.target.value)}><option value="">None</option>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Length (ft)"><input className="input" inputMode="numeric" value={v.length} onChange={(e) => set('length', e.target.value)} /></Field>
        <Field label="Origin node"><select className="select" value={v.origin} onChange={(e) => set('origin', e.target.value)}><option value="">Not documented</option>{data.fiber.nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></Field>
        <Field label="Destination node"><select className="select" value={v.dest} onChange={(e) => set('dest', e.target.value)}><option value="">Not documented</option>{data.fiber.nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select></Field>
      </div>
    </Modal>
  );
}
