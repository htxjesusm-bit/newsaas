import type { DashboardData } from '@/core/data/types';
import { findConflicts, certIssues, expiry, lowStock, serviceDue } from '@/core/resources/logic';
import { daysBetween, todayIso } from '@/core/format';
import type { AiData, Finding, FindingSeverity } from './types';

export const SEVERITY_RANK: Record<FindingSeverity, number> = { high: 3, medium: 2, low: 1 };

/**
 * Rule-based checks over the company's own records. Each result states its rule and inputs in `basis`.
 * This is NOT machine learning or an AI model.
 */
export function computeFindings(d: DashboardData, today = todayIso()): Finding[] {
  const out: Finding[] = [];
  const pName = (id?: string) => d.projects.find((p) => p.id === id)?.name ?? 'Unknown project';

  for (const w of d.ops.workOrders) {
    if (w.status !== 'completed' && w.dueDate < today) {
      const late = daysBetween(w.dueDate, today);
      out.push({ id: `wo-overdue:${w.id}`, category: 'Schedule', severity: late > 7 ? 'high' : 'medium', projectId: w.projectId,
        title: `${w.code} is ${late} day${late === 1 ? '' : 's'} past due`, detail: `${w.title} (${pName(w.projectId)}) is ${w.status.replace('_', ' ')}; ${w.completedQty} of ${w.plannedQty} ${w.unit} complete.`,
        basis: `Rule: due date (${w.dueDate}) is before today (${today}) and status is not completed. High if more than 7 days late.`, evidence: [{ label: w.code, to: `/operations/work-orders/${w.id}` }] });
    }
    if (w.status === 'blocked') out.push({ id: `wo-blocked:${w.id}`, category: 'Field', severity: 'high', projectId: w.projectId, title: `${w.code} is blocked`, detail: `${w.title} (${pName(w.projectId)}) cannot proceed.`, basis: 'Rule: work order status is "blocked".', evidence: [{ label: w.code, to: `/operations/work-orders/${w.id}` }] });
  }
  for (const i of d.ops.issues) if (i.status === 'open' && i.severity === 'high') out.push({ id: `issue:${i.id}`, category: 'Field', severity: 'high', projectId: i.projectId, title: `Open high-severity field issue: ${i.kind}`, detail: i.description, basis: 'Rule: field issue is open with severity "high".', evidence: [{ label: 'Field issues', to: '/operations/issues' }] });
  for (const r of d.ops.reports) if (r.status === 'submitted') out.push({ id: `report:${r.id}`, category: 'Approvals', severity: 'low', projectId: r.projectId, title: `Daily report for ${r.date} awaits review`, detail: `Submitted by ${r.author} for ${pName(r.projectId)}.`, basis: 'Rule: report status is "submitted" and has no review decision.', evidence: [{ label: 'Daily report', to: `/operations/reports/${r.id}` }] });

  for (const p of d.projects) {
    if (p.stage === 'in_progress' && p.dueDate > p.startDate) {
      const total = daysBetween(p.startDate, p.dueDate), elapsed = Math.min(total, Math.max(0, daysBetween(p.startDate, today)));
      const expected = Math.round((elapsed / total) * 100), gap = expected - p.progress;
      if (gap >= 20) out.push({ id: `behind:${p.id}`, category: 'Schedule', severity: gap >= 35 ? 'high' : 'medium', projectId: p.id, title: `${p.name} is ${gap} points behind schedule`, detail: `Reported progress is ${p.progress}% but ${expected}% of the schedule has elapsed.`,
        basis: `Rule: elapsed share = ${elapsed}/${total} days = ${expected}%; recorded progress = ${p.progress}%; flagged when the gap is 20 points or more (high at 35).`, evidence: [{ label: p.name, to: `/projects/${p.id}` }] });
    }
    const plan = d.plans[p.id];
    for (const r of plan?.requirements ?? []) if (r.status !== 'complete' && r.dueDate && r.dueDate < today) out.push({ id: `req:${p.id}:${r.id}`, category: 'Planning', severity: r.status === 'missing' ? 'high' : 'medium', projectId: p.id, title: `${r.category} overdue: ${r.title}`, detail: `${p.name} — due ${r.dueDate}, status ${r.status}.`, basis: 'Rule: readiness requirement is not complete and its due date has passed.', evidence: [{ label: p.name, to: `/projects/${p.id}` }] });
    for (const k of plan?.risks ?? []) if (k.status === 'open' && k.severity === 'high') out.push({ id: `risk:${p.id}:${k.id}`, category: 'Planning', severity: 'high', projectId: p.id, title: `Open high risk: ${k.title}`, detail: `${p.name} — ${k.detail}`, basis: 'Rule: risk is open with severity "high" (recorded by your team).', evidence: [{ label: p.name, to: `/projects/${p.id}` }] });
  }
  for (const a of d.approvals.filter((x) => x.status === 'pending')) out.push({ id: `approval:${a.id}`, category: 'Approvals', severity: 'low', title: `Pending approval: ${a.title}`, detail: a.kind, basis: 'Rule: approval is still pending.', evidence: [{ label: 'Dashboard approvals', to: '/#approvals' }] });
  for (const s of d.shortages) if (s.onHand < s.needed) out.push({ id: `short:${s.id}`, category: 'Materials', severity: s.neededBy <= today ? 'high' : 'medium', projectId: s.projectId, title: `Shortage: ${s.item}`, detail: `${pName(s.projectId)} needs ${s.needed.toLocaleString()} ${s.unit} by ${s.neededBy}; ${s.onHand.toLocaleString()} on hand.`, basis: `Rule: on hand (${s.onHand}) is less than needed (${s.needed}). High if the needed-by date has passed.`, evidence: [{ label: 'Materials', to: '/resources/materials' }] });

  const r = d.resources;
  findConflicts(r).forEach((c, i) => out.push({ id: `conflict:${c.shiftIds.join('+') || i}`, category: 'Workforce', severity: 'high', title: c.kind, detail: c.text, basis: 'Rule: overlapping shifts for the same crew or person, or a person scheduled while on leave.', evidence: [{ label: 'Schedule', to: '/resources/schedule' }] }));
  for (const e of r.employees) for (const c of certIssues(e)) out.push({ id: `cert:${c.id}`, category: 'Workforce', severity: expiry(c.expires) === 'expired' ? 'high' : 'medium', title: `${e.name}: ${c.name} ${expiry(c.expires) === 'expired' ? 'expired' : 'expiring'}`, detail: `Expires ${c.expires}.`, basis: 'Rule: certification expiry date is in the past (high) or within 60 days.', evidence: [{ label: e.name, to: '/resources/people' }] });
  for (const e of r.equipment) if (e.status === 'out_of_service' || serviceDue(e)) out.push({ id: `equip:${e.id}`, category: 'Equipment', severity: e.status === 'out_of_service' ? 'medium' : 'low', title: `${e.code} ${e.name}: ${e.status === 'out_of_service' ? 'out of service' : 'service due'}`, detail: e.nextServiceDue ? `Next service ${e.nextServiceDue}.` : 'No service date recorded.', basis: 'Rule: equipment is out of service, or next service is within 14 days.', evidence: [{ label: e.code, to: '/resources/equipment' }] });
  for (const m of r.materials) if (lowStock(m)) out.push({ id: `stock:${m.id}`, category: 'Materials', severity: 'medium', title: `Low stock: ${m.name}`, detail: `${m.onHand.toLocaleString()} ${m.unit} on hand; reorder point ${m.reorderPoint.toLocaleString()}.`, basis: 'Rule: on hand is at or below the reorder point.', evidence: [{ label: m.name, to: '/resources/materials' }] });

  return out.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
}

export const defaultAi = (companyId: string): AiData => ({
  reviews: [], activity: [],
  rules: [
    { id: 'rule-sched', companyId, name: 'Notify me about high-priority schedule problems', category: 'Schedule', minSeverity: 'high', enabled: true, createdBy: 'Default' },
    { id: 'rule-field', companyId, name: 'Notify me about high-priority field problems', category: 'Field', minSeverity: 'high', enabled: true, createdBy: 'Default' },
    { id: 'rule-work', companyId, name: 'Notify me about workforce issues', category: 'Workforce', minSeverity: 'medium', enabled: true, createdBy: 'Default' },
  ],
});
