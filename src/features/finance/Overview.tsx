import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/Badge';
import { useSession } from '@/core/company/SessionProvider';
import { financeAlerts, fmtPct, projectFinances, sum } from '@/core/finance/logic';
import { ActualTag, EstTag, Money } from './shared';

export function FinOverview() {
  const { data } = useSession();
  const rows = projectFinances(data);
  const alerts = financeAlerts(data);
  const t = {
    contract: sum(rows.map((r) => r.revisedContractUsd)), budget: sum(rows.map((r) => r.revisedBudgetUsd)), actual: sum(rows.map((r) => r.actualUsd)), eac: sum(rows.map((r) => r.eacUsd)),
    billed: sum(rows.map((r) => r.billedUsd)), recv: sum(rows.map((r) => r.receivableUsd)), ret: sum(rows.map((r) => r.retainageHeldUsd)), pend: sum(rows.map((r) => r.pendingUsd)), earned: sum(rows.map((r) => r.earnedUsd)),
  };
  if (rows.length === 0) return <Card><p className="empty">No budgets or costs yet. Add a budget under Budgets to start tracking a project.</p></Card>;
  const margin = t.contract > 0 ? ((t.contract - t.eac) / t.contract) * 100 : 0;
  return (
    <div className="stack">
      <div className="fb-stats">
        <div><strong><Money n={t.contract} /></strong><span>Contract value (with approved changes)</span></div>
        <div><strong><Money n={t.actual} /></strong><span>Actual cost, approved <ActualTag /></span></div>
        <div><strong><Money n={t.budget} /></strong><span>Budget</span></div>
        <div><strong><Money n={t.eac} /></strong><span>Projected final cost <EstTag /></span></div>
        <div><strong className={margin < 0 ? 'text-danger' : undefined}>{fmtPct(margin)}</strong><span>Projected margin <EstTag /></span></div>
        <div><strong><Money n={t.recv} /></strong><span>Outstanding receivables</span></div>
        <div><strong><Money n={t.ret} /></strong><span>Retainage held by customers</span></div>
        <div><strong><Money n={t.pend} /></strong><span>Costs awaiting approval</span></div>
      </div>
      <div className="grid--main">
        <Card title="Projects" subtitle="Actual cost is approved entries only. Projected final cost = actual ÷ progress (budget when progress is under 10%)." flush>
          <div className="table-wrap"><table className="table"><thead><tr><th>Project</th><th>Budget used</th><th>Actual</th><th>Projected final</th><th>Projected margin</th></tr></thead><tbody>
            {rows.map((r) => { const used = r.revisedBudgetUsd > 0 ? (r.actualUsd / r.revisedBudgetUsd) * 100 : 0; return (
              <tr key={r.project.id}><td><Link className="link" to={`/finance/budgets?project=${r.project.id}`}>{r.project.name}</Link><div className="sub">{r.project.progress}% complete</div></td>
                <td style={{ minWidth: 140 }}><ProgressBar value={Math.min(100, used)} tone={used > 100 ? 'danger' : used > r.project.progress + 15 ? 'warning' : 'brand'} label={`${r.project.name} budget used`} /><span className="sub">{fmtPct(used)}</span></td>
                <td><Money n={r.actualUsd} /></td><td><Money n={r.eacUsd} /></td><td className={r.projectedMarginPct < 0 ? 'text-danger' : undefined}>{fmtPct(r.projectedMarginPct)}</td></tr>); })}
          </tbody></table></div>
        </Card>
        <Card title="Needs attention">
          {alerts.length === 0 ? <p className="empty">No financial alerts.</p> : <ul className="list">{alerts.map((a) => <li key={a.id} className="list__item"><Badge tone={a.severity === 'high' ? 'danger' : a.severity === 'medium' ? 'warning' : 'neutral'}>{a.kind}</Badge><div className="list__grow"><Link className="link" to={a.to}>{a.title}</Link></div></li>)}</ul>}
        </Card>
      </div>
    </div>
  );
}
