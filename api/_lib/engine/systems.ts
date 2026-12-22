/**
 * Background search, utility by utility. Every quarter the worker visits each community water system (EPA service
 * areas, 1,000+ people served) whose mains Ractify has not found at the network standard, most people first. It asks
 * ArcGIS Online for water services under the utility's own name and state, keeps those centred in its service area,
 * and queues the ones not seen before for the normal inspection (`inspect_layer`, via `water_system`). What
 * inspection accepts waits for an administrator like any other find: the sweep never approves, copies or draws a record.
 *
 * Progress is one `ws_system` row per system and cycle in gis_jobs, so a run that stops resumes at the next system.
 */
import { fetchJson } from '../publicGis.js';
import { SOURCES } from '../gisRegistry.js';
import type { Db } from '../gisStore.js';
import { allById, allRows, enqueueOnce, RetryLater, type Job, type JobContext, type JobOutcome } from './jobs.js';
import { layerIdFor } from './discovery.js';
import { localServices } from './gaps.js';
import { quarterOf } from './homes.js';
import { US_STATES } from './states.js';
import { stateTotals, statusOf, systemQuery, type SystemRow } from '../waterSystems.js';

const PAUSE_MS = 400;
const service = (u: string) => u.toLowerCase().replace(/\/$/, '').replace(/\/\d+$/, '');
/** A find counts for a system when its centre is inside the service area's box, with a little room. */
const centredIn = (e: number[][], b: number[]) => { const x = (e[0][0] + e[1][0]) / 2, y = (e[0][1] + e[1][1]) / 2; return x >= b[0] - 0.1 && x <= b[2] + 0.1 && y >= b[1] - 0.1 && y <= b[3] + 0.1; };

/** Systems still to search: mains missing or below the standard, most people served first. */
export const systemsToSearch = (rows: SystemRow[]) => rows.filter((r) => statusOf(r[5], r[3]) !== 'mapped').sort((a, b) => b[3] - a[3] || a[0].localeCompare(b[0]));

export async function sweepWaterSystems(job: Job, ctx: JobContext): Promise<JobOutcome> {
  const { db } = ctx;
  const cycle = String(job.payload.cycle ?? quarterOf());
  const [{ WS_ROWS }, { US_ROWS }] = await Promise.all([import('../waterSystems.data.js'), import('../usCatalog.data.js')]);
  const states = new Map(US_STATES.map((s) => [s.abbr, s.name]));
  const list = systemsToSearch(WS_ROWS);
  const done = new Set((await allById<{ id: number; dedupe_key: string }>((after) => db.from('gis_jobs').select('id, dedupe_key').like('dedupe_key', `ws:${cycle}:%`).gt('id', after).order('id').limit(1000))).map((r) => r.dedupe_key));
  const known = new Set([...US_ROWS.map((r) => service(r[1])), ...SOURCES.flatMap((s) => s.layers.map((l) => service(l.url ?? '')))]);
  let searched = 0, queued = 0;
  for (const s of list) {
    const key = `ws:${cycle}:${s[0]}`;
    if (done.has(key)) continue;
    if (Date.now() > ctx.deadline - 30_000) return { status: 'continue', payload: { cycle }, result: { cycle, searched, queued, left: list.length - done.size - searched } };
    const q = systemQuery(s[1], states.get(s[2]), s[2]);
    const found: ReturnType<typeof localServices> = []; let total = 0;
    if (q) {
      const d = await fetchJson(`https://www.arcgis.com/sharing/rest/search?${new URLSearchParams({ q, num: '100', start: '1', f: 'json' })}`, {}, 12_000_000, 40_000, 2) as { results?: unknown[]; total?: number; error?: { message?: string } };
      if (/too many requests/i.test(d.error?.message ?? '')) throw new RetryLater('ArcGIS Online asked to slow down.', 15 * 60_000);
      if (!Array.isArray(d.results)) throw new Error(d.error?.message ?? 'ArcGIS Online gave no results');
      total = d.total ?? 0;
      found.push(...localServices((d.results as { extent?: number[][] }[]).filter((x) => x.extent?.length && centredIn(x.extent, s[4])), known));
      await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
    let n = 0;
    for (const f of found) {
      if (await enqueueOnce(db, 'inspect_layer', `inspect:${layerIdFor(f.url)}`, { url: f.url, title: f.title, owner: f.owner, via: 'water_system', license: f.license, system: s[0] }, { priority: 6, by: 'water_system' })) n++;
      known.add(service(f.url));
    }
    const now = new Date().toISOString();
    await db.from('gis_jobs').insert({ kind: 'ws_system', dedupe_key: key, status: 'done', payload: { cycle, system: s[0], name: s[1], st: s[2], pop: s[3], mains: s[5] }, result: { searched: !!q, matched: total, local: found.length, queued: n }, created_by: 'water_system', created_at: now, started_at: now, finished_at: now });
    searched++; queued += n;
  }
  return { status: 'done', result: { cycle, searched, queued, finished: true } };
}

/** For the operations center: the measurement by state, the largest systems without mapped mains, and the search's progress. */
export async function systemsProgress(db: Db) {
  const { WS_ROWS, WS_STATES, WS_AS_OF } = await import('../waterSystems.data.js');
  const cycle = quarterOf();
  const list = systemsToSearch(WS_ROWS);
  type R = { payload: { system: string; name: string; st: string; pop: number }; result: { local: number; queued: number }; finished_at: string };
  const [rows, srcs, insp] = await Promise.all([
    allRows<R>((a, b) => db.from('gis_jobs').select('payload, result, finished_at').eq('kind', 'ws_system').like('dedupe_key', `ws:${cycle}:%`).order('id', { ascending: false }).range(a, b)),
    allRows<{ review_status: string }>((a, b) => db.from('public_gis_sources').select('review_status').eq('discovered_via', 'water_system').order('layer_id').range(a, b)),
    allRows<{ status: string }>((a, b) => db.from('gis_jobs').select('status').eq('kind', 'inspect_layer').eq('created_by', 'water_system').order('id').range(a, b)),
  ]);
  const count = <T,>(xs: T[], f: (x: T) => string) => xs.reduce((m, x) => ({ ...m, [f(x)]: (m[f(x)] ?? 0) + 1 }), {} as Record<string, number>);
  const r = rows;
  return {
    asOf: WS_AS_OF, states: WS_STATES, totals: stateTotals(WS_ROWS),
    largestMissing: list.slice(0, 40).map((s) => ({ id: s[0], name: s[1], st: s[2], pop: s[3], mains: s[5], status: statusOf(s[5], s[3]), modeled: !!s[7] })),
    search: {
      cycle, systems: list.length, searched: r.length, servicesFound: r.reduce((s, x) => s + (x.result?.local ?? 0), 0), queued: r.reduce((s, x) => s + (x.result?.queued ?? 0), 0),
      lastAt: r[0]?.finished_at ?? null, inspections: count(insp, (x) => x.status), layers: count(srcs, (x) => x.review_status),
      recent: r.slice(0, 15).map((x) => ({ name: x.payload.name, st: x.payload.st, pop: x.payload.pop, found: x.result?.local ?? 0, queued: x.result?.queued ?? 0, at: x.finished_at })),
    },
  };
}
