import { useMemo } from 'react';
import { useSession } from '@/core/company/SessionProvider';
import { uid } from '@/core/ids';
import type { Billing, BudgetLine, ChangeOrder, CostEntry, Estimate, FinanceData, LibraryItem } from './types';

/** Internal project finance changes (saved automatically with the company's records). */
export function useFinanceActions() {
  const { user, company, update } = useSession();
  return useMemo(() => {
    const cid = company.id;
    const log = (text: string) => ({ id: uid('fa'), at: new Date().toISOString(), by: user.name, text });
    const set = (fn: (f: FinanceData) => FinanceData, text: string) => update((d) => { const f = fn(d.finance); return { ...d, finance: { ...f, activity: [log(text), ...f.activity] } }; });
    return {
      setBudget: (b: BudgetLine) => set((f) => ({ ...f, budgets: [...f.budgets.filter((x) => !(x.projectId === b.projectId && x.category === b.category)), b] }), `Set ${b.category} budget to ${b.amountUsd.toLocaleString('en-US')} USD`),
      setRetainage: (projectId: string, pct: number) => set((f) => ({ ...f, retainagePct: { ...f.retainagePct, [projectId]: pct } }), `Set retainage to ${pct}%`),

      addCost: (c: Omit<CostEntry, 'id' | 'companyId' | 'status' | 'submittedBy' | 'source'> & { source?: CostEntry['source'] }) => set((f) => ({ ...f, costs: [{ source: 'manual', ...c, id: uid('fc'), companyId: cid, status: 'pending', submittedBy: user.name }, ...f.costs] }), `Added cost "${c.description}" for review`),
      decideCost: (id: string, status: 'approved' | 'rejected') => set((f) => ({ ...f, costs: f.costs.map((c) => (c.id === id && c.status === 'pending' ? { ...c, status, decidedBy: user.name } : c)) }), `${status === 'approved' ? 'Approved' : 'Rejected'} a cost entry`),
      deleteCost: (id: string) => set((f) => ({ ...f, costs: f.costs.filter((c) => !(c.id === id && c.status === 'pending')) }), 'Deleted a pending cost entry'),

      addChangeOrder: (c: Omit<ChangeOrder, 'id' | 'companyId' | 'code' | 'status' | 'createdBy'>) => update((d) => {
        const n = Math.max(0, ...d.finance.changeOrders.map((x) => Number(x.code.replace(/\D/g, '')) || 0)) + 1;
        const co: ChangeOrder = { ...c, id: uid('fco'), companyId: cid, code: `CO-${String(n).padStart(3, '0')}`, status: 'draft', createdBy: user.name };
        return { ...d, finance: { ...d.finance, changeOrders: [co, ...d.finance.changeOrders], activity: [log(`Created ${co.code}`), ...d.finance.activity] } };
      }),
      /** Approving or rejecting a change order here also resolves a linked dashboard approval. */
      setChangeOrder: (id: string, status: ChangeOrder['status']) => update((d) => {
        const co = d.finance.changeOrders.find((x) => x.id === id);
        if (!co) return d;
        const decided = status === 'approved' || status === 'rejected';
        return { ...d,
          finance: { ...d.finance, changeOrders: d.finance.changeOrders.map((x) => (x.id === id ? { ...x, status, decidedBy: decided ? user.name : undefined } : x)), activity: [log(`${co.code} marked ${status}`), ...d.finance.activity] },
          approvals: decided && co.approvalId ? d.approvals.map((a) => (a.id === co.approvalId ? { ...a, status } : a)) : d.approvals };
      }),
      attachDocument: (id: string, name: string) => set((f) => ({ ...f, changeOrders: f.changeOrders.map((c) => (c.id === id ? { ...c, documents: [...c.documents, name] } : c)) }), `Attached "${name}" to a change order (file name only)`),

      addBilling: (b: Omit<Billing, 'id' | 'companyId'>) => set((f) => ({ ...f, billings: [...f.billings, { ...b, id: uid('bl'), companyId: cid }] }), `Recorded billing ${b.number}`),
      markPaid: (id: string, paidDate: string) => set((f) => ({ ...f, billings: f.billings.map((b) => (b.id === id ? { ...b, status: 'paid', paidDate } : b)) }), 'Recorded a payment received'),

      saveLibraryItem: (l: Omit<LibraryItem, 'companyId' | 'id'> & { id?: string }) => set((f) => ({ ...f, library: l.id ? f.library.map((x) => (x.id === l.id ? { ...x, ...l } as LibraryItem : x)) : [...f.library, { ...l, id: uid('lib'), companyId: cid }] }), `Saved cost library item "${l.name}"`),
      deleteLibraryItem: (id: string) => set((f) => ({ ...f, library: f.library.filter((x) => x.id !== id) }), 'Deleted a cost library item'),

      saveEstimate: (e: Omit<Estimate, 'companyId' | 'updatedAt' | 'by'>) => set((f) => {
        const next: Estimate = { ...e, companyId: cid, updatedAt: new Date().toISOString(), by: user.name };
        return { ...f, estimates: f.estimates.some((x) => x.id === e.id) ? f.estimates.map((x) => (x.id === e.id ? next : x)) : [next, ...f.estimates] };
      }, `Saved estimate "${e.name}"`),
      deleteEstimate: (id: string) => set((f) => ({ ...f, estimates: f.estimates.filter((x) => x.id !== id) }), 'Deleted an estimate'),
      /** Turns a final estimate into budget lines for a project (replaces its budget). */
      applyEstimateAsBudget: (e: Estimate, projectId: string, lines: BudgetLine[]) => set((f) => ({ ...f, budgets: [...f.budgets.filter((b) => b.projectId !== projectId), ...lines] }), `Applied estimate "${e.name}" as the project budget`),
    };
  }, [user.name, company.id, update]);
}
