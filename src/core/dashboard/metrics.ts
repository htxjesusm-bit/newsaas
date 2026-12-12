import type { DashboardData, MonthlyPerformance } from '@/core/data/types';
import { sum } from '@/core/finance/logic';

/**
 * Company-level money figures, derived from records (never stored, never typed in).
 *  - Backlog: revised contract value (contract + approved change orders) minus amount billed, for projects not completed.
 *  - Receivables: billed invoices not yet paid, net of retainage held.
 *  - Performance: per calendar month, gross billed (by bill date) vs. approved costs (by cost date), last 6 months.
 */
export function backlogUsd(d: DashboardData): number {
  return sum(d.projects.filter((p) => !p.archivedAt && p.stage !== 'completed').map((p) => {
    const co = sum(d.finance.changeOrders.filter((c) => c.projectId === p.id && c.status === 'approved').map((c) => c.priceUsd));
    const billed = sum(d.finance.billings.filter((b) => b.projectId === p.id).map((b) => b.grossUsd));
    return Math.max(0, p.contractValueUsd + co - billed);
  }));
}

export function receivablesUsd(d: DashboardData): number {
  return sum(d.finance.billings.filter((b) => b.status === 'billed').map((b) => b.grossUsd - b.retainageUsd));
}

export function monthlyPerformance(d: DashboardData, now = new Date(), months = 6): MonthlyPerformance[] {
  const keys = Array.from({ length: months }, (_, i) => {
    const m = new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1);
    return { key: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`, label: m.toLocaleString('en-US', { month: 'short' }) };
  });
  return keys.map(({ key, label }) => ({
    month: label,
    billedUsd: sum(d.finance.billings.filter((b) => b.billedDate.startsWith(key)).map((b) => b.grossUsd)),
    costUsd: sum(d.finance.costs.filter((c) => c.status === 'approved' && c.date.startsWith(key)).map((c) => c.amountUsd)),
  }));
}
