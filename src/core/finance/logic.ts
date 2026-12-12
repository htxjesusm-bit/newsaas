import type { DashboardData, Project } from '@/core/data/types';
import { COST_CATEGORIES, type CostCategory, type Estimate, type FinanceData } from './types';

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const pct = (n: number, d: number) => (d > 0 ? (n / d) * 100 : 0);
export const fmtPct = (n: number) => `${n.toFixed(1)}%`;

/** Formulas used on every finance screen (documented on the Reports tab). All amounts are USD. */
export interface ProjectFinance {
  project: Project;
  contractUsd: number; approvedCoPriceUsd: number; revisedContractUsd: number;
  baseBudgetUsd: number; approvedCoCostUsd: number; revisedBudgetUsd: number;
  actualUsd: number; pendingUsd: number;
  byCategory: { category: CostCategory; budget: number; actual: number; pending: number; remaining: number; overUsd: number }[];
  /** Estimate at completion: actual / progress. Falls back to the budget under 10% progress. Not a recorded cost. */
  eacUsd: number; eacMethod: 'progress' | 'budget';
  earnedUsd: number; toDateProfitUsd: number; toDateMarginPct: number;
  projectedProfitUsd: number; projectedMarginPct: number; bidMarginPct: number;
  billedUsd: number; paidUsd: number; retainageHeldUsd: number; receivableUsd: number; unbilledUsd: number;
  laborHours: number; installedFt: number; costPerFt: number | null; ftPerLaborHr: number | null; reportedLaborHours: number;
}

export function projectFinance(d: DashboardData, f: FinanceData, p: Project): ProjectFinance {
  const costs = f.costs.filter((c) => c.projectId === p.id);
  const approved = costs.filter((c) => c.status === 'approved');
  const cos = f.changeOrders.filter((c) => c.projectId === p.id && c.status === 'approved');
  const approvedCoPriceUsd = sum(cos.map((c) => c.priceUsd)), approvedCoCostUsd = sum(cos.map((c) => c.costUsd));
  const baseBudgetUsd = sum(f.budgets.filter((b) => b.projectId === p.id).map((b) => b.amountUsd));
  const revisedContractUsd = p.contractValueUsd + approvedCoPriceUsd, revisedBudgetUsd = baseBudgetUsd + approvedCoCostUsd;
  const actualUsd = sum(approved.map((c) => c.amountUsd)), pendingUsd = sum(costs.filter((c) => c.status === 'pending').map((c) => c.amountUsd));
  const byCategory = COST_CATEGORIES.map((category) => {
    const budget = sum(f.budgets.filter((b) => b.projectId === p.id && b.category === category).map((b) => b.amountUsd));
    const actual = sum(approved.filter((c) => c.category === category).map((c) => c.amountUsd));
    const pending = sum(costs.filter((c) => c.status === 'pending' && c.category === category).map((c) => c.amountUsd));
    return { category, budget, actual, pending, remaining: budget - actual, overUsd: Math.max(0, actual - budget) };
  });
  const eacMethod = p.progress >= 10 ? 'progress' : 'budget';
  const eacUsd = eacMethod === 'progress' ? actualUsd / (p.progress / 100) : revisedBudgetUsd;
  const earnedUsd = revisedContractUsd * (p.progress / 100);
  const toDateProfitUsd = earnedUsd - actualUsd;
  const projectedProfitUsd = revisedContractUsd - eacUsd;
  const bills = f.billings.filter((b) => b.projectId === p.id);
  const billedUsd = sum(bills.map((b) => b.grossUsd));
  const paidUsd = sum(bills.filter((b) => b.status === 'paid').map((b) => b.grossUsd - b.retainageUsd));
  const retainageHeldUsd = sum(bills.filter((b) => b.kind === 'progress').map((b) => b.retainageUsd)) - sum(bills.filter((b) => b.kind === 'retainage_release').map((b) => b.grossUsd));
  const receivableUsd = sum(bills.filter((b) => b.status === 'billed').map((b) => b.grossUsd - b.retainageUsd));
  const reports = d.ops.reports.filter((r) => r.projectId === p.id && r.status === 'approved');
  const installedFt = sum(reports.map((r) => r.production.conduitFt)), reportedLaborHours = sum(reports.map((r) => r.production.laborHours));
  const laborHours = sum(approved.filter((c) => c.category === 'Labor').map((c) => c.hours ?? 0));
  return {
    project: p, contractUsd: p.contractValueUsd, approvedCoPriceUsd, revisedContractUsd, baseBudgetUsd, approvedCoCostUsd, revisedBudgetUsd, actualUsd, pendingUsd, byCategory,
    eacUsd, eacMethod, earnedUsd, toDateProfitUsd, toDateMarginPct: pct(toDateProfitUsd, earnedUsd), projectedProfitUsd, projectedMarginPct: pct(projectedProfitUsd, revisedContractUsd),
    bidMarginPct: pct(p.contractValueUsd - baseBudgetUsd, p.contractValueUsd), billedUsd, paidUsd, retainageHeldUsd, receivableUsd, unbilledUsd: earnedUsd - billedUsd,
    laborHours, installedFt, costPerFt: installedFt > 0 ? actualUsd / installedFt : null, ftPerLaborHr: reportedLaborHours > 0 && installedFt > 0 ? installedFt / reportedLaborHours : null, reportedLaborHours,
  };
}

export const projectFinances = (d: DashboardData) => d.projects.filter((p) => d.finance.budgets.some((b) => b.projectId === p.id) || d.finance.costs.some((c) => c.projectId === p.id)).map((p) => projectFinance(d, d.finance, p));

export function estimateTotals(e: Pick<Estimate, 'lines' | 'overheadPct' | 'contingencyPct' | 'profitPct'>, libraryHours: (id?: string) => number = () => 0) {
  const direct = sum(e.lines.map((l) => l.qty * l.unitCostUsd));
  const overhead = direct * (e.overheadPct / 100), contingency = direct * (e.contingencyPct / 100);
  const cost = direct + overhead + contingency, profit = cost * (e.profitPct / 100);
  const byCategory = COST_CATEGORIES.map((c) => ({ category: c, total: sum(e.lines.filter((l) => l.category === c).map((l) => l.qty * l.unitCostUsd)) })).filter((x) => x.total > 0);
  return { direct, overhead, contingency, cost, profit, price: cost + profit, byCategory, laborHours: sum(e.lines.map((l) => l.qty * libraryHours(l.libraryId))) };
}

export type AlertKind = 'Budget overrun' | 'Projected overrun' | 'Declining margin' | 'Unexpected expense' | 'Missing cost records' | 'Pending approval';
export interface FinanceAlert { id: string; kind: AlertKind; severity: 'high' | 'medium' | 'low'; projectId: string; title: string; detail: string; basis: string; to: string }

export function financeAlerts(d: DashboardData): FinanceAlert[] {
  const out: FinanceAlert[] = [];
  const f = d.finance;
  for (const pf of projectFinances(d)) {
    const p = pf.project, to = `/finance/budgets?project=${p.id}`;
    for (const c of pf.byCategory) if (c.overUsd > 0 && c.budget > 0) {
      const over = pct(c.overUsd, c.budget);
      out.push({ id: `over:${p.id}:${c.category}`, kind: 'Budget overrun', severity: over >= 10 ? 'high' : 'medium', projectId: p.id, title: `${p.name}: ${c.category} is over budget`, detail: `Approved actual cost exceeds budget by ${Math.round(c.overUsd).toLocaleString('en-US')} USD (${over.toFixed(1)}%).`, basis: `Rule: approved actual (${Math.round(c.actual)}) > budget (${Math.round(c.budget)}). High at 10% or more.`, to });
    }
    if (pf.revisedBudgetUsd > 0 && pf.eacUsd > pf.revisedBudgetUsd * 1.05) out.push({ id: `eac:${p.id}`, kind: 'Projected overrun', severity: pf.eacUsd > pf.revisedBudgetUsd * 1.15 ? 'high' : 'medium', projectId: p.id, title: `${p.name}: projected final cost exceeds budget`, detail: `Projected ${Math.round(pf.eacUsd).toLocaleString('en-US')} USD vs budget ${Math.round(pf.revisedBudgetUsd).toLocaleString('en-US')} USD.`, basis: `Projection (not recorded cost): actual ÷ progress = ${Math.round(pf.actualUsd)} ÷ ${p.progress}%. Flagged above 105% of budget, high above 115%.`, to });
    if (pf.eacMethod === 'progress' && pf.projectedMarginPct < pf.bidMarginPct - 5) out.push({ id: `margin:${p.id}`, kind: 'Declining margin', severity: pf.projectedMarginPct < 0 ? 'high' : 'medium', projectId: p.id, title: `${p.name}: margin is declining`, detail: `Projected margin ${pf.projectedMarginPct.toFixed(1)}% vs ${pf.bidMarginPct.toFixed(1)}% when budgeted.`, basis: 'Rule: projected margin is more than 5 points below the margin implied by the original budget.', to: `/finance/reports` });
    const catBudget = (cat: string) => pf.byCategory.find((c) => c.category === cat)?.budget ?? 0;
    for (const c of f.costs.filter((x) => x.projectId === p.id && x.status !== 'rejected')) {
      const b = catBudget(c.category);
      if (c.amountUsd >= 5000 && (b === 0 || c.amountUsd > b * 0.25)) out.push({ id: `unexpected:${c.id}`, kind: 'Unexpected expense', severity: 'medium', projectId: p.id, title: `${p.name}: large ${c.category.toLowerCase()} expense`, detail: `${c.description} (${c.vendor}) ${c.amountUsd.toLocaleString('en-US')} USD.`, basis: b === 0 ? 'Rule: entry of $5,000 or more in a category with no budget.' : 'Rule: single entry of $5,000 or more that is over 25% of its category budget.', to: '/finance/costs' });
    }
    if (p.stage === 'in_progress' && pf.actualUsd === 0 && pf.pendingUsd === 0) out.push({ id: `nocost:${p.id}`, kind: 'Missing cost records', severity: 'medium', projectId: p.id, title: `${p.name}: no costs recorded`, detail: 'The project is in progress but no cost entries exist.', basis: 'Rule: project stage is in progress and has no cost entries.', to: '/finance/costs' });
    if (pf.reportedLaborHours > 0 && pf.laborHours < pf.reportedLaborHours * 0.8) out.push({ id: `labor:${p.id}`, kind: 'Missing cost records', severity: 'medium', projectId: p.id, title: `${p.name}: labor hours reported but not costed`, detail: `Approved daily reports show ${pf.reportedLaborHours} labor hours; approved labor cost entries cover ${pf.laborHours}.`, basis: 'Rule: approved cost-entry labor hours are under 80% of hours on approved daily reports.', to: '/finance/costs' });
  }
  const pend = f.costs.filter((c) => c.status === 'pending');
  if (pend.length) out.push({ id: 'pending-costs', kind: 'Pending approval', severity: 'low', projectId: '', title: `${pend.length} cost entr${pend.length === 1 ? 'y' : 'ies'} awaiting approval`, detail: `${Math.round(sum(pend.map((c) => c.amountUsd))).toLocaleString('en-US')} USD is not yet counted in actual cost.`, basis: 'Rule: cost entry status is pending.', to: '/finance/costs' });
  return out.sort((a, b) => ({ high: 3, medium: 2, low: 1 })[b.severity] - ({ high: 3, medium: 2, low: 1 })[a.severity]);
}

