import type { DashboardData, Project } from '@/core/data/types';
import { daysBetween, daysFromToday, todayIso } from '@/core/format';
import { EMPTY_PRODUCTION, type DailyReport, type Production, type WoStatus, type WorkOrder } from './types';

export const WO_STATUS: Record<WoStatus, { label: string; tone: 'info' | 'warning' | 'danger' | 'success' }> = {
  scheduled: { label: 'Scheduled', tone: 'info' }, in_progress: { label: 'In progress', tone: 'warning' }, blocked: { label: 'Blocked', tone: 'danger' }, completed: { label: 'Completed', tone: 'success' },
};
export const REPORT_STATUS = {
  draft: { label: 'Draft', tone: 'neutral' as const }, submitted: { label: 'Awaiting review', tone: 'warning' as const },
  approved: { label: 'Approved', tone: 'success' as const }, returned: { label: 'Returned for correction', tone: 'danger' as const },
};

export const sumProduction = (reports: DailyReport[]): Production =>
  reports.reduce((a, r) => ({
    boreFt: a.boreFt + r.production.boreFt, trenchFt: a.trenchFt + r.production.trenchFt, conduitFt: a.conduitFt + r.production.conduitFt, cableFt: a.cableFt + r.production.cableFt,
    structures: a.structures + r.production.structures, restorationSf: a.restorationSf + r.production.restorationSf, laborHours: a.laborHours + r.production.laborHours,
  }), { ...EMPTY_PRODUCTION });

export const woPct = (w: WorkOrder) => (w.plannedQty > 0 ? Math.min(100, Math.round((w.completedQty / w.plannedQty) * 100)) : 0);
export const woOverdue = (w: WorkOrder) => w.status !== 'completed' && daysFromToday(w.dueDate) < 0;

/** Share of the schedule window that has elapsed, 0–100. Used only as a simple planned-versus-actual yardstick. */
export function scheduleElapsedPct(p: Project): number {
  const total = daysBetween(p.startDate, p.dueDate);
  if (total <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((daysBetween(p.startDate, todayIso()) / total) * 100)));
}

/** Production recorded in approved reports only. Submitted and draft reports are not counted as final. */
export const approvedReports = (d: DashboardData, projectId?: string) => d.ops.reports.filter((r) => r.status === 'approved' && (!projectId || r.projectId === projectId));

export const reportsAwaitingReview = (d: DashboardData) => d.ops.reports.filter((r) => r.status === 'submitted');
export const openIssues = (d: DashboardData) => d.ops.issues.filter((i) => i.status !== 'resolved');

/** Active crews with no report for today. Only crews with an in-progress work order count. */
export function missingUpdates(d: DashboardData) {
  const today = todayIso();
  const active = new Set(d.ops.workOrders.filter((w) => w.status === 'in_progress' && w.crewId).map((w) => w.crewId as string));
  return d.crews.filter((c) => active.has(c.id) && !d.ops.reports.some((r) => r.crewId === c.id && r.date === today));
}
