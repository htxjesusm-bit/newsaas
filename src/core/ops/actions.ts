import { useMemo } from 'react';
import { useSession } from '@/core/company/SessionProvider';
import { uid } from '@/core/ids';
import { todayIso } from '@/core/format';
import type { DailyReport, FieldIssue, FieldLog, OpsEntry, WorkOrder, WoStatus } from './types';

/** Field operations changes. Session-only: there is no backend or sync yet. */
export function useOpsActions() {
  const { user, company, update } = useSession();
  return useMemo(() => {
    const entry = (text: string): OpsEntry => ({ id: uid('oe'), at: new Date().toISOString(), by: user.name, text });
    const logProject = (projectId: string | undefined, text: string) => (d: import('@/core/data/types').DashboardData) =>
      projectId && d.plans[projectId] ? { ...d, plans: { ...d.plans, [projectId]: { ...d.plans[projectId], activity: [{ id: uid('ac'), at: new Date().toISOString(), by: user.name, text }, ...d.plans[projectId].activity] } } } : d;
    return {
      addWorkOrder: (w: Omit<WorkOrder, 'id' | 'companyId' | 'code' | 'history' | 'completedQty' | 'status'>) => {
        const id = uid('wo');
        update((d) => {
          const n = Math.max(1000, ...d.ops.workOrders.map((x) => Number(x.code.replace(/\D/g, '')) || 0)) + 1;
          return { ...d, ops: { ...d.ops, workOrders: [{ ...w, id, companyId: company.id, code: `WO-${n}`, status: 'scheduled', completedQty: 0, history: [entry('Work order created.')] }, ...d.ops.workOrders] } };
        });
        return id;
      },
      updateWorkOrder: (id: string, patch: Partial<WorkOrder>, note: string) =>
        update((d) => ({ ...d, ops: { ...d.ops, workOrders: d.ops.workOrders.map((w) => (w.id === id ? { ...w, ...patch, history: [entry(note), ...w.history] } : w)) } })),
      setWoStatus: (id: string, status: WoStatus, note: string) =>
        update((d) => ({ ...d, ops: { ...d.ops, workOrders: d.ops.workOrders.map((w) => (w.id === id ? { ...w, status, history: [entry(`Status set to ${status.replace('_', ' ')}${note ? `: ${note}` : '.'}`), ...w.history] } : w)) } })),
      /** Creates or replaces a report. Approved reports are locked and cannot be replaced. */
      saveReport: (r: Omit<DailyReport, 'id' | 'companyId' | 'history' | 'author' | 'status' | 'review'> & { id?: string }): string => {
        const id = r.id ?? uid('dr');
        update((d) => {
          const existing = d.ops.reports.find((x) => x.id === id);
          if (existing && (existing.status === 'approved' || existing.status === 'submitted')) return d;
          const next: DailyReport = existing
            ? { ...existing, ...r, id, history: [entry('Report edited.'), ...existing.history] }
            : { ...r, id, companyId: company.id, status: 'draft', author: user.name, history: [entry('Draft created.')] };
          return { ...d, ops: { ...d.ops, reports: existing ? d.ops.reports.map((x) => (x.id === id ? next : x)) : [next, ...d.ops.reports] } };
        });
        return id;
      },
      submitReport: (id: string) =>
        update((d) => ({ ...d, ops: { ...d.ops, reports: d.ops.reports.map((r) => (r.id === id && (r.status === 'draft' || r.status === 'returned') ? { ...r, status: 'submitted', history: [entry(r.status === 'returned' ? 'Corrected and resubmitted for review.' : 'Submitted for review.'), ...r.history] } : r)) } })),
      reviewReport: (id: string, decision: 'approved' | 'returned', comment: string) =>
        update((d) => {
          const r = d.ops.reports.find((x) => x.id === id);
          if (!r || r.status !== 'submitted') return d;
          const next = { ...d, ops: { ...d.ops, reports: d.ops.reports.map((x) => (x.id === id ? { ...x, status: decision, review: { by: user.name, at: new Date().toISOString(), decision, comment }, history: [entry(`${decision === 'approved' ? 'Approved' : 'Returned'}${comment ? `: ${comment}` : '.'}`), ...x.history] } : x)) } };
          return logProject(r.projectId, `Daily report for ${r.date} ${decision}.`)(next);
        }),
      reopenReport: (id: string, reason: string) =>
        update((d) => ({ ...d, ops: { ...d.ops, reports: d.ops.reports.map((r) => (r.id === id && r.status === 'approved' ? { ...r, status: 'returned', review: { by: user.name, at: new Date().toISOString(), decision: 'returned', comment: reason }, history: [entry(`Reopened for correction: ${reason}`), ...r.history] } : r)) } })),
      addIssue: (i: Omit<FieldIssue, 'id' | 'companyId' | 'status' | 'reportedBy' | 'at' | 'history'>) => {
        const id = uid('is');
        update((d) => {
          const issue: FieldIssue = { ...i, id, companyId: company.id, status: 'open', reportedBy: user.name, at: new Date().toISOString(), history: [entry('Issue reported.')] };
          const alerts = i.severity === 'high' ? [{ id: uid('a'), companyId: company.id, severity: 'critical' as const, title: `Field issue: ${i.kind}`, detail: i.description.slice(0, 140), createdAt: issue.at, projectId: i.projectId }, ...d.alerts] : d.alerts;
          return logProject(i.projectId, `Field issue reported: ${i.kind}.`)({ ...d, alerts, ops: { ...d.ops, issues: [issue, ...d.ops.issues] } });
        });
        return id;
      },
      updateIssue: (id: string, status: FieldIssue['status'], note: string, resolution?: string) =>
        update((d) => ({ ...d, ops: { ...d.ops, issues: d.ops.issues.map((i) => (i.id === id ? { ...i, status, resolution: resolution ?? i.resolution, history: [entry(`${status === 'resolved' ? 'Resolved' : status === 'acknowledged' ? 'Acknowledged' : 'Reopened'}${note ? `: ${note}` : '.'}`), ...i.history] } : i)) } })),
      addLog: (l: Omit<FieldLog, 'id' | 'companyId' | 'at' | 'by'>) =>
        update((d) => ({ ...d, ops: { ...d.ops, logs: [{ ...l, id: uid('lg'), companyId: company.id, at: new Date().toISOString(), by: user.name }, ...d.ops.logs] } })),
      today: todayIso,
    };
  }, [user, company, update]);
}
