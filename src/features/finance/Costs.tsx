import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useSession } from '@/core/company/SessionProvider';
import { useFinanceActions } from '@/core/finance/actions';
import { sum } from '@/core/finance/logic';
import { COST_CATEGORIES, type CostCategory } from '@/core/finance/types';
import { formatDate, todayIso } from '@/core/format';
import { ApprovalBadge, Money } from './shared';

export function Costs() {
  const { data, can } = useSession();
  const a = useFinanceActions();
  const f = data.finance;
  const [q, setQ] = useState(''); const [proj, setProj] = useState(''); const [cat, setCat] = useState(''); const [st, setSt] = useState('');
  const [adding, setAdding] = useState(false);
  const rows = f.costs.filter((c) => (!proj || c.projectId === proj) && (!cat || c.category === cat) && (!st || c.status === st) && `${c.description} ${c.vendor}`.toLowerCase().includes(q.toLowerCase())).sort((x, y) => y.date.localeCompare(x.date));
  const pName = (id: string) => data.projects.find((p) => p.id === id)?.name ?? '—';
  const decide = can('approvals.decide');
  const approved = rows.filter((c) => c.status === 'approved');
  const crewTotals = data.crews.map((c) => ({ id: c.id, name: c.crew, labor: sum(approved.filter((x) => x.crewId === c.id && x.category === 'Labor').map((x) => x.amountUsd)), hours: sum(approved.filter((x) => x.crewId === c.id && x.category === 'Labor').map((x) => x.hours ?? 0)), equip: sum(approved.filter((x) => x.crewId === c.id && x.category === 'Equipment').map((x) => x.amountUsd)) })).filter((c) => c.labor || c.equip);
  return (
    <div className="stack">
      <div className="toolbar">
        <input type="search" aria-label="Search costs" placeholder="Search description or vendor…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Project" value={proj} onChange={(e) => setProj(e.target.value)}><option value="">All projects</option>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{COST_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <select aria-label="Approval status" value={st} onChange={(e) => setSt(e.target.value)}><option value="">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select>
        <Button variant="primary" onClick={() => setAdding(true)}>Add cost</Button>
      </div>
      <div className="fb-stats"><div><strong><Money n={sum(approved.map((c) => c.amountUsd))} /></strong><span>Approved (filtered)</span></div><div><strong><Money n={sum(rows.filter((c) => c.status === 'pending').map((c) => c.amountUsd))} /></strong><span>Pending (filtered)</span></div><div><strong>{rows.length}</strong><span>Entries</span></div></div>
      <Card flush>{rows.length === 0 ? <p className="empty" style={{ padding: 16 }}>No cost entries match.</p> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Date</th><th>Cost</th><th>Project</th><th>Amount</th><th>Status</th><th /></tr></thead><tbody>
          {rows.map((c) => (
            <tr key={c.id}><td>{formatDate(c.date)}</td>
              <td><strong>{c.category}</strong>: {c.description}<div className="sub">{c.vendor}{c.hours ? ` · ${c.hours} h × $${c.rateUsd}/h` : ''}{c.receipt ? ` · receipt: ${c.receipt}` : ''}{c.workOrderId ? <> · <Link className="link" to={`/operations/work-orders/${c.workOrderId}`}>work order</Link></> : null}</div></td>
              <td>{pName(c.projectId)}</td><td><Money n={c.amountUsd} /></td><td><ApprovalBadge s={c.status} />{c.decidedBy && <div className="sub">by {c.decidedBy}</div>}</td>
              <td>{c.status === 'pending' && <>{decide && <><Button size="sm" variant="primary" onClick={() => a.decideCost(c.id, 'approved')}>Approve</Button> <Button size="sm" onClick={() => a.decideCost(c.id, 'rejected')}>Reject</Button> </>}<Button size="sm" variant="ghost" onClick={() => a.deleteCost(c.id)}>Delete</Button></>}</td></tr>))}
        </tbody></table></div>)}</Card>
      <Card title="Crew costs" subtitle="Approved labor and equipment entries linked to a crew (filtered as above)." flush>
        {crewTotals.length === 0 ? <p className="empty" style={{ padding: 16 }}>No crew-linked costs.</p> : <div className="table-wrap"><table className="table"><thead><tr><th>Crew</th><th>Labor hours</th><th>Labor cost</th><th>Equipment cost</th></tr></thead><tbody>{crewTotals.map((c) => <tr key={c.id}><td>{c.name}</td><td>{c.hours.toLocaleString()}</td><td><Money n={c.labor} /></td><td><Money n={c.equip} /></td></tr>)}</tbody></table></div>}
      </Card>
      {adding && <AddCost onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddCost({ onClose }: { onClose: () => void }) {
  const { data } = useSession();
  const { addCost } = useFinanceActions();
  const [v, setV] = useState({ projectId: data.projects[0]?.id ?? '', category: 'Materials' as CostCategory, date: todayIso(), description: '', vendor: '', amount: '', hours: '', rate: '', workOrderId: '', crewId: '', receipt: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const set = (k: keyof typeof v, x: string) => setV((s) => ({ ...s, [k]: x }));
  const labor = v.category === 'Labor';
  const amount = labor && v.hours && v.rate ? Number(v.hours) * Number(v.rate) : Number(v.amount);
  function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!v.projectId) er.projectId = 'Choose a project.';
    if (!v.description.trim()) er.description = 'Describe the cost.';
    if (!v.vendor.trim()) er.vendor = 'Enter a vendor or payee.';
    if (!v.date) er.date = 'Choose a date.';
    if (labor && (v.hours || v.rate) && !(Number(v.hours) > 0 && Number(v.rate) > 0)) er.hours = 'Enter both hours and rate above zero.';
    if (!(amount > 0)) er.amount = 'Enter an amount greater than zero.';
    setErr(er); if (Object.keys(er).length) return;
    addCost({ projectId: v.projectId, category: v.category, date: v.date, description: v.description.trim(), vendor: v.vendor.trim(), amountUsd: Math.round(amount * 100) / 100, hours: labor && v.hours ? Number(v.hours) : undefined, rateUsd: labor && v.rate ? Number(v.rate) : undefined, workOrderId: v.workOrderId || undefined, crewId: v.crewId || undefined, receipt: v.receipt || undefined });
    onClose();
  }
  const wos = data.ops.workOrders.filter((w) => w.projectId === v.projectId);
  return (
    <Modal title="Add cost" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={(e) => submit(e as unknown as FormEvent)}>Submit for approval</Button></>}>
      <form className="form" onSubmit={submit}><div className="form__grid">
        <Field label="Project" error={err.projectId}><select value={v.projectId} onChange={(e) => set('projectId', e.target.value)}>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Category"><select value={v.category} onChange={(e) => set('category', e.target.value)}>{COST_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Date" error={err.date}><input type="date" value={v.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label="Vendor / payee" error={err.vendor}><input value={v.vendor} onChange={(e) => set('vendor', e.target.value)} /></Field>
        <Field label="Description" error={err.description} wide><input value={v.description} onChange={(e) => set('description', e.target.value)} /></Field>
        {labor ? <><Field label="Hours" error={err.hours}><input type="number" min="0" step="0.25" value={v.hours} onChange={(e) => set('hours', e.target.value)} /></Field><Field label="Rate (USD per hour)"><input type="number" min="0" step="0.01" value={v.rate} onChange={(e) => set('rate', e.target.value)} /></Field></> : null}
        <Field label={labor && v.hours && v.rate ? 'Amount (hours × rate)' : 'Amount (USD)'} error={err.amount}><input type="number" min="0" step="0.01" value={labor && v.hours && v.rate ? String(amount) : v.amount} disabled={labor && !!v.hours && !!v.rate} onChange={(e) => set('amount', e.target.value)} /></Field>
        <Field label="Work order (optional)"><select value={v.workOrderId} onChange={(e) => set('workOrderId', e.target.value)}><option value="">None</option>{wos.map((w) => <option key={w.id} value={w.id}>{w.code} {w.title}</option>)}</select></Field>
        <Field label="Crew (optional)"><select value={v.crewId} onChange={(e) => set('crewId', e.target.value)}><option value="">None</option>{data.crews.map((c) => <option key={c.id} value={c.id}>{c.crew}</option>)}</select></Field>
        <Field label="Receipt (file name only)" hint="Receipt file storage is not implemented; only the name is kept."><input type="file" onChange={(e) => set('receipt', e.target.files?.[0]?.name ?? '')} /></Field>
      </div><button type="submit" hidden /></form>
    </Modal>
  );
}
