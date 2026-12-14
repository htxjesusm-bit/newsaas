import type { DashboardData } from './types';

/**
 * How `DashboardData` maps onto rows of `company_records` (one row per record).
 * Array collections use a key function; map collections (`plans`, `finance.retainagePct`) use the map key.
 * Derived values (backlog, receivables, performance) are NOT stored: see core/dashboard/metrics.ts.
 */
export interface Row { collection: string; id: string; data: unknown }

type Arr = { kind: 'array'; name: string; get: (d: DashboardData) => unknown[]; set: (d: DashboardData, v: unknown[]) => DashboardData; key: (x: never) => string };
type Map_ = { kind: 'map'; name: string; get: (d: DashboardData) => Record<string, unknown>; set: (d: DashboardData, v: Record<string, unknown>) => DashboardData };
export type Collection = Arr | Map_;

const byId = (x: { id: string }) => x.id;
const top = <K extends keyof DashboardData>(k: K, key: (x: never) => string = byId as never): Arr =>
  ({ kind: 'array', name: k, get: (d) => d[k] as unknown[], set: (d, v) => ({ ...d, [k]: v }), key });
const nested = <S extends 'gis' | 'fiber' | 'ops' | 'resources' | 'finance' | 'ai' | 'quality', K extends string>(s: S, k: K, key: (x: never) => string = byId as never): Arr => ({
  kind: 'array', name: `${s}.${k}`, key,
  get: (d) => ((d[s] as unknown as Record<string, unknown[]>)[k]) ?? [],
  set: (d, v) => ({ ...d, [s]: { ...(d[s] as object), [k]: v } }),
});

export const COLLECTIONS: Collection[] = [
  top('projects'), top('staff'), top('deadlines'), top('crews'), top('tasks'), top('alerts'), top('shortages'), top('approvals'),
  { kind: 'map', name: 'plans', get: (d) => d.plans, set: (d, v) => ({ ...d, plans: v as DashboardData['plans'] }) },
  nested('gis', 'features'), nested('gis', 'captures'), nested('gis', 'views'), nested('gis', 'imports'), nested('gis', 'documents'),
  nested('fiber', 'cables'), nested('fiber', 'nodes'), nested('fiber', 'splices'), nested('fiber', 'tests'),
  nested('fiber', 'strands', ((s: { cableId: string; strand: number }) => `${s.cableId}:${s.strand}`) as never),
  nested('ops', 'workOrders'), nested('ops', 'reports'), nested('ops', 'issues'), nested('ops', 'logs'),
  ...(['employees', 'crews', 'shifts', 'equipment', 'vehicles', 'materials', 'requests'] as const).map((k) => nested('resources', k)),
  nested('finance', 'budgets', ((b: { projectId: string; category: string }) => `${b.projectId}:${b.category}`) as never),
  ...(['costs', 'changeOrders', 'billings', 'library', 'estimates', 'activity'] as const).map((k) => nested('finance', k)),
  { kind: 'map', name: 'finance.retainagePct', get: (d) => d.finance.retainagePct, set: (d, v) => ({ ...d, finance: { ...d.finance, retainagePct: v as Record<string, number> } }) },
  nested('ai', 'reviews', ((r: { findingId: string }) => r.findingId) as never), nested('ai', 'rules'), nested('ai', 'activity'),
  ...(['inspections', 'deficiencies', 'incidents', 'closeout'] as const).map((k) => nested('quality', k)),
];

/** Every stored row for a company's data. */
export function toRows(d: DashboardData): Row[] {
  return COLLECTIONS.flatMap((c) => c.kind === 'array'
    ? c.get(d).map((x) => ({ collection: c.name, id: c.key(x as never), data: x }))
    : Object.entries(c.get(d)).map(([id, data]) => ({ collection: c.name, id, data })));
}

/** Rebuilds company data from stored rows on top of an empty skeleton. Unknown collections are ignored. */
export function fromRows(empty: DashboardData, rows: Row[]): DashboardData {
  const groups = new Map<string, Row[]>();
  for (const r of rows) groups.set(r.collection, [...(groups.get(r.collection) ?? []), r]);
  let d = empty;
  for (const c of COLLECTIONS) {
    const g = groups.get(c.name);
    if (!g) continue;
    d = c.kind === 'array' ? c.set(d, g.map((r) => r.data)) : c.set(d, Object.fromEntries(g.map((r) => [r.id, r.data])));
  }
  return d;
}

export interface Diff { upserts: Row[]; deletes: { collection: string; id: string }[] }

/**
 * Changes between two versions of company data. Relies on immutable updates: an unchanged record keeps
 * the same object reference, so only touched records are sent.
 */
export function diff(prev: DashboardData, next: DashboardData): Diff {
  const out: Diff = { upserts: [], deletes: [] };
  for (const c of COLLECTIONS) {
    const a = c.get(prev), b = c.get(next);
    if (a === b) continue;
    const before = new Map<string, unknown>(), after = new Map<string, unknown>();
    if (c.kind === 'array') {
      for (const x of a as unknown[]) before.set(c.key(x as never), x);
      for (const x of b as unknown[]) after.set(c.key(x as never), x);
    } else {
      for (const [k, v] of Object.entries(a)) before.set(k, v);
      for (const [k, v] of Object.entries(b)) after.set(k, v);
    }
    for (const [id, x] of after) if (before.get(id) !== x) out.upserts.push({ collection: c.name, id, data: x });
    for (const id of before.keys()) if (!after.has(id)) out.deletes.push({ collection: c.name, id });
  }
  return out;
}
