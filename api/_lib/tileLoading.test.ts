import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tileAction } from './tileAction';
import { layerTile } from './gisFetch';
import { LAYER_INDEX } from './gisRegistry';
import { _resetStore, toRows } from './gisStore';
import { inBackground } from './background';

const feature = (id: number) => ({ attributes: { OBJECTID: id }, geometry: { paths: [[[-95.37, 29.76], [-95.369, 29.761]]] } });
const point = (id: number) => ({ attributes: { OBJECTID: id }, geometry: { x: -95.37, y: 29.76 } });
const CONTEXT = Symbol.for('@vercel/request-context');
const g = globalThis as unknown as Record<symbol, unknown>;

/** Fake database: no tile cached; writes never finish unless `hang` is false. Counts reads. */
function fakeDb(opts: { readError?: boolean; hang?: boolean } = {}) {
  const calls = { reads: 0, writes: 0 };
  const db = {
    rpc: () => (opts.hang ? new Promise(() => {}) : Promise.resolve({ data: 1, error: null })),
    from: () => {
      const q = {
        select: () => q, eq: () => q, in: () => q,
        then: (done: (v: unknown) => void) => { calls.reads++; done(opts.readError ? { data: null, error: { message: 'connection reset' } } : { data: [], error: null }); },
        upsert: () => { calls.writes++; return opts.hang ? new Promise(() => {}) : Promise.resolve({ error: null }); },
      };
      return q;
    },
  };
  return { db: db as never, calls };
}

describe('tile loading speed', () => {
  beforeEach(() => _resetStore());
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); delete g[CONTEXT]; });

  it('hands each layer on as soon as it is ready: a slow publisher does not hold back the others', async () => {
    const slowUrl = LAYER_INDEX.get('coh-water-main')!.url ?? 'missing';
    vi.stubGlobal('fetch', async (url: string) => {
      if (String(url).startsWith(slowUrl)) { await new Promise((r) => setTimeout(r, 300)); return Response.json({ features: [feature(1)] }); }
      return Response.json({ features: [point(2)] });
    });
    const order: [string, number][] = []; const t0 = Date.now();
    const out = await tileAction({ z: 16, x: 15406, y: 27090, layers: ['coh-water-main', 'coh-hydrant'] }, null, (id) => order.push([id, Date.now() - t0]));
    expect(order.map(([id]) => id)).toEqual(['coh-hydrant', 'coh-water-main']);
    expect(order[0][1]).toBeLessThan(200); // the fast layer arrived well before the slow one finished
    expect(Object.keys(out.results).sort()).toEqual(['coh-hydrant', 'coh-water-main']);
    expect(out.results['coh-water-main'].records).toHaveLength(1);
  });

  it('answers a freshly fetched tile without waiting for the database writes (they finish after the answer)', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ features: [feature(3)] }));
    const later: Promise<unknown>[] = [];
    g[CONTEXT] = { get: () => ({ waitUntil: (p: Promise<unknown>) => later.push(p) }) };
    const { db, calls } = fakeDb({ hang: true });
    const t0 = Date.now();
    const r = await layerTile(LAYER_INDEX.get('coh-water-main')!, 'official_record', 16, 15407, 27091, db);
    expect(Date.now() - t0).toBeLessThan(1000); // previously up to 4 s
    expect(r.records).toHaveLength(1);
    expect(calls.writes).toBe(1);
    expect(later).toHaveLength(1); // the writes were handed to the platform to finish
  });

  it('without a platform to finish them, still waits for the writes (bounded), as before', () => {
    expect(inBackground(Promise.resolve())).toBe(false);
  });

  it('a database fault pauses the tile cache for a minute only, not for the life of the server', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T08:00:00Z'));
    vi.stubGlobal('fetch', async () => Response.json({ features: [feature(4)] }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const layer = LAYER_INDEX.get('coh-water-main')!;
    const bad = fakeDb({ readError: true });
    await layerTile(layer, 'official_record', 16, 15408, 27092, bad.db);
    expect(bad.calls.reads).toBe(1);
    const good = fakeDb();
    await layerTile(layer, 'official_record', 16, 15408, 27093, good.db);
    expect(good.calls.reads).toBe(0); // paused
    vi.setSystemTime(new Date('2026-12-14T08:01:05Z'));
    await layerTile(layer, 'official_record', 16, 15408, 27094, good.db);
    expect(good.calls.reads).toBe(1); // tried again
  });

  it('stores one row per source record even when a batch names a record twice', () => {
    const meta = { id: 'coh-water-main', sourceId: 'coh-water', agency: 'City of Houston', cls: 'official_record', confidence: 'recorded' };
    const r = (id: string, name: string) => ({ id, layer: 'water', noun: 'Water main', name, g: { t: 'l' as const, c: [[-95.37, 29.76], [-95.369, 29.761]] as [number, number][] }, a: {} });
    const rows = toRows(meta, [r('coh-water-main:7', 'first'), r('coh-water-main:8', 'other'), r('coh-water-main:7', 'second')]);
    expect(rows.map((x) => x.source_record_id).sort()).toEqual(['7', '8']);
    expect(rows.find((x) => x.source_record_id === '7')!.name).toBe('second');
  });
});
