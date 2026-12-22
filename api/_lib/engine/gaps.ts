/**
 * Background search of land without records. Once a month the worker starts a cycle that visits every county holding
 * squares with no public record, or no water, sewer or storm record, worst first. Inside each county's own squares it
 * asks ArcGIS Online for utility services of all 13 categories, and queues the services not seen before for the
 * normal inspection (`inspect_layer`). What inspection accepts waits for an administrator like any other find: the
 * sweep never approves, copies or invents a record.
 *
 * Progress is one `gap_county` row per county and cycle in gis_jobs, written as each county finishes, so a run that
 * stops for any reason resumes at the next county, and the operations center reads progress from the same rows.
 */
import { fetchJson } from '../publicGis.js';
import { SOURCES } from '../gisRegistry.js';
import type { Db } from '../gisStore.js';
import { allById, allRows, enqueueOnce, RetryLater, type Job, type JobContext, type JobOutcome } from './jobs.js';
import { layerIdFor } from './discovery.js';
import { US_STATES } from './states.js';
import { FIPS } from '../usCoverage.js';

/** Every utility category, never surface water, weather or planning maps. */
export const GAP_TERMS = '(water OR sewer OR storm OR stormwater OR sanitary OR wastewater OR hydrant OR manhole OR culvert OR "catch basin" OR electric OR power OR pipeline OR gas OR fiber OR telecom OR conduit OR "duct bank" OR pole OR handhole OR vault OR cabinet OR utilities OR utility) AND (type:"Feature Service" OR type:"Map Service")';
/**
 * One county's question. Searching by area alone returns worldwide datasets first (10,000 matches a county), so the
 * county is named, with its state, and only items centred inside the county's land are kept.
 */
export const gapQuery = (county: string, state: string, abbr: string) => `("${county.replace(/ (County|Parish|Borough|Census Area|Municipality|City and Borough|city)$/i, '').replace(/"/g, '')}") AND ("${state}" OR ${abbr}) AND ${GAP_TERMS}`;
const centredIn = (e: number[][], b: number[]) => { const x = (e[0][0] + e[1][0]) / 2, y = (e[0][1] + e[1][1]) / 2; return x >= b[0] - 0.2 && x <= b[2] + 0.2 && y >= b[1] - 0.2 && y <= b[3] + 0.2; };
/** A service spread over more than this many degrees is statewide or national: those are connected by hand. */
const MAX_SPAN = 4;
const PAUSE_MS = 400;

type Run = [number, number, number, string, number];
export interface GapCounty { id: string; bbox: [number, number, number, number]; empty: number; noPipes: number; squares: number }

/** Counties with land lacking records, worst first, each with the box around its squares (from the land audit). */
export function gapCounties(grid: Run[], short: Map<string, number> = new Map()): GapCounty[] {
  const by = new Map<string, GapCounty>();
  for (const [x, y, n, id, m] of grid) {
    const c = by.get(id) ?? by.set(id, { id, bbox: [Infinity, Infinity, -Infinity, -Infinity], empty: 0, noPipes: 0, squares: 0 }).get(id)!;
    c.squares += n; if (!m) c.empty += n; else if (!(m & 7)) c.noPipes += n;
    c.bbox = [Math.min(c.bbox[0], x / 10), Math.min(c.bbox[1], y / 10), Math.max(c.bbox[2], (x + n) / 10), Math.max(c.bbox[3], (y + 1) / 10)];
  }
  // `short`: neighborhoods still lacking a utility along their streets. Counties with the most of them go first.
  const need = (c: GapCounty) => short.get(c.id) ?? 0;
  return [...by.values()].filter((c) => c.empty + c.noPipes > 0 || need(c) > 0).sort((a, b) => need(b) - need(a) || b.empty + b.noPipes - (a.empty + a.noPipes) || a.id.localeCompare(b.id))
    .map((c) => ({ ...c, bbox: c.bbox.map((v) => Math.round(v * 10) / 10) as GapCounty['bbox'] }));
}

const service = (u: string) => u.toLowerCase().replace(/\/$/, '').replace(/\/\d+$/, '');
export const cycleOf = (d = new Date()) => d.toISOString().slice(0, 7);

/** Items from one ArcGIS Online answer that are local services not already known. */
export function localServices(results: { url?: string; title?: string; owner?: string; extent?: number[][]; licenseInfo?: string }[], known: Set<string>) {
  return results.flatMap((r) => {
    const url = String(r.url ?? '').replace(/^http:/, 'https:').replace(/\/$/, ''), e = r.extent;
    if (!/^https:\/\/[^/]+\/.*\/(FeatureServer|MapServer)(\/\d+)?$/i.test(url) || !e?.length) return [];
    if (e[1][0] - e[0][0] > MAX_SPAN || e[1][1] - e[0][1] > MAX_SPAN || known.has(service(url))) return [];
    return [{ url, title: String(r.title ?? '').slice(0, 200), owner: String(r.owner ?? '').slice(0, 120), license: String(r.licenseInfo ?? '').slice(0, 300) || null }];
  });
}

export async function sweepLandGaps(job: Job, ctx: JobContext): Promise<JobOutcome> {
  const { db } = ctx;
  const cycle = String(job.payload.cycle ?? cycleOf());
  const [{ GRID }, { US_ROWS }, { COUNTIES }] = await Promise.all([import('../usGrid.data.js'), import('../usCatalog.data.js'), import('../usCoverage.data.js')]);
  const names = new Map(COUNTIES.map((c) => [c[0], c[1]])), states = new Map(US_STATES.map((s) => [s.abbr, s.name]));
  const { shortAreas } = await import('../neighborhoods.js');
  const list = gapCounties(GRID as Run[], shortAreas());
  const done = new Set((await allById<{ id: number; dedupe_key: string }>((after) => db.from('gis_jobs').select('id, dedupe_key').like('dedupe_key', `gap:${cycle}:%`).gt('id', after).order('id').limit(1000))).map((r) => r.dedupe_key));
  const known = new Set([...US_ROWS.map((r) => service(r[1])), ...SOURCES.flatMap((s) => s.layers.map((l) => service(l.url ?? '')))]);
  let searched = 0, queued = 0;
  for (const c of list) {
    const key = `gap:${cycle}:${c.id}`;
    if (done.has(key)) continue;
    if (Date.now() > ctx.deadline - 30_000) return { status: 'continue', payload: { cycle }, result: { cycle, searched, queued, left: list.length - done.size - searched } };
    const found: ReturnType<typeof localServices> = []; let total = 0;
    const abbr = FIPS[c.id.slice(0, 2)] ?? '';
    for (let start = 1; start > 0 && start <= 201;) {
      const d = await fetchJson(`https://www.arcgis.com/sharing/rest/search?${new URLSearchParams({ q: gapQuery(names.get(c.id) ?? c.id, states.get(abbr) ?? abbr, abbr), num: '100', start: String(start), f: 'json' })}`, {}, 12_000_000, 40_000, 2) as { results?: []; total?: number; nextStart?: number; error?: { message?: string } };
      if (/too many requests/i.test(d.error?.message ?? '')) throw new RetryLater('ArcGIS Online asked to slow down.', 15 * 60_000);
      if (!Array.isArray(d.results)) throw new Error(d.error?.message ?? 'ArcGIS Online gave no results');
      total = d.total ?? 0; start = d.nextStart ?? -1;
      found.push(...localServices((d.results as { extent?: number[][] }[]).filter((x) => x.extent?.length && centredIn(x.extent, c.bbox)), known));
      await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
    let q = 0;
    for (const f of found) {
      // Once ever per service: a service inspected in an earlier cycle is not inspected again by the sweep.
      if (await enqueueOnce(db, 'inspect_layer', `inspect:${layerIdFor(f.url)}`, { url: f.url, title: f.title, owner: f.owner, via: 'land_gap', license: f.license, county: c.id }, { priority: 6, by: 'land_gap' })) q++;
      known.add(service(f.url));
    }
    const now = new Date().toISOString();
    await db.from('gis_jobs').insert({ kind: 'gap_county', dedupe_key: key, status: 'done', payload: { cycle, county: c.id, bbox: c.bbox, empty: c.empty, noPipes: c.noPipes }, result: { matched: total, local: found.length, queued: q }, created_by: 'land_gap', started_at: now, finished_at: now });
    searched++; queued += q;
  }
  return { status: 'done', result: { cycle, searched, queued, finished: true } };
}

/** Sweep progress for the operations center: this cycle's counties, finds and what inspection made of them. */
export async function gapProgress(db: Db) {
  const cycle = cycleOf();
  const { GRID } = await import('../usGrid.data.js');
  const { shortAreas } = await import('../neighborhoods.js');
  const list = gapCounties(GRID as Run[], shortAreas());
  type R = { payload: { county: string }; result: { matched: number; local: number; queued: number }; finished_at: string };
  const [rows, srcs, insp] = await Promise.all([
    allRows<R>((a, b) => db.from('gis_jobs').select('payload, result, finished_at').eq('kind', 'gap_county').like('dedupe_key', `gap:${cycle}:%`).order('id', { ascending: false }).range(a, b)),
    allRows<{ review_status: string }>((a, b) => db.from('public_gis_sources').select('review_status').eq('discovered_via', 'land_gap').order('layer_id').range(a, b)),
    allRows<{ status: string }>((a, b) => db.from('gis_jobs').select('status').eq('kind', 'inspect_layer').eq('created_by', 'land_gap').order('id').range(a, b)),
  ]);
  const count = <T,>(xs: T[], f: (x: T) => string) => xs.reduce((m, x) => ({ ...m, [f(x)]: (m[f(x)] ?? 0) + 1 }), {} as Record<string, number>);
  const r = rows;
  return {
    cycle, counties: list.length, searched: r.length, servicesFound: r.reduce((s, x) => s + (x.result?.local ?? 0), 0), queued: r.reduce((s, x) => s + (x.result?.queued ?? 0), 0),
    lastAt: r[0]?.finished_at ?? null, inspections: count(insp, (x) => x.status), layers: count(srcs, (x) => x.review_status),
    recent: r.slice(0, 15).map((x) => ({ county: x.payload.county, found: x.result?.local ?? 0, queued: x.result?.queued ?? 0, at: x.finished_at })),
  };
}
