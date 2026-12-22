import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogLayersFor, catalogStates } from './engine/serve';
import { cellOf } from './gisFetch';
import { _resetStore, coverage, loadDiscoveredCell, loadHealth } from './gisStore';
import { tileAction } from './tileAction';
import { US_ROWS } from './usCatalog.data';

vi.mock('node:dns/promises', () => ({ lookup: async () => [{ address: '93.184.215.14', family: 4 }] }));

/** The map while the database does not answer: every question to it has a time limit, and what was known still counts. */
type Answer = { data: unknown; error: unknown };
function database(answer: (table: string) => Answer | null) {
  const asked: string[] = [];
  const query = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'in', 'not', 'overlaps', 'limit', 'maybeSingle']) q[m] = () => q;
    q.then = (ok: (v: Answer) => unknown, no: (e: unknown) => unknown) => { asked.push(table); const a = answer(table); return (a ? Promise.resolve(a) : new Promise<Answer>(() => {})).then(ok, no); };
    return q;
  };
  return { db: { from: query, rpc: (fn: string) => query(fn) } as never, asked };
}
const silent = () => database(() => null);
const houston = cellOf(29.76, -95.37);

describe('a silent database', () => {
  let hour = 0;
  // Every test has an hour of its own, so the pauses one leaves behind are over when the next begins.
  beforeEach(() => { _resetStore(); vi.useFakeTimers(); vi.setSystemTime(Date.parse('2027-01-01T00:00:00Z') + ++hour * 3600_000); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
  /** Resolves to true when `p` settles within `ms` of simulated time. */
  const settles = async (p: Promise<unknown>, ms = 3000) => { let done = false; void p.then(() => { done = true; }, () => { done = true; }); await vi.advanceTimersByTimeAsync(ms); return done; };

  it.each<[string, number, (db: never) => Promise<unknown>]>([
    ['the review check', 3000, (db) => catalogStates(db, ['d-000000000001'])],
    ['the source list', 3000, (db) => loadHealth(db)],
    ['what is known about an area', 3000, (db) => loadDiscoveredCell(db, 'x', 1000)],
    ['the area search', 5500, (db) => catalogLayersFor(db, houston)], // next to a live search that gets five seconds
    ['record counts of an area', 11_000, (db) => coverage(db, [-95.4, 29.7, -95.3, 29.8])],
  ])('does not hold up %s', async (_name, within, ask) => {
    const { db, asked } = silent();
    expect(await settles(ask(db), within)).toBe(true);
    expect(asked).toHaveLength(1); // it was asked, and given up on
  });

  it('a layer withdrawn earlier stays withdrawn', async () => {
    const id = 'd-000000000002';
    const good = database(() => ({ data: [{ layer_id: id, review_status: 'rejected', last_harvest_at: null }], error: null }));
    expect((await catalogStates(good.db, [id])).get(id)?.review).toBe('rejected');
    vi.advanceTimersByTime(5 * 60_000);
    const later = catalogStates(silent().db, [id]);
    await vi.advanceTimersByTimeAsync(3000);
    expect((await later).get(id)?.review).toBe('rejected');
  });

  it('a layer collected in the store comes from its publisher when the store does not answer', async () => {
    const [id, url, title, , , layer] = US_ROWS.find((r) => /arcgis\/rest/i.test(r[1]) && r[7] === 'l')!;
    const { db, asked } = database((t) => (t === 'public_gis_sources' ? { data: [{ layer_id: id, review_status: 'approved', last_harvest_at: '2026-12-20T00:00:00Z' }], error: null } : t === 'public_gis_store_tile' ? null : { data: [], error: null }));
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ features: [{ attributes: { OBJECTID: 1 }, geometry: { paths: [[[-100, 40], [-100.001, 40]]] } }] }), { headers: { 'content-type': 'application/json' } }));
    try {
      const tile = tileAction({ z: 16, x: 14565, y: 24802, layers: [], discovered: [{ id, url, title, layer, noun: 'Water main', geometry: 'line' }] }, db, undefined, { keep: false });
      await vi.advanceTimersByTimeAsync(6000);
      const { results } = await tile;
      expect(asked).toContain('public_gis_store_tile');
      expect(results[id].error).toBeUndefined();
      expect(results[id].records).toHaveLength(1);
    } finally { vi.unstubAllGlobals(); }
  });

  it('is asked once for many tiles, and then left alone for a while', async () => {
    const { db, asked } = silent(), ids = ['d-000000000003', 'd-000000000004'];
    expect(await settles(Promise.all(Array.from({ length: 12 }, () => catalogStates(db, ids))))).toBe(true);
    expect(asked).toHaveLength(1);
    expect(await settles(catalogStates(db, ids), 0)).toBe(true); // no second wait
    expect(asked).toHaveLength(1);
  });

  it('a healthy database is asked once a minute for the layers of a state', async () => {
    const row = { layer_id: 'd-000000000005', url: 'https://gis.example.gov/arcgis/rest/services/Water/MapServer/1', title: 'Mains', provider: 'City', category: 'water', geometry_type: 'line', extent: [-96, 29, -95, 30], review_status: 'approved', last_harvest_at: null, meta: {}, inspection: { noun: 'Water main' } };
    const { db, asked } = database(() => ({ data: [row, { ...row, layer_id: 'd-000000000006', review_status: 'disabled' }], error: null }));
    for (let i = 0; i < 5; i++) {
      const r = await catalogLayersFor(db, houston);
      expect(r.layers.map((l) => [l.id, l.noun])).toEqual([['d-000000000005', 'Water main']]);
      expect([...r.blocked]).toEqual(['d-000000000006']);
    }
    expect((await catalogLayersFor(db, cellOf(32.78, -96.8))).layers).toHaveLength(0); // same state, another city
    expect(asked).toHaveLength(1);
    vi.advanceTimersByTime(61_000);
    await catalogLayersFor(db, houston);
    expect(asked).toHaveLength(2);
  });
});
