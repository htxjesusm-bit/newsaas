import type { Tone } from '@/components/ui/Badge';
import type { DocCategory, Project, ProjectPlan, ProjectStage, ProjectStatus, Requirement, RequirementCategory, RiskKind } from '@/core/data/types';
import { daysFromToday } from '@/core/format';

/** Counts toward active work: not completed and not archived. */
export const isActiveProject = (p: Project) => p.stage !== 'completed' && !p.archivedAt;

export const STAGES: { id: ProjectStage; label: string; tone: Tone; hint: string }[] = [
  { id: 'planning', label: 'Planning', tone: 'info', hint: 'Scope, permits and design are being prepared.' },
  { id: 'awaiting_approval', label: 'Awaiting Approval', tone: 'warning', hint: 'Waiting on customer or agency approval.' },
  { id: 'ready', label: 'Ready for Construction', tone: 'brand', hint: 'Requirements are met; crews can mobilize.' },
  { id: 'in_progress', label: 'In Progress', tone: 'success', hint: 'Crews are building.' },
  { id: 'on_hold', label: 'On Hold', tone: 'danger', hint: 'Work is paused.' },
  { id: 'completed', label: 'Completed', tone: 'neutral', hint: 'Construction is finished.' },
];
export const STAGE_BY_ID = Object.fromEntries(STAGES.map((s) => [s.id, s])) as Record<ProjectStage, (typeof STAGES)[number]>;

export const HEALTH: Record<ProjectStatus, { label: string; tone: Tone; order: number }> = {
  on_track: { label: 'On track', tone: 'success', order: 2 },
  at_risk: { label: 'At risk', tone: 'warning', order: 1 },
  delayed: { label: 'Delayed', tone: 'danger', order: 0 },
};

export const REQ_CATEGORIES: RequirementCategory[] = ['Contract', 'Permit', 'Easement', 'Right-of-Way', 'Utility Locate', 'Site Inspection', 'Approval', 'Materials'];
export const DOC_CATEGORIES: DocCategory[] = ['Plans', 'Drawings', 'Contracts', 'Permits', 'Photos', 'Attachments'];
export const RISK_KINDS: RiskKind[] = ['Delay', 'Missing Information', 'Utility Conflict', 'Material Shortage', 'Unresolved Approval', 'Other'];
export const WORK_TYPES = ['Directional Boring', 'Underground Trench', 'Aerial', 'Fiber Install', 'Splicing & Testing'] as const;

export type ReqState = 'complete' | 'pending' | 'missing' | 'overdue';
export const REQ_STATE: Record<ReqState, { label: string; tone: Tone; order: number }> = {
  overdue: { label: 'Overdue', tone: 'danger', order: 0 },
  missing: { label: 'Missing', tone: 'warning', order: 1 },
  pending: { label: 'Pending', tone: 'info', order: 2 },
  complete: { label: 'Complete', tone: 'success', order: 3 },
};

/** A requirement that is not complete and past its due date counts as overdue. */
export function reqState(r: Requirement): ReqState {
  if (r.status === 'complete') return 'complete';
  if (r.dueDate && daysFromToday(r.dueDate) < 0) return 'overdue';
  return r.status;
}

export interface Readiness { total: number; complete: number; pending: number; missing: number; overdue: number; percent: number; ready: boolean }

export function readiness(reqs: Requirement[]): Readiness {
  const c = { complete: 0, pending: 0, missing: 0, overdue: 0 };
  reqs.forEach((r) => { c[reqState(r)] += 1; });
  const total = reqs.length;
  return { total, ...c, percent: total ? Math.round((c.complete / total) * 100) : 0, ready: total > 0 && c.complete === total };
}

export const blockers = (plan?: ProjectPlan) =>
  (plan?.requirements ?? []).filter((r) => r.status !== 'complete').sort((a, b) => REQ_STATE[reqState(a)].order - REQ_STATE[reqState(b)].order);

/** The single most useful next step for a project. */
export function nextRequiredAction(project: Project, plan?: ProjectPlan): string {
  const b = blockers(plan)[0];
  if (b) return `${REQ_STATE[reqState(b)].label}: ${b.title}`;
  if (project.stage === 'ready') return 'All requirements complete. Schedule crew mobilization.';
  return project.nextAction ?? 'No open requirements.';
}
