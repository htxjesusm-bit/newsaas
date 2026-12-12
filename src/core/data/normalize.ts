import type { DashboardData } from './types';
import { COLLECTIONS } from './collections';
import { smartCase, type TextCase } from '@/core/text/case';

/**
 * Which text fields of each stored record get smart capitalization when the record is saved.
 * Listed explicitly, so technical identifiers stay exactly as typed: cable and node names, codes, SKUs, units,
 * plates, models, emails, phones, file names, GIS names and IDs are deliberately absent.
 * A nested object is a spec for that object; a one-element array is a spec for every item of an array.
 */
type Spec = { [field: string]: TextCase | Spec | [Spec] };

const P: TextCase = 'person', C: TextCase = 'company', L: TextCase = 'place', T: TextCase = 'title', S: TextCase = 'sentence';

export const CASE_RULES: Record<string, Spec> = {
  projects: { name: T, client: C, location: L, address: L, scope: S, nextAction: S },
  plans: {
    phases: [{ name: T }], milestones: [{ title: T }], requirements: [{ title: T, owner: P, notes: S }],
    documents: [{ name: T }], risks: [{ title: T, detail: S, owner: P }], team: [{ name: P, role: T }],
  },
  staff: { name: P, title: T },
  deadlines: { title: T },
  tasks: { title: T, owner: P },
  approvals: { title: T, requestedBy: P },
  'ops.workOrders': { title: T, location: L, instructions: S, foreman: P },
  'ops.reports': {
    weather: S, crewMembers: P, locations: L, completed: S, materials: S, delays: S, obstacles: S, safety: S, notes: S, author: P,
  },
  'ops.issues': { description: S, reportedBy: P, resolution: S },
  'resources.employees': { name: P, jobTitle: T, emergencyContact: { name: P }, certifications: [{ name: T, issuer: C }] },
  'resources.crews': { name: T },
  'resources.shifts': { location: L, note: S },
  'resources.equipment': { name: T, location: L },
  'resources.vehicles': { assignedTo: P },
  'resources.materials': { name: T, location: L },
  'resources.requests': { requestedBy: P, reason: S, decisionNote: S },
  'finance.costs': { description: S, vendor: C, submittedBy: P, decidedBy: P },
  'finance.changeOrders': { title: T, description: S, reason: S, decidedBy: P, createdBy: P },
  'finance.billings': { description: S },
  'finance.library': { name: T, notes: S },
  'finance.estimates': { name: T, by: P, lines: [{ description: S }] },
  'quality.inspections': { title: T, inspector: P, signedBy: P, items: [{ note: S }] },
  'quality.deficiencies': { title: T, detail: S, assignedTo: P, correction: S, verifiedBy: P },
  'quality.incidents': { description: S, involved: S, immediateActions: S, reportedBy: P, rootCause: S },
  'quality.closeout': { acceptance: { name: P, title: T, note: S, recordedBy: P } },
  'fiber.cables': { manufacturer: C, owner: C },
  'fiber.nodes': { location: L },
  'fiber.tests': { technician: P, reviewedBy: P },
  'fiber.splices': { by: P },
  'gis.captures': { by: P, note: S },
};

/** Applies a spec to one record. Returns the same object when nothing changed (keeps references stable). */
export function applySpec<V>(value: V, spec: Spec): V {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  let out: Record<string, unknown> | null = null;
  const src = value as Record<string, unknown>;
  for (const [field, rule] of Object.entries(spec)) {
    const cur = src[field];
    let next: unknown = cur;
    if (typeof rule === 'string') next = smartCase(cur, rule);
    else if (Array.isArray(rule)) {
      if (Array.isArray(cur)) {
        const mapped = cur.map((x) => applySpec(x, rule[0]));
        if (mapped.some((x, i) => x !== cur[i])) next = mapped;
      }
    } else next = applySpec(cur, rule);
    if (next !== cur) (out ??= { ...src })[field] = next;
  }
  return (out ?? value) as V;
}

/**
 * Capitalizes the records a change touched (new or edited), and only those: records that were not part of the
 * change are never rewritten, so saved data is not altered behind anyone's back. Relies on immutable updates,
 * like diff() in collections.ts.
 */
export function normalizeChanged(prev: DashboardData, next: DashboardData): DashboardData {
  let d = next;
  for (const c of COLLECTIONS) {
    const spec = CASE_RULES[c.name];
    if (!spec) continue;
    const a = c.get(prev), b = c.get(d);
    if (a === b) continue;
    if (c.kind === 'array') {
      const before = new Set(a as unknown[]);
      const arr = b as unknown[];
      const mapped = arr.map((x) => (before.has(x) ? x : applySpec(x, spec)));
      if (mapped.some((x, i) => x !== arr[i])) d = c.set(d, mapped);
    } else {
      const ra = a as Record<string, unknown>, rb = b as Record<string, unknown>;
      let changed = false;
      const mapped = Object.fromEntries(Object.entries(rb).map(([k, v]) => {
        const n = ra[k] === v ? v : applySpec(v, spec);
        if (n !== v) changed = true;
        return [k, n];
      }));
      if (changed) d = c.set(d, mapped);
    }
  }
  return d;
}
