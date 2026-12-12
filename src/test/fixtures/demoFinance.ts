import { COST_CATEGORIES, emptyFinance, type Billing, type ChangeOrder, type CostCategory, type CostEntry, type Estimate, type FinanceData, type LibraryItem } from '@/core/finance/types';
import { day } from './demoDates';

/**
 * SAMPLE finance data. Every amount below is invented for demonstration, generated from fixed rules
 * so the numbers are consistent. Unit costs are NOT market quotes.
 */
const SPLIT = [0.26, 0.11, 0.22, 0.08, 0.02, 0.06, 0.08, 0.02]; // share of contract budgeted per category (85% in total)
interface P { id: string; contract: number; progress: number; start: number; factor?: Partial<Record<CostCategory, number>>; costs: boolean }
const LS: P[] = [
  { id: 'p1', contract: 1_420_000, progress: 68, start: -60, costs: true }, { id: 'p2', contract: 2_150_000, progress: 41, start: -35, costs: true, factor: { Materials: 1.8 } },
  { id: 'p3', contract: 640_000, progress: 83, start: -50, costs: true, factor: { Equipment: 1.3 } }, { id: 'p4', contract: 385_000, progress: 27, start: -30, costs: true, factor: { Labor: 1.5 } },
  { id: 'p5', contract: 310_000, progress: 55, start: -25, costs: true },
  { id: 'p6', contract: 3_200_000, progress: 4, start: 21, costs: false }, { id: 'p7', contract: 880_000, progress: 0, start: 14, costs: false }, { id: 'p8', contract: 540_000, progress: 0, start: 5, costs: false },
];
const RT: P[] = [{ id: 'r1', contract: 760_000, progress: 47, start: -45, costs: true }, { id: 'r2', contract: 540_000, progress: 34, start: -28, costs: true, factor: { Labor: 1.2 } }];

const VENDORS: Record<CostCategory, string[]> = {
  Labor: ['Payroll (sample)'], Equipment: ['Gulf Rental Co. (sample)', 'Fleet fuel card (sample)'], Materials: ['Southern Conduit Supply (sample)', 'FiberLine Distribution (sample)'],
  Subcontractors: ['Reliable Traffic Control (sample)'], Permits: ['City permit office (sample)'], Restoration: ['Patch & Pave (sample)'], Overhead: ['Insurance & yard (sample)'], Other: ['Misc. vendors (sample)'],
};
const WORDS: Record<CostCategory, string> = { Labor: 'Crew labor', Equipment: 'Equipment rental and fuel', Materials: 'Conduit, cable and fittings', Subcontractors: 'Traffic control', Permits: 'Permit fees', Restoration: 'Pavement and landscape restoration', Overhead: 'Allocated overhead', Other: 'Miscellaneous costs' };
const WO: Partial<Record<string, string>> = { p1: 'wo1', p2: 'wo3', p3: 'wo5', p5: 'wo6', p4: 'wo8' };
const CREW: Partial<Record<string, string>> = { p1: 'cr1', p2: 'cr2', p3: 'cr3', p5: 'cr4', p4: 'cr5' };

function build(companyId: string, ps: P[]): FinanceData {
  const f = emptyFinance();
  let n = 0;
  for (const p of ps) {
    f.retainagePct[p.id] = 5;
    COST_CATEGORIES.forEach((cat, i) => f.budgets.push({ projectId: p.id, category: cat, amountUsd: Math.round((p.contract * SPLIT[i]) / 1000) * 1000 }));
    if (!p.costs) continue;
    COST_CATEGORIES.forEach((cat, i) => {
      const budget = Math.round((p.contract * SPLIT[i]) / 1000) * 1000;
      const target = budget * (p.progress / 100) * (p.factor?.[cat] ?? 1);
      [0.25, 0.4, 0.35].forEach((share, k) => {
        const amount = Math.round((target * share) / 10) * 10;
        if (amount <= 0) return;
        const rate = 58;
        const e: CostEntry = {
          id: `fc-${companyId}-${++n}`, companyId, projectId: p.id, category: cat, date: day(Math.min(-1, p.start + 5 + k * 10 + i)), description: `${WORDS[cat]} (sample)`, vendor: VENDORS[cat][k % VENDORS[cat].length],
          amountUsd: cat === 'Labor' ? Math.round((Math.round(amount / rate)) * rate) : amount, status: 'approved', submittedBy: 'Sample data', source: 'sample',
          workOrderId: cat === 'Labor' || cat === 'Equipment' ? WO[p.id] : undefined, crewId: cat === 'Labor' || cat === 'Equipment' ? CREW[p.id] : undefined,
        };
        if (cat === 'Labor') { e.hours = Math.round(amount / rate); e.rateUsd = rate; }
        if (k === 2 && ((p.id === 'p1' && cat === 'Equipment') || (p.id === 'p2' && cat === 'Materials'))) { e.status = 'pending'; e.date = day(-1); }
        f.costs.push(e);
      });
    });
    const earned = p.contract * (p.progress / 100), billed = Math.round((earned * 0.9) / 100) * 100;
    const mk = (i: number, gross: number, status: 'billed' | 'paid', dayOff: number): Billing => ({ id: `bl-${p.id}-${i}`, companyId, projectId: p.id, kind: 'progress', number: `PA-${i}`, description: `Progress billing ${i} (sample)`, grossUsd: gross, retainageUsd: Math.round(gross * 0.05), billedDate: day(dayOff), status, paidDate: status === 'paid' ? day(dayOff + 28) : undefined });
    if (billed > 0) { const a = Math.round((billed * 0.6) / 100) * 100; f.billings.push(mk(1, a, 'paid', -50), mk(2, billed - a, 'billed', -12)); }
  }
  if (companyId === 'c-lonestar') {
    f.costs.push({ id: 'fc-manual-1', companyId, projectId: 'p1', category: 'Permits', date: day(-6), description: 'Emergency TxDOT permit extension (sample)', vendor: 'TxDOT district office (sample)', amountUsd: 7800, status: 'approved', submittedBy: 'Sample data', source: 'sample', receipt: 'txdot-extension-receipt.pdf' });
    const co = (c: Omit<ChangeOrder, 'companyId' | 'documents' | 'createdBy'> & { documents?: string[] }): ChangeOrder => ({ companyId, documents: [], createdBy: 'Sample data', ...c });
    f.changeOrders.push(
      co({ id: 'fco-14', code: 'CO-014', projectId: 'p4', title: 'Rock excavation', description: 'Rock found at bore depth. Requires rock drill head and added crew days.', reason: 'Unforeseen subsurface condition', costUsd: 18_750, priceUsd: 24_500, days: 6, status: 'submitted', approvalId: 'ap1', documents: ['rock-core-photos.pdf'] }),
      co({ id: 'fco-9', code: 'CO-009', projectId: 'p1', title: 'Added pavement restoration', description: 'City required full-lane restoration at Mason Rd.', reason: 'Municipal requirement', costUsd: 9_200, priceUsd: 12_400, days: 2, status: 'approved' }),
      co({ id: 'fco-11', code: 'CO-011', projectId: 'p2', title: 'Additional vault', description: 'Customer requested an additional vault at mile 11.', reason: 'Customer request', costUsd: 15_800, priceUsd: 21_000, days: 3, status: 'draft' }),
      co({ id: 'fco-10', code: 'CO-010', projectId: 'p3', title: 'Pole make-ready delay', description: 'Standby time while the utility completed make-ready.', reason: 'Third-party delay', costUsd: 6_400, priceUsd: 7_900, days: 0, status: 'rejected' }),
    );
    f.changeOrders[1].decidedBy = 'Sample data';
  }
  return f;
}

const LIB: Omit<LibraryItem, 'companyId' | 'id'>[] = [
  { name: 'Directional boring, 4.5" HDPE', category: 'Subcontractors', unit: 'ft', unitCostUsd: 24, laborHoursPerUnit: 0.12, productionPerCrewDay: 450, notes: 'Includes fluid and pilot. Rock adds cost.' },
  { name: 'Open trenching, 36" cover', category: 'Labor', unit: 'ft', unitCostUsd: 11.5, laborHoursPerUnit: 0.09, productionPerCrewDay: 600, notes: 'Includes backfill and compaction.' },
  { name: 'Potholing (vacuum excavation)', category: 'Subcontractors', unit: 'ea', unitCostUsd: 310, laborHoursPerUnit: 1.5, productionPerCrewDay: 10, notes: 'Per hole, includes backfill.' },
  { name: 'Conduit installation, 2" HDPE', category: 'Materials', unit: 'ft', unitCostUsd: 2.1, laborHoursPerUnit: 0.02, productionPerCrewDay: 1500, notes: 'Material and fittings.' },
  { name: 'Cable pulling / placing', category: 'Labor', unit: 'ft', unitCostUsd: 1.45, laborHoursPerUnit: 0.015, productionPerCrewDay: 2500, notes: 'Includes pull rope and lubricant.' },
  { name: 'Aerial strand and lash', category: 'Labor', unit: 'ft', unitCostUsd: 3.8, laborHoursPerUnit: 0.04, productionPerCrewDay: 1800, notes: 'Bucket truck crew.' },
  { name: 'Handhole installation', category: 'Materials', unit: 'ea', unitCostUsd: 780, laborHoursPerUnit: 5, productionPerCrewDay: 4, notes: 'Includes box and aggregate base.' },
  { name: 'Fusion splicing', category: 'Labor', unit: 'splice', unitCostUsd: 31, laborHoursPerUnit: 0.25, productionPerCrewDay: 120, notes: 'Per fusion splice incl. tray.' },
  { name: 'OTDR testing', category: 'Labor', unit: 'strand', unitCostUsd: 42, laborHoursPerUnit: 0.3, productionPerCrewDay: 60, notes: 'Bidirectional test and report.' },
  { name: 'Asphalt restoration', category: 'Restoration', unit: 'sq ft', unitCostUsd: 14.5, laborHoursPerUnit: 0.06, productionPerCrewDay: 500, notes: 'Per city standard detail.' },
];

export function financeFor(companyId: string): FinanceData {
  if (companyId !== 'c-lonestar' && companyId !== 'c-ridgeline') return emptyFinance();
  const f = build(companyId, companyId === 'c-lonestar' ? LS : RT);
  f.library = LIB.map((l, i) => ({ ...l, id: `lib-${companyId}-${i + 1}`, companyId }));
  if (companyId === 'c-lonestar') {
    const lib = (i: number) => f.library[i];
    const line = (i: number, qty: number, k: number) => ({ id: `el-${k}`, libraryId: lib(i).id, description: lib(i).name, category: lib(i).category, qty, unit: lib(i).unit, unitCostUsd: lib(i).unitCostUsd });
    const est: Estimate = { id: 'fe-1', companyId, name: 'Katy Heights Phase 3 (sample estimate)', status: 'draft', overheadPct: 10, contingencyPct: 5, profitPct: 12, updatedAt: new Date().toISOString(), by: 'Sample data', lines: [line(0, 12_000, 1), line(3, 12_000, 2), line(6, 24, 3), line(4, 12_000, 4), line(9, 1_800, 5)] };
    f.estimates.push(est);
  }
  return f;
}
