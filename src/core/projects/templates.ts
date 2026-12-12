import type { Phase, Requirement, RequirementCategory, WorkType } from '@/core/data/types';
import { addDays, daysBetween } from '@/core/format';
import { uid } from '@/core/ids';

const NAMES = ['Design & Permitting', 'Mobilization', 'Construction', 'Splicing & Testing', 'Closeout'];
const WEIGHTS = [0.15, 0.1, 0.5, 0.15, 0.1];

/** Standard five phases spread across the project dates. Statuses follow overall progress. */
export function buildPhases(start: string, end: string, progress: number): Phase[] {
  const total = Math.max(5, daysBetween(start, end));
  let cum = 0;
  return NAMES.map((name) => {
    const i = NAMES.indexOf(name);
    const prev = cum;
    cum += WEIGHTS[i];
    return {
      id: uid('ph'),
      name,
      startDate: addDays(start, Math.round(prev * total)),
      endDate: addDays(start, Math.round(cum * total)),
      status: progress >= cum * 100 ? 'complete' : progress > prev * 100 ? 'in_progress' : 'not_started',
    };
  });
}

export const reqOf = (category: RequirementCategory, title: string, status: Requirement['status'], dueDate?: string, owner?: string): Requirement =>
  ({ id: uid('rq'), category, title, status, dueDate, owner });

/** Starter checklist for a new project. A starting point only: edit it to match the contract and local rules. */
export function starterRequirements(workType: WorkType, start: string): Requirement[] {
  const due = (n: number) => addDays(start, n);
  const list = [
    reqOf('Contract', 'Executed contract on file', 'missing', due(-21)),
    reqOf('Approval', 'Customer design / route approval', 'missing', due(-14)),
    reqOf('Permit', 'Municipal / county right-of-way permit', 'missing', due(-14)),
    reqOf('Right-of-Way', 'Right-of-way requirements reviewed', 'missing', due(-14)),
    reqOf('Easement', 'Private easements confirmed', 'missing', due(-10)),
    reqOf('Utility Locate', '811 utility locate ticket submitted', 'missing', due(-7)),
    reqOf('Site Inspection', 'Pre-construction site walk', 'missing', due(-5)),
    reqOf('Materials', 'Materials ordered and scheduled', 'missing', due(-7)),
  ];
  if (workType === 'Directional Boring' || workType === 'Underground Trench') list.push(reqOf('Utility Locate', 'Potholing plan for utility crossings', 'missing', due(-5)));
  if (workType === 'Aerial') list.push(reqOf('Permit', 'Pole attachment agreement', 'missing', due(-14)), reqOf('Approval', 'Make-ready completed', 'missing', due(-3)));
  if (workType === 'Splicing & Testing') list.push(reqOf('Approval', 'Splice plan approved', 'missing', due(-5)), reqOf('Approval', 'Test acceptance criteria agreed', 'missing', due(-5)));
  return list;
}
