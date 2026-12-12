import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Badge, ProgressBar } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useSession } from '@/core/company/SessionProvider';
import { useFinanceActions } from '@/core/finance/actions';
import { fmtPct, projectFinance, projectFinances } from '@/core/finance/logic';
import type { CostCategory } from '@/core/finance/types';
import { EstTag, Money, num } from './shared';

export function Budgets() {
  const { data } = useSession();
  const a = useFinanceActions();
  const [sp, setSp] = useSearchParams();
  const ids = data.projects.map((p) => p.id);
  const id = ids.includes(sp.get('project') ?? '') ? sp.get('project')! : (projectFinances(data)[0]?.project.id ?? ids[0]);
  const [edit, setEdit] = useState<{ cat: CostCategory; val: string; err: string } | null>(null);
  if (!id) return <Card><p className="empty">No projects yet.</p></Card>;
  const pf = projectFinance(data, data.finance, data.projects.find((p) => p.id === id)!);
  const retain = data.finance.retainagePct[id] ?? 0;
  const over = pf.byCategory.filter((c) => c.overUsd > 0);
  return (
    <div className="stack">
      <div className="toolbar">
        <select aria-label="Project" value={id} onChange={(e) => setSp({ project: e.target.value })}>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <Link className="link" to={`/projects/${id}`}>Open project</Link>
      </div>
      <div className="fb-stats">
        <div><strong><Money n={pf.revisedBudgetUsd} /></strong><span>Budget incl. approved change orders ({`${Math.round(pf.approvedCoCostUsd).toLocaleString('en-US')} USD`} added)</span></div>
        <div><strong><Money n={pf.actualUsd} /></strong><span>Actual (approved)</span></div>
        <div><strong><Money n={pf.revisedBudgetUsd - pf.actualUsd} neg /></strong><span>Remaining budget</span></div>
        <div><strong><Money n={pf.eacUsd} /></strong><span>Projected final <EstTag /> ({pf.eacMethod === 'progress' ? `actual ÷ ${pf.project.progress}%` : 'budget, under 10% progress'})</span></div>
        <div><strong className={pf.projectedMarginPct < 0 ? 'text-danger' : undefined}>{fmtPct(pf.projectedMarginPct)}</strong><span>Projected margin <EstTag /></span></div>
      </div>
      {over.length > 0 && <p className="notice notice--warn" role="alert">Over budget: {over.map((c) => `${c.category} by ${Math.round(c.overUsd).toLocaleString('en-US')} USD`).join('; ')}.</p>}
      <Card title="Budget by category" subtitle="Remaining = budget − approved actual. Pending entries are shown separately and are not counted." flush>
        <div className="table-wrap"><table className="table"><thead><tr><th>Category</th><th>Budget</th><th>Actual</th><th>Pending</th><th>Remaining</th><th>Used</th><th /></tr></thead><tbody>
          {pf.byCategory.map((c) => { const used = c.budget > 0 ? (c.actual / c.budget) * 100 : c.actual > 0 ? 999 : 0; return (
            <tr key={c.category}><td><strong>{c.category}</strong></td><td><Money n={c.budget} /></td><td><Money n={c.actual} /></td><td>{c.pending ? <Money n={c.pending} /> : '—'}</td><td><Money n={c.remaining} neg /></td>
              <td style={{ minWidth: 120 }}>{c.budget > 0 ? <><ProgressBar value={Math.min(100, used)} tone={used > 100 ? 'danger' : used > 90 ? 'warning' : 'brand'} label={`${c.category} used`} /><span className="sub">{fmtPct(used)}</span></> : c.actual > 0 ? <Badge tone="danger">No budget</Badge> : '—'}</td>
              <td><Button size="sm" onClick={() => setEdit({ cat: c.category, val: String(c.budget), err: '' })}>Edit</Button></td></tr>); })}
        </tbody><tfoot><tr><th>Total</th><th><Money n={pf.baseBudgetUsd} /></th><th><Money n={pf.actualUsd} /></th><th><Money n={pf.pendingUsd} /></th><th><Money n={pf.baseBudgetUsd - pf.actualUsd} neg /></th><th /><th /></tr></tfoot></table></div>
      </Card>
      <Card title="Contract" subtitle="Revenue assumptions for margin calculations.">
        <dl className="facts"><div><dt>Original contract</dt><dd><Money n={pf.contractUsd} /></dd></div><div><dt>Approved change orders</dt><dd><Money n={pf.approvedCoPriceUsd} /></dd></div><div><dt>Revised contract</dt><dd><Money n={pf.revisedContractUsd} /></dd></div>
          <div><dt>Retainage</dt><dd><input aria-label="Retainage percent" type="number" min="0" max="20" step="0.5" value={retain} onChange={(e) => { const n = num(e.target.value); if (n <= 20) a.setRetainage(id, n); }} style={{ width: 70 }} /> %</dd></div></dl>
      </Card>
      {edit && <Modal title={`${edit.cat} budget`} onClose={() => setEdit(null)} footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={() => { const n = num(edit.val); if (Number.isNaN(n)) return setEdit({ ...edit, err: 'Enter an amount of 0 or more.' }); a.setBudget({ projectId: id, category: edit.cat, amountUsd: n }); setEdit(null); }}>Save budget</Button></>}>
        <Field label="Budget (USD)" error={edit.err}><input type="number" min="0" value={edit.val} onChange={(e) => setEdit({ ...edit, val: e.target.value, err: '' })} /></Field></Modal>}
    </div>
  );
}
