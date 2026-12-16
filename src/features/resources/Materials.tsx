import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useSession } from '@/core/company/SessionProvider';
import { useResourceActions } from '@/core/resources/actions';
import { allocated, available, lowStock, pendingQty } from '@/core/resources/logic';
import { MATERIAL_CATEGORIES, type MaterialRequest } from '@/core/resources/types';
import { formatDate, todayIso, addDays } from '@/core/format';

export function MaterialsPage() {
  const { data, can } = useSession();
  const a = useResourceActions();
  const r = data.resources; const manage = can('projects.manage');
  const [q, setQ] = useState(''); const [cat, setCat] = useState(''); const [low, setLow] = useState(false);
  const [add, setAdd] = useState(false); const [req, setReq] = useState<string | null>(null);
  const [f, setF] = useState({ sku: '', name: '', category: MATERIAL_CATEGORIES[0] as string, unit: 'ft', onHand: '', reorderPoint: '', location: '' }); const [err, setErr] = useState('');
  const rows = r.materials.filter((m) => (!cat || m.category === cat) && (!low || lowStock(m)) && `${m.sku} ${m.name}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack">
      <div className="toolbar">
        <input className="input toolbar__grow" type="search" aria-label="Search materials" placeholder="Search SKU or name…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select" aria-label="Filter by category" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{MATERIAL_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <label className="consent"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /><span>Low stock only</span></label>
        {manage && <Button variant="primary" onClick={() => setAdd(true)}>Add material</Button>}
      </div>
      <Card flush>{rows.length === 0 ? <p className="empty">No materials match.</p> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Material</th><th>On hand</th><th>Allocated</th><th>Available</th><th>Reorder at</th><th /></tr></thead><tbody>
          {rows.map((m) => <tr key={m.id}><td><strong>{m.name}</strong><div className="sub">{m.sku} · {m.location}</div></td>
            <td>{m.onHand.toLocaleString()} {m.unit} {lowStock(m) && <Badge tone="warning">Low</Badge>}</td><td>{allocated(m).toLocaleString()}</td>
            <td className={available(m) < 0 ? 'text-danger' : undefined}>{available(m).toLocaleString()}</td><td>{m.reorderPoint.toLocaleString()}{pendingQty(r, m.id) > 0 && <div className="sub">{pendingQty(r, m.id).toLocaleString()} requested</div>}</td>
            <td><Button size="sm" onClick={() => setReq(m.id)}>Request</Button></td></tr>)}
        </tbody></table></div>)}</Card>
      <p className="sub">Available = on hand − allocated to projects. Purchasing and supplier ordering are not connected; requests are internal approvals only.</p>
      {add && <Modal title="Add material" onClose={() => setAdd(false)} footer={<><Button variant="ghost" onClick={() => setAdd(false)}>Cancel</Button><Button variant="primary" onClick={() => { if (!f.sku.trim() || !f.name.trim() || !f.unit.trim()) return setErr('Enter a SKU, name and unit.'); a.addMaterial({ sku: f.sku.trim(), name: f.name.trim(), category: f.category, unit: f.unit.trim(), onHand: Number(f.onHand) || 0, reorderPoint: Number(f.reorderPoint) || 0, location: f.location }); setAdd(false); }}>Add material</Button></>}>
        <div className="form"><div className="form__grid">
          <Field label="SKU"><input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} /></Field><Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Category"><select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{MATERIAL_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field><Field label="Unit (ft, ea…)"><input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field>
          <Field label="On hand"><input type="number" min="0" value={f.onHand} onChange={(e) => setF({ ...f, onHand: e.target.value })} /></Field><Field label="Reorder point"><input type="number" min="0" value={f.reorderPoint} onChange={(e) => setF({ ...f, reorderPoint: e.target.value })} /></Field>
          <Field label="Location"><input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field></div>{err && <p className="field__error" role="alert">{err}</p>}</div></Modal>}
      {req && <RequestForm materialId={req} onClose={() => setReq(null)} />}
    </div>
  );
}

function RequestForm({ materialId, onClose }: { materialId: string; onClose: () => void }) {
  const { data } = useSession();
  const { requestMaterial } = useResourceActions();
  const m = data.resources.materials.find((x) => x.id === materialId)!;
  const [qty, setQty] = useState(''); const [project, setProject] = useState(data.projects[0]?.id ?? ''); const [by, setBy] = useState(addDays(todayIso(), 7)); const [reason, setReason] = useState(''); const [err, setErr] = useState('');
  return (
    <Modal title={`Request ${m.name}`} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => { const n = Number(qty); if (!(n > 0)) return setErr('Enter a quantity greater than zero.'); if (!project) return setErr('Choose a project.'); requestMaterial({ materialId, qty: n, projectId: project, neededBy: by, reason: reason || undefined } as Pick<MaterialRequest, 'materialId' | 'qty' | 'projectId' | 'neededBy' | 'reason'>); onClose(); }}>Submit request</Button></>}>
      <div className="form"><div className="form__grid">
        <Field label={`Quantity (${m.unit})`} error={err}><input type="number" min="0" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        <Field label="Needed by"><input type="date" value={by} onChange={(e) => setBy(e.target.value)} /></Field>
        <Field label="Project"><select value={project} onChange={(e) => setProject(e.target.value)}>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Reason (optional)"><input value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div></div>
    </Modal>
  );
}

export function RequestsPage() {
  const { data, can } = useSession();
  const { decideRequest, fulfillRequest } = useResourceActions();
  const r = data.resources; const approve = can('approvals.decide');
  const [msg, setMsg] = useState('');
  const tone = { requested: 'info', approved: 'success', declined: 'danger', fulfilled: 'neutral' } as const;
  return (
    <div className="stack">
      {msg && <p className="notice" role="alert">{msg}</p>}
      <Card flush>{r.requests.length === 0 ? <p className="empty">No material requests. Create one from the Materials tab.</p> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Request</th><th>Project</th><th>Needed by</th><th>Status</th><th /></tr></thead><tbody>
          {r.requests.map((q) => { const m = r.materials.find((x) => x.id === q.materialId); return (
            <tr key={q.id}><td><strong>{q.qty.toLocaleString()} {m?.unit} {m?.name}</strong><div className="sub">By {q.requestedBy}{q.reason ? ` · ${q.reason}` : ''}</div></td><td>{data.projects.find((p) => p.id === q.projectId)?.name}</td><td>{formatDate(q.neededBy)}</td>
              <td><Badge tone={tone[q.status]} dot>{q.status}</Badge>{q.decidedBy && <div className="sub">by {q.decidedBy}</div>}</td>
              <td>{approve && q.status === 'requested' && <><Button size="sm" variant="primary" onClick={() => decideRequest(q.id, 'approved')}>Approve</Button> <Button size="sm" onClick={() => decideRequest(q.id, 'declined')}>Decline</Button></>}
                {approve && q.status === 'approved' && <Button size="sm" onClick={() => setMsg(fulfillRequest(q.id) ?? '')}>Issue from stock</Button>}</td></tr>); })}
        </tbody></table></div>)}</Card>
    </div>
  );
}
