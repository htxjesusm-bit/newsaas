/**
 * The nationwide inventory of neighborhoods: every Census block group in the 50 states, DC and Puerto Rico, each with
 * its own status. Measured area by area by scripts/measure-us-neighborhoods.mts (the standard itself is in
 * engine/neighborhoods.ts) and kept current by the worker job `sweep_neighborhoods`.
 *
 * An area is never called complete because lines are visible: "mapped" needs all six utilities along 80% of its streets.
 */
import { gunzipSync } from 'node:zlib';
import type { Db } from './gisStore.js';
import { allRows } from './engine/jobs.js';
import { COUNTY_ROWS, INVENTORY_ON, LOAD } from './neighborhoods/index.data.js';

export const KINDS = ['water', 'storm', 'sewer', 'gas', 'electric', 'telecom'] as const;
/**
 * mapped     all six utilities run along at least 80% of the street length
 * awaiting   evaluated; at least one utility has no published network here, and other sources are searched for
 * blocked    a publisher with records here did not answer, so the evaluation is not finished
 * pending    not evaluated yet
 * no_streets no public street in the area (water, parks, ranges): nothing to measure along
 */
export const STATUSES = ['mapped', 'awaiting', 'blocked', 'pending', 'no_streets'] as const;
export type Status = (typeof STATUSES)[number];
/** Level (N network, P partial, S scattered, o structures only, - none found, ? not answered), % of street length, streets mapped, lines, structures. */
export interface Cell { level: string; share: number; streets: number; lines: number; points: number; silent: boolean }
export interface Area { id: string; lat: number; lng: number; km: number; streets: number; status: Status; u: Cell[]; rechecked?: string }

export const statusOf = (km: number, cells: Pick<Cell, 'level' | 'silent'>[]): Status =>
  (km <= 0 ? 'no_streets' : cells.some((c) => c.silent) ? 'blocked' : cells.every((c) => c.level === 'N') ? 'mapped' : 'awaiting');

/** One line per area: GEOID after the county, position, km, streets, then six cells ("N96/17/43/75", "-", "?"). */
export function parseArea(county: string, line: string): Area {
  const [tail, lat, lng, km, streets, ...u] = line.split(',');
  const cells = u.map((c) => { const [a, st, l, p] = c.split('/'), m = /^([NPSo?-]\??)(\d*)$/.exec(a)!; return { level: m[1][0], share: Number(m[2] || 0), streets: Number(st || 0), lines: Number(l || 0), points: Number(p || 0), silent: m[1].includes('?') }; });
  return { id: county + tail, lat: Number(lat), lng: Number(lng), km: Number(km), streets: Number(streets), status: statusOf(Number(km), cells), u: cells };
}
export const cellText = (level: string, share: number, streets: number, lines: number, points: number) => (level === '-' || level === '?' ? level : `${level}${share || ''}/${streets || ''}/${lines || ''}/${points || ''}`.replace(/\/+$/, ''));

export async function areasOf(state: string, county?: string): Promise<Area[]> {
  const packed = (await LOAD[state]?.())?.AREAS;
  const rows = packed ? JSON.parse(gunzipSync(Buffer.from(packed, 'base64')).toString()) as [string, string][] : [];
  return rows.filter(([c]) => !county || c === county).flatMap(([c, text]) => (text ? text.split('\n').map((l) => parseArea(c, l)) : []));
}

/** County rows: id, state, name, areas, km, per status, then per utility how many areas have a network / some / structures / none. */
type CountyRow = (typeof COUNTY_ROWS)[number];
const blank = () => ({ areas: 0, km: 0, status: Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>, kinds: KINDS.map(() => [0, 0, 0, 0]) });
type Sum = ReturnType<typeof blank>;
function add(t: Sum, r: CountyRow) {
  t.areas += r[3]; t.km += r[4]; STATUSES.forEach((s, i) => { t.status[s] += r[5][i]; });
  r[6].forEach((k, i) => k.forEach((v, j) => { t.kinds[i][j] += v; }));
}

/** Newer results of the worker for areas of one county or state (`prefix`), by area. */
async function rechecks(db: Db, prefix: string): Promise<Map<string, { line: string; at: string }>> {
  const out = new Map<string, { line: string; at: string }>();
  const rows = await allRows<{ payload: { area: string }; result: { line: string }; finished_at: string }>((a, b) => db.from('gis_jobs').select('payload, result, finished_at').eq('kind', 'hood_area').like('dedupe_key', `hood:${prefix}%`).order('id').range(a, b));
  for (const r of rows) if (r.finished_at.slice(0, 10) >= INVENTORY_ON) out.set(r.payload.area, { line: r.result.line, at: r.finished_at });
  return out;
}

const PAGE = 100;
export async function neighborhoodReport(q: { state?: string; county?: string; status?: string; kind?: string; page?: number }, db: Db | null) {
  const nation = blank(), states = new Map<string, Sum>(), list: ({ id: string; name: string } & Sum)[] = [];
  for (const r of COUNTY_ROWS) {
    add(nation, r); add(states.get(r[1]) ?? states.set(r[1], blank()).get(r[1])!, r);
    if (q.state === r[1]) { const t = blank(); add(t, r); list.push({ id: r[0], name: r[2], ...t }); }
  }
  const worker = db ? await sweepState(db).catch(() => null) : null;
  const base = { on: INVENTORY_ON, kinds: KINDS, statuses: STATUSES, nation, worker };
  if (!q.state) return { ...base, states: [...states].map(([state, t]) => ({ state, ...t })).sort((a, b) => a.state.localeCompare(b.state)) };
  if (!q.county) return { ...base, state: q.state, counties: list };
  const newer = db ? await rechecks(db, q.county).catch(() => new Map<string, { line: string; at: string }>()) : new Map<string, { line: string; at: string }>();
  let areas = (await areasOf(q.state, q.county)).map((a) => { const n = newer.get(a.id); return n ? { ...parseArea(a.id.slice(0, 5), n.line), rechecked: n.at } : a; });
  const k = (KINDS as readonly string[]).indexOf(q.kind ?? '');
  if (q.status) areas = areas.filter((a) => a.status === q.status);
  if (k >= 0) areas = areas.filter((a) => a.km > 0 && a.u[k].level !== 'N');
  const page = Math.max(0, Math.min(1000, Math.floor(q.page ?? 0)));
  return { ...base, state: q.state, county: q.county, total: areas.length, page, pageSize: PAGE, areas: areas.slice(page * PAGE, page * PAGE + PAGE) };
}

/** Where the worker stands: the area it is on, and how many it has gone through. */
async function sweepState(db: Db) {
  const [{ data: job }, { data: last }, { count }] = await Promise.all([
    db.from('gis_jobs').select('status, payload, result, started_at, finished_at').eq('kind', 'sweep_neighborhoods').order('id', { ascending: false }).limit(1),
    db.from('gis_jobs').select('payload, finished_at').eq('kind', 'hood_area').order('id', { ascending: false }).limit(1),
    db.from('gis_jobs').select('id', { count: 'exact', head: true }).eq('kind', 'hood_area'),
  ]);
  const j = job?.[0] as { status: string; payload: { next?: number }; result: { of?: number } | null } | undefined, l = last?.[0] as { payload: { area: string }; finished_at: string } | undefined;
  return { status: j?.status ?? null, next: j?.payload?.next ?? 0, of: j?.result?.of ?? null, rechecked: count ?? 0, lastArea: l?.payload.area ?? null, lastAt: l?.finished_at ?? null };
}
/** Areas still lacking a network of some utility, by county: what the search for other sources works through. */
export const shortAreas = (): Map<string, number> => new Map(COUNTY_ROWS.map((r) => [r[0], r[5][1] + r[5][2] + r[7]])); // a county not evaluated yet counts as lacking one
export { COUNTY_ROWS, INVENTORY_ON };
