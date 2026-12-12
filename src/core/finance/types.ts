import type { ID } from '@/core/data/types';

export const COST_CATEGORIES = ['Labor', 'Equipment', 'Materials', 'Subcontractors', 'Permits', 'Restoration', 'Overhead', 'Other'] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];

export interface BudgetLine { projectId: ID; category: CostCategory; amountUsd: number }

export type ApprovalState = 'pending' | 'approved' | 'rejected';
/** An actual recorded cost or expense. Only approved entries count toward actual cost. */
export interface CostEntry {
  id: ID; companyId: ID; projectId: ID; category: CostCategory; date: string; description: string; vendor: string;
  amountUsd: number;
  /** Labor entries: amount = hours x rate. */
  hours?: number; rateUsd?: number;
  workOrderId?: ID; crewId?: ID;
  /** File name only. Receipt file storage is not implemented. */
  receipt?: string;
  status: ApprovalState; submittedBy: string; decidedBy?: string; source: 'manual' | 'import' | 'sample';
}

export type ChangeOrderStatus = 'draft' | 'submitted' | 'approved' | 'rejected';
export interface ChangeOrder {
  id: ID; companyId: ID; code: string; projectId: ID; title: string; description: string; reason: string;
  /** Estimated added cost to the contractor. An estimate, not a recorded cost. */
  costUsd: number;
  /** Price added to the contract if approved by the customer. */
  priceUsd: number;
  days: number; documents: string[]; status: ChangeOrderStatus; decidedBy?: string; approvalId?: ID; createdBy: string;
}

export interface Billing {
  id: ID; companyId: ID; projectId: ID; kind: 'progress' | 'retainage_release' | 'final'; number: string; description: string;
  grossUsd: number; retainageUsd: number; billedDate: string; status: 'billed' | 'paid'; paidDate?: string;
}

export interface LibraryItem {
  id: ID; companyId: ID; name: string; category: CostCategory; unit: string; unitCostUsd: number;
  laborHoursPerUnit: number; productionPerCrewDay: number; notes: string;
}
export interface EstimateLine { id: ID; libraryId?: ID; description: string; category: CostCategory; qty: number; unit: string; unitCostUsd: number }
export interface Estimate {
  id: ID; companyId: ID; name: string; projectId?: ID; status: 'draft' | 'final'; overheadPct: number; contingencyPct: number; profitPct: number;
  lines: EstimateLine[]; updatedAt: string; by: string;
}
export interface FinanceActivity { id: ID; at: string; by: string; text: string }

export interface FinanceData {
  budgets: BudgetLine[]; costs: CostEntry[]; changeOrders: ChangeOrder[]; billings: Billing[];
  retainagePct: Record<ID, number>; library: LibraryItem[]; estimates: Estimate[]; activity: FinanceActivity[];
}
export const emptyFinance = (): FinanceData => ({ budgets: [], costs: [], changeOrders: [], billings: [], retainagePct: {}, library: [], estimates: [], activity: [] });
