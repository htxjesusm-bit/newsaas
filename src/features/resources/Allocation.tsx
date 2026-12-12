import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useSession } from '@/core/company/SessionProvider';
import { useResourceActions } from '@/core/resources/actions';
import { crewName } from '@/core/resources/logic';

export function Allocation() {
  const { data, can } = useSession();
  const { allocateMaterial } = useResourceActions();
  const r = data.resources; const manage = can('projects.manage');
  const [val, setVal] = useState<Record<string, string>>({});
  if (data.projects.length === 0) return <Card><p className="empty">No projects yet.</p></Card>;
  return (
    <div className="stack">
      {data.projects.map((p) => {
        const wos = data.ops.workOrders.filter((w) => w.projectId === p.id);
        const crewIds = [...new Set([...r.shifts.filter((s) => s.projectId === p.id).map((s) => s.crewId), ...wos.map((w) => w.crewId).filter(Boolean) as string[]])];
        const eq = r.equipment.filter((e) => e.projectId === p.id);
        const mats = r.materials.filter((m) => (m.allocations[p.id] ?? 0) > 0);
        return (
          <Card key={p.id} title={<Link to={`/projects/${p.id}`} className="link">{p.name}</Link>} subtitle={`${wos.length} work order${wos.length === 1 ? '' : 's'}`}>
            <div className="form__grid">
              <div><h3 className="sub-heading">Crews</h3>{crewIds.length ? crewIds.map((id) => <div key={id}>{crewName(r, id)}</div>) : <p className="sub">None scheduled</p>}</div>
              <div><h3 className="sub-heading">Equipment</h3>{eq.length ? eq.map((e) => <div key={e.id}>{e.code} {e.name}</div>) : <p className="sub">None assigned</p>}</div>
              <div><h3 className="sub-heading">Vehicles</h3>{r.vehicles.filter((v) => v.crewId && crewIds.includes(v.crewId)).map((v) => <div key={v.id}>{v.unit} {v.description}</div>)}</div>
              <div><h3 className="sub-heading">Materials allocated</h3>
                {mats.length ? mats.map((m) => <div key={m.id}>{m.allocations[p.id].toLocaleString()} {m.unit} {m.name}</div>) : <p className="sub">None allocated</p>}
                {manage && <form className="toolbar" onSubmit={(e) => { e.preventDefault(); const id = val[`${p.id}:m`]; const n = Number(val[`${p.id}:q`]); if (id && n >= 0) { allocateMaterial(id, p.id, n); setVal({ ...val, [`${p.id}:q`]: '' }); } }}>
                  <select aria-label={`Material for ${p.name}`} value={val[`${p.id}:m`] ?? ''} onChange={(e) => setVal({ ...val, [`${p.id}:m`]: e.target.value })}><option value="">Material…</option>{r.materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
                  <input aria-label="Quantity to allocate" type="number" min="0" placeholder="Qty" value={val[`${p.id}:q`] ?? ''} onChange={(e) => setVal({ ...val, [`${p.id}:q`]: e.target.value })} />
                  <Button type="submit" size="sm">Set allocation</Button></form>}
              </div>
            </div>
          </Card>);
      })}
    </div>
  );
}
