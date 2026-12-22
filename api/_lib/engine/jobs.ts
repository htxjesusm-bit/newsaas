/**
 * Background job queue (table gis_jobs, migration 20261214000002). The worker claims due jobs with SKIP LOCKED, runs
 * each handler with a deadline, and records the result. Failures retry with exponential backoff up to max_attempts,
 * then stay as failed for the operations center. A handler that runs out of time returns `continue` with its cursor
 * and the same job is queued again, so large harvests proceed over many runs without repeating work.
 *
 * The worker is started by pg_cron in the database every 10 minutes (migration 20261214000003) and by the daily
 * Vercel cron; it never depends on a browser or on Claude Code.
 */
import type { Db } from '../gisStore.js';

export type JobKind =
  | 'discover_state' | 'discover_datagov' | 'inspect_layer' | 'harvest_layer' | 'probe_sources'
  | 'conflate_area' | 'schedule_refresh' | 'admin_action' | 'sweep_land_gaps' | 'gap_county'
  | 'sweep_homes' | 'homes_square' | 'homes_total' | 'sweep_water_systems' | 'ws_system'
  | 'sweep_neighborhoods' | 'hood_area';
export interface Job { id: number; kind: JobKind; payload: Record<string, unknown>; attempts: number; max_attempts: number; dedupe_key?: string | null }
export type JobOutcome =
  | { status: 'done'; result?: Record<string, unknown> }
  | { status: 'continue'; payload: Record<string, unknown>; result?: Record<string, unknown> };
export interface JobContext { db: Db; deadline: number }
export type Handler = (job: Job, ctx: JobContext) => Promise<JobOutcome>;

export class RetryLater extends Error { constructor(message: string, public readonly delayMs: number) { super(message); } }

/** Queues a job unless one with the same key is waiting or running. Returns the id, or null when skipped. */
export async function enqueue(db: Db, kind: JobKind, key: string | null, payload: Record<string, unknown> = {}, opts: { priority?: number; after?: Date; by?: string } = {}): Promise<number | null> {
  const { data, error } = await db.rpc!('gis_enqueue', { job_kind: kind, key, job_payload: payload, job_priority: opts.priority ?? 5, after: (opts.after ?? new Date()).toISOString(), by_whom: opts.by ?? null });
  if (error) throw new Error(`Could not queue ${kind}: ${error.message}`);
  return data === null || data === undefined ? null : Number(data);
}

/** Every row of a query, page by page: the database answers at most 1,000 rows at a time whatever limit is asked. The query must have a fixed order. */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error?: { message: string } | null }>, max = 200_000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

/**
 * Every row of a long list, in id order. Each page starts after the last row of the one before. With a growing offset the
 * database reads the table from its start again for every page, which leaves it no room for sign-in and saved work.
 */
export async function allById<T extends { id: number }>(page: (after: number) => PromiseLike<{ data: unknown[] | null; error?: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const { data, error } = await page(out.at(-1)?.id ?? 0);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if ((data ?? []).length < 1000) return out;
  }
}

/** Queues a job only if no job with this key was ever queued (for once-per-hour / once-per-day work). */
export async function enqueueOnce(db: Db, kind: JobKind, key: string, payload: Record<string, unknown> = {}, opts: { priority?: number; by?: string } = {}) {
  const { data, error } = await db.from('gis_jobs').select('id').eq('dedupe_key', key).limit(1);
  if (error) throw new Error(`Could not look up ${key}: ${error.message}`); // not knowing is not "never queued"
  if (data?.length) return null;
  return enqueue(db, kind, key, payload, opts);
}

/** Backoff after the n-th failed attempt: 2, 8, 32 … minutes, at most 12 hours. */
export const backoffMs = (attempt: number) => Math.min(12 * 3600_000, 2 * 60_000 * 4 ** Math.max(0, attempt - 1));

/** Taking a job needs milliseconds. A database that needs longer than this is busy, and people using the app come first. */
export const SLOW_DB_MS = 2000;

/**
 * Runs due jobs until the time budget is spent, or until the database is slow or fails to answer (`busy`): the rest waits
 * for the next run, in 10 minutes. `concurrency` jobs run at a time; each gets the remaining time as
 * its deadline (minus a margin to write its result). Returns a short report.
 */
export async function runWorker(db: Db, handlers: Partial<Record<JobKind, Handler>>, budgetMs: number, concurrency = 4) {
  const stop = Date.now() + budgetMs;
  const report = { done: 0, continued: 0, retried: 0, failed: 0, busy: false, kinds: {} as Record<string, number> };
  while (!report.busy && Date.now() < stop - 20_000) {
    const asked = Date.now();
    const { data, error } = await db.rpc!('gis_claim_jobs', { n: concurrency, lease_seconds: Math.ceil(budgetMs / 1000) + 60 });
    if (error) { console.warn(`[gis-worker] stood down, could not claim jobs: ${error.message}`); report.busy = true; break; }
    if (Date.now() - asked > SLOW_DB_MS) { console.warn(`[gis-worker] standing down after this batch: the database took ${Date.now() - asked} ms`); report.busy = true; }
    const jobs = (data ?? []) as Job[];
    if (!jobs.length) break;
    await Promise.all(jobs.map(async (job) => {
      report.kinds[job.kind] = (report.kinds[job.kind] ?? 0) + 1;
      const h = handlers[job.kind];
      const now = new Date().toISOString();
      try {
        if (!h) throw new Error(`No handler for ${job.kind}.`);
        const out = await h(job, { db, deadline: stop - 15_000 });
        if (out.status === 'continue') {
          report.continued++;
          await db.from('gis_jobs').update({ status: 'queued', payload: out.payload, attempts: 0, locked_until: null, run_after: now, result: out.result ?? null, error: null }).eq('id', job.id);
        } else {
          report.done++;
          await db.from('gis_jobs').update({ status: 'done', finished_at: now, locked_until: null, result: out.result ?? null, error: null }).eq('id', job.id);
        }
      } catch (e) {
        const msg = (e instanceof Error ? e.message : String(e)).slice(0, 1000);
        const retry = job.attempts < job.max_attempts;
        if (retry) report.retried++; else report.failed++;
        console.error(`[gis-worker] ${job.kind} #${job.id} attempt ${job.attempts} failed: ${msg}`);
        const delay = e instanceof RetryLater ? e.delayMs : backoffMs(job.attempts);
        await db.from('gis_jobs').update(retry
          ? { status: 'queued', locked_until: null, run_after: new Date(Date.now() + delay).toISOString(), error: msg }
          : { status: 'failed', locked_until: null, finished_at: now, error: msg }).eq('id', job.id);
      }
    }));
  }
  return report;
}

/** Records an administrator's action in the job history (processing history in the operations center). */
export async function logAdminAction(db: Db, by: string, summary: string, detail: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  await db.from('gis_jobs').insert({ kind: 'admin_action', status: 'done', payload: { summary, ...detail }, created_by: by, started_at: now, finished_at: now, result: { summary } });
}
