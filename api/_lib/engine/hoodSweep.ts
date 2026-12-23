/**
 * Keeps the neighborhood inventory moving without anyone signed in: the worker takes one area after another, in a fixed
 * order, and saves each result as it finishes (`hood_area` rows), so a run that stops resumes at the exact next area.
 *   1. areas a publisher did not answer for (blocked), and areas of counties never measured (pending)
 *   2. areas inside the extent of layers found since the last sweep: new records may fill them
 * Looking for other sources is the county search (gaps.ts), which takes every county with areas that lack a utility.
 */
import { areasOf, cellText, COUNTY_ROWS, INVENTORY_ON, KINDS } from '../neighborhoods.js';
import { US_STATES } from './states.js';
import { allRows, type Job, type JobContext, type JobOutcome } from './jobs.js';
import { evaluateHood, hoodById, hoodsOfCounty, type Hood, type HoodResult } from './neighborhoods.js';

const CODE: Record<string, string> = { network: 'N', partial: 'P', scattered: 'S', points: 'o', none: '-', unchecked: '?' };
/** The inventory's one-line form of a result (see parseArea). */
export function lineOf(h: Hood, r: HoodResult): string {
  return [r.id.slice(5), h.lat.toFixed(4), h.lng.toFixed(4), r.km, r.streets, ...KINDS.map((k) => {
    const u = r.u[k], c = CODE[u.level], shy = r.unanswered.includes(k) && c !== 'N' && c !== '?';
    return cellText(shy ? `${c}?` : c, Math.round(u.share * 100), 0, u.lines, u.points);
  })].join(',');
}

/** Every area to look at again, in order. `fresh` are the extents of layers found since. */
export async function areasToCheck(fresh: number[][]): Promise<string[]> {
  const first: string[] = [], later: string[] = [], states = new Set(COUNTY_ROWS.filter((r) => r[5][2] || fresh.length).map((r) => r[1]));
  for (const st of [...states].sort()) for (const a of await areasOf(st)) {
    if (a.status === 'blocked') first.push(a.id);
    else if (a.status === 'awaiting' && fresh.some((e) => a.lng >= e[0] && a.lng <= e[2] && a.lat >= e[1] && a.lat <= e[3])) later.push(a.id);
  }
  return [...first, ...COUNTY_ROWS.filter((r) => r[7]).map((r) => `county:${r[0]}`), ...later];
}

/** The name of a week's sweep (`hoods:<week>`): the scheduler queues one a week, four or five a month. */
export const hoodWeek = (d: Date) => `${d.toISOString().slice(0, 7)}-${Math.floor(d.getUTCDate() / 7)}`;
/** The sweeps since the inventory was written, by name. */
const weeksSince = (from: number) => { const names = new Set<string>(); for (let t = from; t < Date.now() + 86_400_000; t += 86_400_000) names.add(`hoods:${hoodWeek(new Date(Math.min(t, Date.now())))}`); return [...names].slice(-100); };

export async function sweepNeighborhoods(job: Job, ctx: JobContext): Promise<JobOutcome> {
  const { db } = ctx;
  const cycle = String(job.payload.cycle ?? INVENTORY_ON);
  // Layers found since the last finished sweep (the map serves them before anyone reviews them, so review is not waited
  // for). Local layers only: a statewide one would send every area round again for little. Kept with the job, so the
  // list of areas is the same in every run; a new inventory starts the list again.
  let fresh = job.payload.on === INVENTORY_ON ? job.payload.fresh as number[][] | undefined : undefined;
  const same = !!fresh;
  if (!fresh) {
    // By exact name, which the job table has an index for. Asked for "the newest of this kind" it reads itself through.
    const from = `${INVENTORY_ON}T00:00:00Z`, { data: ended } = await db.from('gis_jobs').select('created_at').in('dedupe_key', weeksSince(Date.parse(from))).eq('status', 'done');
    const since = [from, ...((ended ?? []) as { created_at: string }[]).map((r) => r.created_at)].sort().pop()!;
    const found = await allRows<{ extent: number[] | null }>((a, b) => db.from('public_gis_sources').select('extent').eq('kind', 'discovered').in('review_status', ['approved', 'pending']).gte('created_at', since).order('layer_id').range(a, b));
    fresh = found.flatMap(({ extent: e }) => (Array.isArray(e) && e.length === 4 && e[2] - e[0] < 2 && e[3] - e[1] < 2 ? [e.map((v) => Math.round(v * 1e3) / 1e3)] : []));
  }
  const list = await areasToCheck(fresh);
  let next = same ? Number(job.payload.next ?? 0) : 0, inside = same ? Number(job.payload.inside ?? 0) : 0, done = 0, failed = 0;
  const left = (): JobOutcome => ({ status: 'continue', payload: { cycle, on: INVENTORY_ON, next, inside, fresh }, result: { cycle, done, failed, next, of: list.length } });
  const check = async (h: Hood) => {
    const { result } = await evaluateHood(h, db), now = new Date().toISOString(), key = `hood:${h.id}`;
    const row = { kind: 'hood_area', dedupe_key: key, status: 'done', payload: { cycle, area: h.id, state: US_STATES.find((s) => s.fips === h.id.slice(0, 2))?.abbr ?? '' }, result: { line: lineOf(h, result), cut: result.cut }, finished_at: now, created_by: 'neighborhoods' };
    const { data } = await db.from('gis_jobs').select('id').eq('dedupe_key', key).limit(1);
    const { error } = data?.[0] ? await db.from('gis_jobs').update(row).eq('id', (data[0] as { id: number }).id) : await db.from('gis_jobs').insert(row);
    if (error) throw new Error(error.message); // not saved is not done
    done++;
  };
  while (next < list.length) {
    if (Date.now() > ctx.deadline - 60_000) return left();
    const id = list[next];
    if (id.startsWith('county:')) {
      const hoods = await hoodsOfCounty(id.slice(7));
      for (; inside < hoods.length; inside++) { if (Date.now() > ctx.deadline - 60_000) return left(); try { await check(hoods[inside]); } catch { failed++; } }
      inside = 0;
    } else try { const h = await hoodById(id); if (h) await check(h); } catch { failed++; }
    next++;
  }
  return { status: 'done', result: { cycle, done, failed, next, of: list.length, finished: true } };
}
