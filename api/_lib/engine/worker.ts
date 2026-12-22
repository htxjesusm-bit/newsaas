/**
 * Worker entry and scheduler. Called by pg_cron (every 10 minutes, header x-worker-token) and by the daily Vercel
 * cron (Bearer CRON_SECRET). Each call queues the hourly scheduling job once, then works the queue for up to
 * WORKER_BUDGET_MS. Nothing here needs a signed-in user, a browser or Claude Code.
 */
import type { VercelRequest } from '@vercel/node';
import { timingSafeEqual } from 'node:crypto';
import { checkSources, type Db } from '../gisStore.js';
import { conflateJob } from './conflate.js';
import { discoverDataGov, discoverState, inspectJob, queueDiscovery } from './discovery.js';
import { quarterOf, sweepHomes } from './homes.js';
import { sweepNeighborhoods } from './hoodSweep.js';
import { cycleOf, sweepLandGaps } from './gaps.js';
import { harvestJob } from './harvest.js';
import { sweepWaterSystems } from './systems.js';
import { allRows, enqueue, enqueueOnce, runWorker, SLOW_DB_MS, type Handler, type Job, type JobContext, type JobKind, type JobOutcome } from './jobs.js';
import { US_STATES } from './states.js';

export const WORKER_BUDGET_MS = 240_000;
const DAY = 24 * 3600_000;
/** States swept per scheduling run (hourly): every state is searched again about every 30 days at 2 per hour. */
const STATES_PER_RUN = 2;
const RESWEEP_MS = 30 * DAY;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** True when the request comes from the database scheduler or the hosting cron. */
export async function workerAuthorized(req: VercelRequest, db: Db): Promise<boolean> {
  const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (bearer && process.env.CRON_SECRET && same(bearer, process.env.CRON_SECRET)) return true;
  const tok = req.headers['x-worker-token'];
  if (typeof tok !== 'string' || tok.length < 32) return false;
  const { data } = await db.from('gis_worker_config').select('token').eq('id', true).maybeSingle();
  return !!data?.token && same(tok, String(data.token));
}

export async function scheduleRefresh(_job: Job, { db }: JobContext): Promise<JobOutcome> {
  const now = Date.now();
  const result: Record<string, unknown> = {};
  // 1. Refresh approved sources that an administrator chose to collect. Others are shown live and never copied.
  const due = await allRows<{ layer_id: string; last_harvest_at: string | null; refresh_hours: number | null }>((a, b) => db.from('public_gis_sources').select('layer_id, last_harvest_at, refresh_hours')
    .eq('review_status', 'approved').eq('kind', 'discovered').neq('license_status', 'restricted').not('last_harvest_at', 'is', null).order('layer_id').range(a, b));
  let harvests = 0;
  for (const s of due) {
    const last = s.last_harvest_at ? Date.parse(s.last_harvest_at) : 0;
    if (now - last < Math.max(24, s.refresh_hours ?? 168) * 3600_000) continue;
    if (await enqueue(db, 'harvest_layer', `harvest:${s.layer_id}`, { layerId: s.layer_id }, { priority: 5, by: 'schedule' })) harvests++;
  }
  result.harvestsQueued = harvests;
  // 2. Discovery sweep: the states searched longest ago (or never).
  const { data: cells } = await db.from('public_gis_discovery_cells').select('cell, searched_at').in('cell', US_STATES.map((s) => `state:${s.abbr}`));
  const seen = new Map<string, number>((cells ?? []).map((c: { cell: string; searched_at: string }) => [c.cell.slice(6), Date.parse(c.searched_at)]));
  const states = US_STATES.map((s) => s.abbr).filter((a) => now - (seen.get(a) ?? 0) > RESWEEP_MS).sort((a, b) => (seen.get(a) ?? 0) - (seen.get(b) ?? 0)).slice(0, STATES_PER_RUN);
  // 3. data.gov weekly.
  const { data: dg } = await db.from('public_gis_discovery_cells').select('searched_at').eq('cell', 'datagov').maybeSingle();
  const dataGov = !dg || now - Date.parse(dg.searched_at) > 7 * DAY;
  result.discoveryQueued = await queueDiscovery(db, states, 'schedule', dataGov);
  result.states = states;
  if (dataGov) await db.from('public_gis_discovery_cells').upsert({ cell: 'datagov', searched_at: new Date().toISOString(), layer_ids: [] });
  // 4. Source health once a day.
  await enqueueOnce(db, 'probe_sources', `probe:${new Date().toISOString().slice(0, 10)}`, {}, { priority: 4, by: 'schedule' });
  return { status: 'done', result };
}

const probe: Handler = async (_job, { db }) => {
  const r = await checkSources(db, 80);
  return { status: 'done', result: { checked: r.length, down: r.filter((x) => x.status === 'down').map((x) => x.layerId).slice(0, 50) } };
};

export const HANDLERS: Partial<Record<JobKind, Handler>> = {
  schedule_refresh: scheduleRefresh, discover_state: discoverState, discover_datagov: discoverDataGov, inspect_layer: inspectJob,
  harvest_layer: harvestJob, conflate_area: conflateJob, probe_sources: probe, sweep_land_gaps: sweepLandGaps, sweep_homes: sweepHomes,
  sweep_water_systems: sweepWaterSystems, sweep_neighborhoods: sweepNeighborhoods,
};

/** One worker run: queue this hour's scheduling job, then work the queue. */
export async function workerTick(db: Db, budgetMs = WORKER_BUDGET_MS) {
  const hour = new Date().toISOString().slice(0, 13), asked = Date.now();
  await enqueueOnce(db, 'schedule_refresh', `schedule:${hour}`, {}, { priority: 1, by: 'schedule' });
  // Two small questions that take this long mean a busy database: leave it to the people using the app.
  if (Date.now() - asked > SLOW_DB_MS) { console.warn(`[gis-worker] stood down: the database took ${Date.now() - asked} ms`); return { busy: true }; }
  // A new search of land without records every month; an unfinished cycle carries on from its last county.
  const cycle = cycleOf();
  await enqueueOnce(db, 'sweep_land_gaps', `gaps:${cycle}`, { cycle }, { priority: 7, by: 'schedule' });
  // Every home, every quarter: residential buildings square by square, against the records the map shows around them.
  await enqueueOnce(db, 'sweep_homes', `homes:${quarterOf()}`, { cycle: quarterOf() }, { priority: 8, by: 'schedule' });
  // Utility by utility, every quarter: each water system without mapped mains is searched for under its own name.
  await enqueueOnce(db, 'sweep_water_systems', `ws:${quarterOf()}`, { cycle: quarterOf() }, { priority: 7, by: 'schedule' });
  // Every neighborhood: areas a publisher did not answer for, and areas that newly approved layers reach, every week.
  const week = `${cycle}-${Math.floor(new Date().getUTCDate() / 7)}`;
  await enqueueOnce(db, 'sweep_neighborhoods', `hoods:${week}`, { cycle: week }, { priority: 7, by: 'schedule' });
  return runWorker(db, HANDLERS, budgetMs);
}
