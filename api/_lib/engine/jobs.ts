/**
 * Background job queue (table gis_jobs, migration 20261214000002). The worker claims due jobs with SKIP LOCKED, runs
 * each handler with a deadline, and records the result. Failures retry with exponential backoff up to max_attempts,
 * then stay as failed for the operations center. A handler that runs out of time returns `continue` with its cursor
 * and the same job is queued again, so large harvests proceed over many runs without repeating work.
 *
 * The worker is started by pg_cron in the database every 10 minutes (migration 20261214000003) and by the daily
 * Vercel cron; it never depends on a browser or on Claude Code.
 */
import { createHash } from 'node:crypto';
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
/** `deadline` moves to "now" when the database slows down: long jobs read it again for every step (`ctx.deadline`). */
export interface JobContext { db: Db; readonly deadline: number }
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
 * Reads the finished searches with these exact keys, newest first: 100 keys a question, 6 questions at a time. The job
 * table has an index for the key; asking for every key that starts a certain way reads the whole table, which runs into
 * the database's time limit. An answer cut at 1,000 rows (an item searched many times) is asked for again in halves.
 */
export async function byKeys<T extends { finished_at: string }>(db: Db, columns: string, keys: string[]): Promise<T[]> {
  const out: T[] = [], parts: string[][] = [];
  for (let i = 0; i < keys.length; i += 100) parts.push(keys.slice(i, i + 100));
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let part = parts.pop(); part; part = parts.pop()) {
      const { data, error } = await db.from('gis_jobs').select(columns).in('dedupe_key', part);
      if (error) throw new Error(error.message);
      if ((data ?? []).length >= 1000 && part.length > 1) parts.push(part.slice(0, part.length >> 1), part.slice(part.length >> 1));
      else out.push(...((data ?? []) as unknown as T[]));
    }
  }));
  return out.sort((a, b) => (b.finished_at ?? '').localeCompare(a.finished_at ?? ''));
}

/** The inspections a search asked for, by outcome. Counted by status first: the job table has an index for that, and none for who asked. */
export async function inspectionsBy(db: Db, by: string, asked: number): Promise<{ queued: number; failed: number; done: number }> {
  const [queued, failed] = await Promise.all([['queued', 'running'], ['failed']].map(async (status) => {
    const { count, error } = await db.from('gis_jobs').select('id', { count: 'exact', head: true }).in('status', status).eq('kind', 'inspect_layer').eq('created_by', by);
    if (error) throw new Error(error.message || 'the inspections were not counted');
    return count ?? 0;
  }));
  return { queued, failed, done: Math.max(0, asked - queued - failed) };
}

/**
 * Works through a long list over many runs. The job keeps its place (`next`) with a mark of the list it belongs to; a list
 * that has changed since is walked from the top. Finished items are skipped: 100 at a time are looked up by their exact
 * keys, which the job table has an index for. Asking for every key that starts a certain way reads the whole table, and
 * leaves the database no room for sign-in and saved work. Returns the place to keep, or null when the list is finished.
 */
export async function walkList<T>(job: Job, ctx: JobContext, list: T[], keyOf: (item: T) => string, margin: number, visit: (item: T, key: string) => Promise<void>): Promise<{ next: number; mark: string } | null> {
  const keys = list.map(keyOf), mark = createHash('sha1').update(keys.join()).digest('hex').slice(0, 16);
  const late = () => Date.now() > ctx.deadline - margin;
  let next = job.payload.mark === mark ? Number(job.payload.next ?? 0) : 0, known = next, done = new Set<string>();
  for (; next < list.length; next++) {
    if (next >= known && !late()) {
      const { data, error } = await ctx.db.from('gis_jobs').select('dedupe_key').in('dedupe_key', keys.slice(next, next + 100));
      if (error) throw new Error(error.message);
      done = new Set(((data ?? []) as { dedupe_key: string }[]).map((r) => r.dedupe_key)); known = next + 100;
    }
    if (late()) return { next, mark };
    if (!done.has(keys[next])) await visit(list[next], keys[next]);
  }
  return null;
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

/** The database as one run sees it: every question is counted and timed, and a slow answer is reported at once. */
function metered(db: Db, used: Record<string, [n: number, ms: number, longest: number]>, slow: (what: string, ms: number) => void): Db {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const watch = (q: any, what: string, t0: number): any => {
    const seen: any = new Proxy(q, { get(target, prop) {
      const v = target[prop];
      if (typeof v !== 'function') return v;
      if (prop === 'then') return (ok?: (r: unknown) => unknown, no?: (e: unknown) => unknown) => {
        const note = () => { const ms = Date.now() - t0, u = (used[what] ??= [0, 0, 0]); u[0]++; u[1] += ms; u[2] = Math.max(u[2], ms); if (ms > SLOW_DB_MS) slow(what, ms); };
        return target.then((r: unknown) => { note(); return ok ? ok(r) : r; }, (e: unknown) => { note(); if (no) return no(e); throw e; });
      };
      return (...a: unknown[]) => { const r = v.apply(target, a); return r === target ? seen : typeof r?.then === 'function' ? watch(r, what.includes(' ') ? what : `${what} ${String(prop)}`, t0) : r; };
    } });
    return seen;
  };
  /* eslint-enable @typescript-eslint/no-explicit-any */
  return { from: (t) => watch(db.from(t), t, Date.now()), ...(db.rpc ? { rpc: (fn: string, args: object) => { const t0 = Date.now(); return watch(db.rpc!(fn, args), `${fn} call`, t0); } } : {}) };
}

/**
 * Runs due jobs until the time budget is spent, or until the database is slow or fails to answer (`busy`): jobs under way
 * stop at their next step, and the rest waits for the next run, in 10 minutes. `concurrency` jobs run at a time; each gets
 * the remaining time as its deadline (minus a margin to write its result). Returns a short report, which is also logged:
 * what was asked of the database, how often, and how long it took.
 */
export async function runWorker(raw: Db, handlers: Partial<Record<JobKind, Handler>>, budgetMs: number, concurrency = 2) {
  const began = Date.now(), stop = began + budgetMs;
  const report = { done: 0, continued: 0, retried: 0, failed: 0, busy: false, kinds: {} as Record<string, number>, db: {} as Record<string, [n: number, ms: number, longest: number]> };
  const db = metered(raw, report.db, (what, ms) => { if (!report.busy) console.warn(`[gis-worker] stopping ${Math.round((Date.now() - began) / 1000)} s into the run: ${what} took ${ms} ms`); report.busy = true; });
  const ctx: JobContext = { db, get deadline() { return report.busy ? 0 : stop - 15_000; } };
  while (!report.busy && Date.now() < stop - 20_000) {
    const { data, error } = await db.rpc!('gis_claim_jobs', { n: concurrency, lease_seconds: Math.ceil(budgetMs / 1000) + 60 });
    if (error) { console.warn(`[gis-worker] stood down, could not claim jobs: ${error.message}`); report.busy = true; break; }
    const jobs = (data ?? []) as Job[];
    if (!jobs.length) break;
    await Promise.all(jobs.map(async (job) => {
      report.kinds[job.kind] = (report.kinds[job.kind] ?? 0) + 1;
      const h = handlers[job.kind];
      const now = new Date().toISOString();
      try {
        if (!h) throw new Error(`No handler for ${job.kind}.`);
        const out = await h(job, ctx);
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
  const heaviest = Object.entries(report.db).sort((a, b) => b[1][1] - a[1][1]).slice(0, 12);
  console.info(`[gis-worker] ${JSON.stringify({ seconds: Math.round((Date.now() - began) / 1000), busy: report.busy, kinds: report.kinds, db: Object.fromEntries(heaviest) })}`);
  return report;
}

/** Records an administrator's action in the job history (processing history in the operations center). */
export async function logAdminAction(db: Db, by: string, summary: string, detail: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  await db.from('gis_jobs').insert({ kind: 'admin_action', status: 'done', payload: { summary, ...detail }, created_by: by, started_at: now, finished_at: now, result: { summary } });
}
