import { describe, expect, it } from 'vitest';
import { emptyFinance } from '@/core/finance/types';
import type { DashboardData, Project } from '@/core/data/types';
import { backlogUsd, monthlyPerformance, receivablesUsd } from './metrics';

const proj = (id: string, contract: number, stage: Project['stage'] = 'in_progress') => ({ id, contractValueUsd: contract, stage }) as Project;
const data = (over: Partial<DashboardData>) => ({ projects: [], finance: emptyFinance(), ...over }) as unknown as DashboardData;

describe('dashboard metrics', () => {
  const finance = {
    ...emptyFinance(),
    changeOrders: [{ projectId: 'a', status: 'approved', priceUsd: 10_000 }, { projectId: 'a', status: 'submitted', priceUsd: 99_999 }],
    billings: [
      { projectId: 'a', grossUsd: 30_000, retainageUsd: 3_000, status: 'billed', billedDate: '2026-11-20', kind: 'progress' },
      { projectId: 'a', grossUsd: 20_000, retainageUsd: 2_000, status: 'paid', billedDate: '2026-10-05', kind: 'progress' },
    ],
    costs: [
      { projectId: 'a', amountUsd: 5_000, status: 'approved', date: '2026-11-02' },
      { projectId: 'a', amountUsd: 7_000, status: 'pending', date: '2026-11-03' },
    ],
  } as unknown as DashboardData['finance'];
  const d = data({ projects: [proj('a', 100_000), proj('b', 50_000, 'completed')], finance });

  it('backlog = revised contract - billed, open projects only, approved COs only', () => expect(backlogUsd(d)).toBe(100_000 + 10_000 - 50_000));
  it('receivables = unpaid billed net of retainage', () => expect(receivablesUsd(d)).toBe(27_000));
  it('performance buckets by month and ignores unapproved cost', () => {
    const rows = monthlyPerformance(d, new Date(2026, 11, 12));
    expect(rows).toHaveLength(6);
    expect(rows.at(-2)).toEqual({ month: 'Nov', billedUsd: 30_000, costUsd: 5_000 });
    expect(rows.at(-3)).toEqual({ month: 'Oct', billedUsd: 20_000, costUsd: 0 });
  });
  it('empty company shows zeros, not sample figures', () => {
    expect(backlogUsd(data({}))).toBe(0);
    expect(monthlyPerformance(data({})).every((r) => r.billedUsd === 0 && r.costUsd === 0)).toBe(true);
  });
});
