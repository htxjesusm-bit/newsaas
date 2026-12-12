import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useSession } from '@/core/company/SessionProvider';
import { useResourceActions } from '@/core/resources/actions';
import { crewName, serviceDue } from '@/core/resources/logic';
import { EQUIP_CATEGORIES, type Equipment as Eq, type EquipStatus, type Vehicle } from '@/core/resources/types';
import { formatDate, todayIso } from '@/core/format';

const ES: Record<EquipStatus, { label: string; tone: 'success' | 'info' | 'warning' | 'danger' }> = { available: { label: 'Available', tone: 'success' }, assigned: { label: 'Assigned', tone: 'info' }, maintenance: { label: 'In maintenance', tone: 'warning' }, out_of_service: { label: 'Out of service', tone: 'danger' } };

export function EquipmentPage() {
  const { data, can } = useSession();
  const a = useResourceActions();
  const r = data.resources;
  const [q, setQ] = useState(''); const [st, setSt] = useState('');
  const [add, setAdd] = useState(false); const [sel, setSel] = useState<string | null>(null);
  const manage = can('projects.manage');
  const rows = r.equipment.filter((e) => (!st || e.status === st) && `${e.code} ${e.name} ${e.category}`.toLowerCase().includes(q.toLowerCase()));
  const item = r.equipment.find((e) => e.id === sel);
  return (
    <div className="stack">
      <div className="toolbar">
        <input type="search" aria-label="Search equipment" placeholder="Search equipment…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Filter by status" value={st} onChange={(e) => setSt(e.target.value)}><option value="">All statuses</option>{Object.entries(ES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        {manage && <Button variant="primary" onClick={() => setAdd(true)}>Add equipment</Button>}
      </div>
      <Card flush>{rows.length === 0 ? <p className="empty">No equipment matches.</p> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Equipment</th><th>Category</th><th>Status</th><th>Assigned to</th><th>Next service</th></tr></thead><tbody>
          {rows.map((e) => <tr key={e.id}><td><button className="link-btn" onClick={() => setSel(e.id)}>{e.code} · {e.name}</button><div className="sub">{e.ownership} · {e.location}</div></td><td>{e.category}</td><td><Badge tone={ES[e.status].tone} dot>{ES[e.status].label}</Badge></td><td>{crewName(r, e.crewId)}</td>
            <td>{e.nextServiceDue ? <>{formatDate(e.nextServiceDue)} {serviceDue(e) && <Badge tone="warning">Due</Badge>}</> : '—'}</td></tr>)}
        </tbody></table></div>)}</Card>
      {add && <AddEquipment onClose={() => setAdd(false)} />}
      {item && <EquipDetail e={item} onClose={() => setSel(null)} manage={manage} update={a.updateEquipment} />}
    </div>
  );
}

function AddEquipment({ onClose }: { onClose: () => void }) {
  const { addEquipment } = useResourceActions();
  const [f, setF] = useState({ code: '', name: '', category: EQUIP_CATEGORIES[0] as string, ownership: 'owned' as Eq['ownership'], location: '', nextServiceDue: '' });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }));
  function submit(e: FormEvent) { e.preventDefault(); if (!f.code.trim() || !f.name.trim()) return setErr('Enter an asset code and a name.'); addEquipment({ ...f, code: f.code.trim(), name: f.name.trim(), condition: 'good', status: 'available', nextServiceDue: f.nextServiceDue || undefined }); onClose(); }
  return (
    <Modal title="Add equipment" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={(e) => submit(e as unknown as FormEvent)}>Add equipment</Button></>}>
      <form className="form" onSubmit={submit}><div className="form__grid">
        <Field label="Asset code"><input value={f.code} onChange={(e) => set('code', e.target.value)} /></Field>
        <Field label="Name"><input value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Category"><select value={f.category} onChange={(e) => set('category', e.target.value)}>{EQUIP_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Ownership"><select value={f.ownership} onChange={(e) => set('ownership', e.target.value)}><option value="owned">Owned</option><option value="leased">Leased</option><option value="rented">Rented</option></select></Field>
        <Field label="Location"><input value={f.location} onChange={(e) => set('location', e.target.value)} /></Field>
        <Field label="Next service due"><input type="date" value={f.nextServiceDue} onChange={(e) => set('nextServiceDue', e.target.value)} /></Field>
      </div>{err && <p className="field__error" role="alert">{err}</p>}<button type="submit" hidden /></form>
    </Modal>
  );
}

function EquipDetail({ e, onClose, manage, update }: { e: Eq; onClose: () => void; manage: boolean; update: (id: string, p: Partial<Eq>, note?: string) => void }) {
  const { data } = useSession();
  const [note, setNote] = useState(''); const [next, setNext] = useState('');
  return (
    <Modal title={`${e.code} · ${e.name}`} onClose={onClose}>
      <dl className="facts"><div><dt>Category</dt><dd>{e.category}</dd></div><div><dt>Condition</dt><dd>{e.condition}</dd></div><div><dt>Location</dt><dd>{e.location || '—'}</dd></div><div><dt>Last inspection</dt><dd>{e.lastInspection ? formatDate(e.lastInspection) : '—'}</dd></div></dl>
      {manage && <div className="form__grid">
        <Field label="Status"><select value={e.status} onChange={(ev) => update(e.id, { status: ev.target.value as EquipStatus, ...(ev.target.value !== 'assigned' ? { crewId: undefined, projectId: undefined } : {}) }, `Status changed to ${ES[ev.target.value as EquipStatus].label}.`)}>{Object.entries(ES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
        {e.status === 'assigned' && <Field label="Crew"><select value={e.crewId ?? ''} onChange={(ev) => update(e.id, { crewId: ev.target.value || undefined }, 'Crew assignment changed.')}><option value="">None</option>{data.resources.crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
        {e.status === 'assigned' && <Field label="Project"><select value={e.projectId ?? ''} onChange={(ev) => update(e.id, { projectId: ev.target.value || undefined }, 'Project assignment changed.')}><option value="">None</option>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
      </div>}
      <h3 className="sub-heading">Maintenance history</h3>
      <ul className="list">{e.history.map((h) => <li key={h.id} className="list__item"><div>{h.text}<div className="sub">{formatDate(h.date)} · {h.by}</div></div></li>)}</ul>
      {manage && <form className="form" onSubmit={(ev) => { ev.preventDefault(); if (!note.trim()) return; update(e.id, { lastInspection: todayIso(), ...(next ? { nextServiceDue: next } : {}) }, note.trim()); setNote(''); setNext(''); }}>
        <div className="form__grid"><Field label="Log service or inspection"><input value={note} onChange={(x) => setNote(x.target.value)} /></Field><Field label="Next service due"><input type="date" value={next} onChange={(x) => setNext(x.target.value)} /></Field></div><div><Button type="submit">Add record</Button></div></form>}
    </Modal>
  );
}

export function FleetPage() {
  const { data, can } = useSession();
  const { addVehicle, updateVehicle } = useResourceActions();
  const r = data.resources; const manage = can('projects.manage');
  const [add, setAdd] = useState(false);
  const [f, setF] = useState({ unit: '', description: '', plate: '', mileage: '' }); const [err, setErr] = useState('');
  const [note, setNote] = useState<Record<string, string>>({});
  return (
    <div className="stack">
      <div className="toolbar">{manage && <Button variant="primary" onClick={() => setAdd(true)}>Add vehicle</Button>}</div>
      <Card flush>{r.vehicles.length === 0 ? <p className="empty">No vehicles yet.</p> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Vehicle</th><th>Status</th><th>Mileage</th><th>Next service</th><th>Log</th></tr></thead><tbody>
          {r.vehicles.map((v: Vehicle) => <tr key={v.id}><td><strong>{v.unit}</strong> {v.description}<div className="sub">{v.plate} · {crewName(r, v.crewId)}</div></td>
            <td>{manage ? <select aria-label={`Status of ${v.unit}`} value={v.status} onChange={(e) => updateVehicle(v.id, { status: e.target.value as Vehicle['status'] }, `Status changed to ${e.target.value}.`)}><option value="available">Available</option><option value="assigned">Assigned</option><option value="maintenance">Maintenance</option></select> : v.status}</td>
            <td>{v.mileage.toLocaleString()} mi</td><td>{v.nextServiceDue ? formatDate(v.nextServiceDue) : '—'}{v.nextServiceMiles ? <div className="sub">or {v.nextServiceMiles.toLocaleString()} mi</div> : null}</td>
            <td>{manage ? <form onSubmit={(e) => { e.preventDefault(); const t = note[v.id]?.trim(); if (t) { updateVehicle(v.id, { lastInspection: todayIso() }, t); setNote({ ...note, [v.id]: '' }); } }}><input aria-label={`Log for ${v.unit}`} placeholder="Service note" value={note[v.id] ?? ''} onChange={(e) => setNote({ ...note, [v.id]: e.target.value })} /></form> : v.history[0]?.text}<div className="sub">{v.history[0]?.text}</div></td></tr>)}
        </tbody></table></div>)}</Card>
      {add && <Modal title="Add vehicle" onClose={() => setAdd(false)} footer={<><Button variant="ghost" onClick={() => setAdd(false)}>Cancel</Button><Button variant="primary" onClick={() => { if (!f.unit.trim() || !f.description.trim()) return setErr('Enter a unit number and description.'); addVehicle({ unit: f.unit.trim(), description: f.description.trim(), plate: f.plate, mileage: Number(f.mileage) || 0, status: 'available' }); setAdd(false); setF({ unit: '', description: '', plate: '', mileage: '' }); }}>Add vehicle</Button></>}>
        <div className="form"><div className="form__grid">
          <Field label="Unit number"><input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field><Field label="Description"><input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Field label="License plate"><input value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value })} /></Field><Field label="Mileage"><input type="number" min="0" value={f.mileage} onChange={(e) => setF({ ...f, mileage: e.target.value })} /></Field></div>{err && <p className="field__error" role="alert">{err}</p>}</div></Modal>}
      <p className="sub">GPS tracking and telematics are not connected.</p>
    </div>
  );
}
