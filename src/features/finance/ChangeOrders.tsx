import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useSession } from '@/core/company/SessionProvider';
import { useFinanceActions } from '@/core/finance/actions';
import { sum } from '@/core/finance/logic';
import type { ChangeOrderStatus } from '@/core/finance/types';
import { EstTag, Money } from './shared';

const TONE: Record<ChangeOrderStatus, 'neutral' | 'warning' | 'success' | 'danger'> = { draft: 'neutral', submitted: 'warning', approved: 'success', rejected: 'danger' };

export function ChangeOrders() {
  const { data, can } = useSession();
  const a = useFinanceActions();
  const [adding, setAdding] = useState(false); const [st, setSt] = useState('');
  const rows = data.finance.changeOrders.filter((c) => !st || c.status === st);
  const decide = can('approvals.decide');
  const pName = (id: string) => data.projects.find((p) => p.id === id)?.name ?? '—';
  const all = data.finance.changeOrders;
  return (
    <div className="stack">
      <div className="toolbar"><select aria-label="Status" value={st} onChange={(e) => setSt(e.target.value)}><option value="">All statuses</option>{(['draft', 'submitted', 'approved', 'rejected'] as const).map((s) => <option key={s} value={s}>{s}</option>)}</select><Button variant="primary" onClick={() => setAdding(true)}>New change order</Button></div>
      <div className="fb-stats"><div><strong><Money n={sum(all.filter((c) => c.status === 'approved').map((c) => c.priceUsd))} /></strong><span>Approved price added</span></div><div><strong><Money n={sum(all.filter((c) => c.status === 'submitted').map((c) => c.priceUsd))} /></strong><span>Awaiting customer decision</span></div><div><strong>{sum(all.filter((c) => c.status === 'approved').map((c) => c.days))}</strong><span>Approved days added</span></div></div>
      <p className="sub">Estimated cost is an <EstTag /> by your team. Only approved change orders change the contract value and budget; actual costs are recorded separately under Job costs.</p>
      {rows.length === 0 && <Card><p className="empty">No change orders.</p></Card>}
      {rows.map((c) => (
        <Card key={c.id} title={`${c.code} · ${c.title}`} subtitle={<><Link className="link" to={`/projects/${c.projectId}`}>{pName(c.projectId)}</Link> · {c.reason}</>} action={<Badge tone={TONE[c.status]} dot>{c.status}</Badge>}>
          <p>{c.description}</p>
          <dl className="facts"><div><dt>Estimated cost</dt><dd><Money n={c.costUsd} /></dd></div><div><dt>Price to customer</dt><dd><Money n={c.priceUsd} /></dd></div><div><dt>Estimated margin</dt><dd><Money n={c.priceUsd - c.costUsd} /></dd></div><div><dt>Schedule impact</dt><dd>{c.days} day{c.days === 1 ? '' : 's'}</dd></div><div><dt>Documents</dt><dd>{c.documents.join(', ') || 'None attached'}</dd></div>{c.decidedBy && <div><dt>Decided by</dt><dd>{c.decidedBy}</dd></div>}</dl>
          <div className="toolbar">
            {c.status === 'draft' && <Button size="sm" variant="primary" onClick={() => a.setChangeOrder(c.id, 'submitted')}>Mark submitted to customer</Button>}
            {c.status === 'submitted' && decide && <><Button size="sm" variant="primary" onClick={() => a.setChangeOrder(c.id, 'approved')}>Record approval</Button><Button size="sm" onClick={() => a.setChangeOrder(c.id, 'rejected')}>Record rejection</Button></>}
            {(c.status === 'draft' || c.status === 'submitted') && <label className="btn btn--secondary btn--sm">Attach document<input type="file" hidden onChange={(e) => { const n = e.target.files?.[0]?.name; if (n) a.attachDocument(c.id, n); e.target.value = ''; }} /></label>}
          </div>
        </Card>))}
      {adding && <NewCO onClose={() => setAdding(false)} />}
    </div>
  );
}

function NewCO({ onClose }: { onClose: () => void }) {
  const { data } = useSession();
  const { addChangeOrder } = useFinanceActions();
  const [v, setV] = useState({ projectId: data.projects[0]?.id ?? '', title: '', description: '', reason: 'Customer request', costUsd: '', priceUsd: '', days: '0' });
  const [err, setErr] = useState<Record<string, string>>({});
  const set = (k: keyof typeof v, x: string) => setV((s) => ({ ...s, [k]: x }));
  function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!v.title.trim()) er.title = 'Enter a title.'; if (!v.description.trim()) er.description = 'Describe the change.';
    if (!(Number(v.costUsd) >= 0) || v.costUsd === '') er.costUsd = 'Enter the estimated cost.'; if (!(Number(v.priceUsd) >= 0) || v.priceUsd === '') er.priceUsd = 'Enter the price to the customer.';
    if (!(Number(v.days) >= 0)) er.days = 'Days cannot be negative.';
    setErr(er); if (Object.keys(er).length) return;
    addChangeOrder({ projectId: v.projectId, title: v.title.trim(), description: v.description.trim(), reason: v.reason, costUsd: Number(v.costUsd), priceUsd: Number(v.priceUsd), days: Number(v.days), documents: [] });
    onClose();
  }
  return (
    <Modal title="New change order" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={(e) => submit(e as unknown as FormEvent)}>Create draft</Button></>}>
      <form className="form" onSubmit={submit}><div className="form__grid">
        <Field label="Project"><select value={v.projectId} onChange={(e) => set('projectId', e.target.value)}>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Reason"><select value={v.reason} onChange={(e) => set('reason', e.target.value)}>{['Customer request', 'Unforeseen subsurface condition', 'Municipal requirement', 'Design change', 'Third-party delay', 'Other'].map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field label="Title" error={err.title} wide><input value={v.title} onChange={(e) => set('title', e.target.value)} /></Field>
        <Field label="Description" error={err.description} wide><input value={v.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <Field label="Estimated cost (USD)" error={err.costUsd}><input type="number" min="0" value={v.costUsd} onChange={(e) => set('costUsd', e.target.value)} /></Field>
        <Field label="Price to customer (USD)" error={err.priceUsd}><input type="number" min="0" value={v.priceUsd} onChange={(e) => set('priceUsd', e.target.value)} /></Field>
        <Field label="Schedule impact (days)" error={err.days}><input type="number" min="0" value={v.days} onChange={(e) => set('days', e.target.value)} /></Field>
      </div><button type="submit" hidden /></form>
    </Modal>
  );
}
