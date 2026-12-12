import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useSession } from '@/core/company/SessionProvider';
import { useFinanceActions } from '@/core/finance/actions';
import { projectFinance, projectFinances, sum } from '@/core/finance/logic';
import type { Billing } from '@/core/finance/types';
import { formatDate, todayIso } from '@/core/format';
import { Money } from './shared';

export function Revenue() {
  const { data } = useSession();
  const a = useFinanceActions();
  const [adding, setAdding] = useState(false);
  const rows = projectFinances(data);
  const bills = [...data.finance.billings].sort((x, y) => y.billedDate.localeCompare(x.billedDate));
  const pName = (id: string) => data.projects.find((p) => p.id === id)?.name ?? '—';
  return (
    <div className="stack">
      <div className="fb-stats">
        <div><strong><Money n={sum(rows.map((r) => r.billedUsd))} /></strong><span>Billed to date</span></div><div><strong><Money n={sum(rows.map((r) => r.paidUsd))} /></strong><span>Payments received</span></div>
        <div><strong><Money n={sum(rows.map((r) => r.receivableUsd))} /></strong><span>Outstanding receivables</span></div><div><strong><Money n={sum(rows.map((r) => r.retainageHeldUsd))} /></strong><span>Retainage held</span></div>
      </div>
      <p className="sub">Records your own project billings and payments received. It does not send invoices or collect payment. Receivable = billed amount − retainage − payments received. Earned = revised contract × reported progress; unbilled = earned − billed (negative means billed ahead of progress).</p>
      <Card title="By project" flush><div className="table-wrap"><table className="table"><thead><tr><th>Project</th><th>Revised contract</th><th>Earned</th><th>Billed</th><th>Paid</th><th>Retainage held</th><th>Receivable</th><th>Unbilled</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.project.id}><td>{r.project.name}</td><td><Money n={r.revisedContractUsd} /></td><td><Money n={r.earnedUsd} /></td><td><Money n={r.billedUsd} /></td><td><Money n={r.paidUsd} /></td><td><Money n={r.retainageHeldUsd} /></td><td><Money n={r.receivableUsd} /></td><td><Money n={r.unbilledUsd} neg /></td></tr>)}
      </tbody></table></div></Card>
      <Card title="Billings and payments" action={<Button variant="primary" onClick={() => setAdding(true)}>Record billing</Button>} flush>
        {bills.length === 0 ? <p className="empty" style={{ padding: 16 }}>No billings recorded.</p> : <div className="table-wrap"><table className="table"><thead><tr><th>Billing</th><th>Project</th><th>Gross</th><th>Retainage</th><th>Net due</th><th>Status</th><th /></tr></thead><tbody>
          {bills.map((b) => <tr key={b.id}><td><strong>{b.number}</strong><div className="sub">{b.description} · {formatDate(b.billedDate)}</div></td><td>{pName(b.projectId)}</td><td><Money n={b.grossUsd} /></td><td><Money n={b.retainageUsd} /></td><td><Money n={b.grossUsd - b.retainageUsd} /></td>
            <td>{b.status === 'paid' ? <Badge tone="success" dot>Paid {b.paidDate ? formatDate(b.paidDate) : ''}</Badge> : <Badge tone="warning" dot>Outstanding</Badge>}</td><td>{b.status === 'billed' && <Button size="sm" onClick={() => a.markPaid(b.id, todayIso())}>Mark paid today</Button>}</td></tr>)}
        </tbody></table></div>}
      </Card>
      {adding && <AddBilling onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddBilling({ onClose }: { onClose: () => void }) {
  const { data } = useSession();
  const { addBilling } = useFinanceActions();
  const [v, setV] = useState({ projectId: data.projects[0]?.id ?? '', kind: 'progress' as Billing['kind'], number: '', description: '', gross: '', date: todayIso() });
  const [err, setErr] = useState<Record<string, string>>({});
  const set = (k: keyof typeof v, x: string) => setV((s) => ({ ...s, [k]: x }));
  const pf = v.projectId ? projectFinance(data, data.finance, data.projects.find((p) => p.id === v.projectId)!) : null;
  const pct = data.finance.retainagePct[v.projectId] ?? 0;
  const gross = Number(v.gross);
  function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!v.number.trim()) er.number = 'Enter a billing number.';
    if (!(gross > 0)) er.gross = 'Enter an amount greater than zero.';
    if (v.kind === 'retainage_release' && pf && gross > pf.retainageHeldUsd + 0.005) er.gross = `Only ${Math.round(pf.retainageHeldUsd).toLocaleString('en-US')} USD of retainage is held.`;
    setErr(er); if (Object.keys(er).length) return;
    addBilling({ projectId: v.projectId, kind: v.kind, number: v.number.trim(), description: v.description.trim() || (v.kind === 'progress' ? 'Progress billing' : v.kind === 'final' ? 'Final billing' : 'Retainage release'), grossUsd: gross, retainageUsd: v.kind === 'progress' ? Math.round(gross * pct) / 100 : 0, billedDate: v.date, status: 'billed' });
    onClose();
  }
  return (
    <Modal title="Record billing" onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={(e) => submit(e as unknown as FormEvent)}>Record billing</Button></>}>
      <form className="form" onSubmit={submit}><div className="form__grid">
        <Field label="Project"><select value={v.projectId} onChange={(e) => set('projectId', e.target.value)}>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Type"><select value={v.kind} onChange={(e) => set('kind', e.target.value)}><option value="progress">Progress billing</option><option value="retainage_release">Retainage release</option><option value="final">Final billing</option></select></Field>
        <Field label="Billing number" error={err.number}><input value={v.number} onChange={(e) => set('number', e.target.value)} /></Field>
        <Field label="Date"><input type="date" value={v.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label="Gross amount (USD)" error={err.gross} hint={v.kind === 'progress' && gross > 0 ? `Retainage at ${pct}% = ${(Math.round(gross * pct) / 100).toLocaleString('en-US')} USD` : undefined}><input type="number" min="0" value={v.gross} onChange={(e) => set('gross', e.target.value)} /></Field>
        <Field label="Description (optional)"><input value={v.description} onChange={(e) => set('description', e.target.value)} /></Field>
      </div><button type="submit" hidden /></form>
    </Modal>
  );
}
