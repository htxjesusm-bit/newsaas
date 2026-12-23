import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifyPair, inches, material, type Candidate } from './conflate';
import { inspectLayer, layerIdFor } from './discovery';
import { geojsonRecords, harvestable, harvestJob } from './harvest';
import { sweepHomes } from './homes';
import { sweepLandGaps } from './gaps';
import { backoffMs, byKeys, enqueueOnce, runWorker, RetryLater, SLOW_DB_MS, walkList, type Job } from './jobs';
import { storeRowToRecord } from './serve';
import { statesAt, statesIn, US_STATES } from './states';
import { sweepWaterSystems } from './systems';
import { scheduleRefresh, workerAuthorized } from './worker';
import { geoPdfMarkers } from './documents';

// Test hosts resolve to a public documentation address (RFC 5737 would be refused as private, so a public one).
vi.mock('node:dns/promises', () => ({ lookup: async () => [{ address: '93.184.215.14', family: 4 }] }));

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** Tiny stand-in for the Supabase client: records updates and serves canned selects / rpc answers. */
function fakeDb(opts: { rpc?: (fn: string, args: Record<string, unknown>) => unknown; select?: (table: string) => unknown } = {}) {
  const updates: { table: string; patch: Record<string, unknown>; id?: unknown }[] = [];
  const inserts: { table: string; row: unknown }[] = [];
  const chain = (table: string, patch?: Record<string, unknown>) => {
    const c: Record<string, unknown> = {};
    const self = () => c;
    for (const k of ['select', 'eq', 'neq', 'in', 'like', 'limit', 'order', 'is', 'not', 'overlaps', 'contains', 'range', 'or', 'gte', 'lte']) c[k] = (...a: unknown[]) => { if (patch && k === 'eq' && a[0] === 'id') updates.push({ table, patch, id: a[1] }); else if (patch && k === 'eq') updates.push({ table, patch, id: a[1] }); return self(); };
    c.maybeSingle = async () => ({ data: opts.select?.(table) ?? null, error: null });
    c.then = (res: (v: unknown) => void) => res({ data: opts.select?.(table) ?? [], error: null });
    return c;
  };
  return {
    updates, inserts,
    from: (table: string) => ({
      select: () => chain(table), update: (patch: Record<string, unknown>) => chain(table, patch),
      insert: async (row: unknown) => { inserts.push({ table, row }); return { error: null }; }, upsert: async (row: unknown) => { inserts.push({ table, row }); return { error: null }; },
    }),
    rpc: async (fn: string, args: object) => ({ data: opts.rpc?.(fn, args as Record<string, unknown>) ?? null, error: null }),
  };
}

describe('states', () => {
  it('covers every state, DC and the territories with valid boxes', () => {
    expect(US_STATES).toHaveLength(56);
    for (const s of US_STATES) { expect(s.bbox[0]).toBeLessThan(s.bbox[2]); expect(s.bbox[1]).toBeLessThan(s.bbox[3]); }
    expect(statesAt(-95.37, 29.76)).toContain('TX');
    expect(statesAt(-122.42, 37.77)).toContain('CA');
    expect(statesIn([-74.1, 40.6, -73.9, 40.8])).toEqual(expect.arrayContaining(['NY', 'NJ']));
  });
});

describe('conflation rules', () => {
  const cand = (over: Partial<Candidate>): Candidate => ({ a_layer: 'A', a_id: '1', b_layer: 'B', b_id: '2', category: 'water', geometry: 'ST_LineString', distance_m: 2, hausdorff_m: 3, overlap_ratio: 0.95,
    a_attributes: {}, b_attributes: {}, a_updated: null, b_updated: null, ...over });

  it('reads sizes and materials as sources write them', () => {
    expect(inches('8 in')).toBe(8); expect(inches('12"')).toBe(12); expect(inches('UNK')).toBeNull();
    expect(material('DIP')).toBe('ductile iron'); expect(material('Ductile Iron')).toBe('ductile iron'); expect(material('UNK')).toBeNull(); expect(material('C900')).toBe('PVC');
  });
  it('calls a close, overlapping pair with matching size the same asset, and notes the newer source', () => {
    const r = classifyPair(cand({ a_attributes: { Diameter: '8 in', Material: 'PVC' }, b_attributes: { DIAMETER: '8', MATERIAL: 'C900' }, a_updated: '2025-02-01', b_updated: '2019-01-01' }))!;
    expect(r.relation).toBe('same_asset_probable');
    expect(r.agree).toEqual({ size: '8 in', material: 'PVC' });
    expect(r.newer).toBe('a');
  });
  it('keeps a size or material disagreement as a conflict instead of choosing one', () => {
    const r = classifyPair(cand({ a_attributes: { Diameter: '8 in' }, b_attributes: { Diameter: '12 in' } }))!;
    expect(r.relation).toBe('attribute_conflict');
    expect(r.conflict.size).toEqual(['8 in', '12 in']);
  });
  it('separates partial overlaps and parallel lines, and ignores distant pairs', () => {
    expect(classifyPair(cand({ hausdorff_m: 40, overlap_ratio: 0.5 }))!.relation).toBe('partial_overlap');
    expect(classifyPair(cand({ hausdorff_m: 30, overlap_ratio: 0.1, distance_m: 4 }))!.relation).toBe('parallel_nearby');
    expect(classifyPair(cand({ hausdorff_m: 30, overlap_ratio: 0.1, distance_m: 9 }))).toBeNull();
  });
  it('does not call neighbouring segments of one main the same asset (found on a real 2,928-record layer)', () => {
    // Two 1.5 m pieces meeting at a junction lie wholly inside each other's buffer, yet are different records.
    expect(classifyPair(cand({ hausdorff_m: 3.5, overlap_ratio: 1, distance_m: 0, a_length_m: 1.5, b_length_m: 1.5 }))).toBeNull();
    // A short piece beside a much longer one: overlap, not the same asset.
    expect(classifyPair(cand({ hausdorff_m: 11, overlap_ratio: 1, distance_m: 2, a_length_m: 40, b_length_m: 120 }))!.relation).toBe('partial_overlap');
    // The same 80 m main from two publishers, 2 m apart.
    expect(classifyPair(cand({ hausdorff_m: 2.5, overlap_ratio: 1, distance_m: 2, a_length_m: 80, b_length_m: 81 }))!.relation).toBe('same_asset_probable');
  });
  it('matches points only when very close', () => {
    expect(classifyPair(cand({ hausdorff_m: null, overlap_ratio: null, distance_m: 1 }))!.relation).toBe('same_asset_probable');
    expect(classifyPair(cand({ hausdorff_m: null, overlap_ratio: null, distance_m: 7 }))).toBeNull();
  });
});

describe('layer inspection', () => {
  const stub = (info: object, extra: Record<string, unknown> = {}) => vi.stubGlobal('fetch', async (url: string) => {
    const u = String(url);
    if (u.includes('returnCountOnly')) return Response.json(extra.count ?? { count: 5200 });
    if (u.includes('returnExtentOnly')) return Response.json({ extent: { xmin: -97.8, ymin: 30.2, xmax: -97.6, ymax: 30.4 } });
    if (u.includes('resultRecordCount')) return Response.json(extra.sample ?? { features: [{ attributes: { DIAMETER: 8, MATERIAL: 'PVC' }, geometry: { paths: [[[0, 0], [1, 1]]] } }, { attributes: { DIAMETER: null, MATERIAL: 'DIP' }, geometry: { paths: [[[0, 0], [1, 1]]] } }] });
    return Response.json(info);
  });
  const url = 'https://gis.example.gov/arcgis/rest/services/Utilities/FeatureServer/3';

  it('catalogues a water main layer from its name and asset fields, with count, extent, CRS and completeness', async () => {
    stub({ name: 'Water Mains', geometryType: 'esriGeometryPolyline', fields: [{ name: 'OBJECTID' }, { name: 'DIAMETER' }, { name: 'MATERIAL' }, { name: 'INSTALLDATE' }], sourceSpatialReference: { wkid: 2277 }, editingInfo: { dataLastEditDate: Date.parse('2025-06-01') } });
    const i = await inspectLayer(url, 'City utilities');
    expect(i).toMatchObject({ decision: 'catalogued', category: 'water', count: 5200, crs: 'EPSG:2277', extent: [-97.8, 30.2, -97.6, 30.4], layerId: layerIdFor(url) });
    expect(i.fieldEvidence).toEqual(['DIAMETER', 'MATERIAL', 'INSTALLDATE']);
    expect(i.sample).toMatchObject({ diameterPct: 50, materialPct: 100 });
  });
  it('does not treat service areas, broadband coverage or road layers as utility lines', async () => {
    stub({ name: 'Water Service Area', geometryType: 'esriGeometryPolygon', fields: [] });
    expect((await inspectLayer(url, 'Utilities')).decision).toBe('not_utility');
    stub({ name: 'Fiber Availability', geometryType: 'esriGeometryPolyline', fields: [] });
    expect((await inspectLayer(url, 'Broadband')).decision).toBe('not_utility');
    stub({ name: 'Street Centerlines', geometryType: 'esriGeometryPolyline', fields: [{ name: 'ST_NAME' }] });
    expect((await inspectLayer(url, 'Transportation')).decision).toBe('not_utility');
  });
  it('rejects layers behind a login instead of trying to get around it', async () => {
    stub({ error: { code: 499, message: 'Token Required' } });
    const i = await inspectLayer(url, 'Private');
    expect(i.decision).toBe('rejected'); expect(i.reason).toMatch(/login or token/);
  });
  it('rejects an empty layer and flags a name-only classification for review', async () => {
    stub({ name: 'Sewer Mains', geometryType: 'esriGeometryPolyline', fields: [{ name: 'NOTES' }] }, { count: { count: 0 } });
    expect((await inspectLayer(url, '')).decision).toBe('rejected');
    stub({ name: 'Sewer Mains', geometryType: 'esriGeometryPolyline', fields: [{ name: 'NOTES' }] });
    expect((await inspectLayer(url, '')).reason).toMatch(/layer name only/);
  });
});

describe('harvest', () => {
  const src = { layer_id: 'd-abc', source_id: 'disc:d-abc', kind: 'discovered', url: 'https://gis.example.gov/arcgis/rest/services/U/FeatureServer/0', title: 'Water Mains', provider: 'City', category: 'water',
    geometry_type: 'line', crs: 'EPSG:2277', license: null, license_status: 'public_domain', review_status: 'approved', data_format: 'arcgis_feature', evidence_class: null, refresh_hours: 168, meta: null, inspection: { noun: 'Water main' } };

  it('only collects approved, unrestricted, supported sources', () => {
    expect(harvestable(src)).toBeNull();
    expect(harvestable({ ...src, review_status: 'pending' })).toMatch(/not approved/);
    expect(harvestable({ ...src, license_status: 'restricted' })).toMatch(/restricted/);
    expect(harvestable({ ...src, data_format: 'shapefile' })).toMatch(/not supported yet/);
  });

  it('pages in object-ID order, stores every record, then marks removals and schedules the next refresh', async () => {
    const queries: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      const p = new URL(String(url));
      if (!p.pathname.endsWith('/query')) return Response.json({ objectIdField: 'OID' });
      const u = [...p.searchParams].map(([k, v]) => `${k}=${v}`).join('&');
      queries.push(u);
      const after = Number(/OID > (-?\d+)/.exec(u)![1]);
      const ids = after < 0 ? Array.from({ length: 1000 }, (_, i) => i + 1) : after === 1000 ? [1001, 1002] : [];
      return Response.json({ features: ids.map((id) => ({ attributes: { OID: id }, geometry: { paths: [[[-97.7, 30.3], [-97.69, 30.31]]] } })) });
    });
    const rpcs: string[] = [];
    const db = fakeDb({ select: (t) => (t === 'public_gis_sources' ? src : null), rpc: (fn, a) => { rpcs.push(fn); return fn === 'public_gis_upsert_features' ? (a.rows as unknown[]).length : fn === 'public_gis_mark_removed' ? 3 : 1; } });
    const out = await harvestJob({ id: 1, kind: 'harvest_layer', payload: { layerId: 'd-abc' }, attempts: 1, max_attempts: 4 }, { db, deadline: Date.now() + 60_000 });
    expect(out).toEqual({ status: 'done', result: { stored: 1002, removed: 3, truncated: false } });
    expect(queries[0]).toMatch(/OID > -1.*orderByFields=OID ASC.*outSR=4326/);
    expect(queries[1]).toMatch(/OID > 1000/);
    expect(rpcs.filter((r) => r === 'gis_enqueue')).toHaveLength(2); // next refresh + conflation
  });

  it('stops at its deadline and resumes from the last object id', async () => {
    vi.stubGlobal('fetch', async (url: string) => (String(url).includes('/query') ? Response.json({ features: [] }) : Response.json({ objectIdField: 'OBJECTID' })));
    const db = fakeDb({ select: () => src });
    const out = await harvestJob({ id: 1, kind: 'harvest_layer', payload: { layerId: 'd-abc', lastOid: 500, stored: 500, started: '2026-12-14T00:00:00Z' }, attempts: 1, max_attempts: 4 }, { db, deadline: Date.now() - 1 });
    expect(out).toMatchObject({ status: 'continue', payload: { lastOid: 500, stored: 500, started: '2026-12-14T00:00:00Z' } });
  });

  it('reads GeoJSON features keeping their own ids and skipping unusable geometry', () => {
    const r = geojsonRecords(src, [
      { id: 7, properties: { DIAM: 8 }, geometry: { type: 'LineString', coordinates: [[-97, 30], [-97.01, 30.01]] } },
      { properties: { FACILITYID: 'H-9' }, geometry: { type: 'Point', coordinates: [-97, 30] } },
      { properties: {}, geometry: { type: 'Point', coordinates: [500, 30] } },
      { properties: {}, geometry: { type: 'MultiLineString', coordinates: [[[-97, 30], [-97.1, 30.1]], [[-97.2, 30], [-97.3, 30]]] } },
    ]);
    expect(r.map((x) => x.id).slice(0, 2)).toEqual(['d-abc:7', 'd-abc:H-9']);
    expect(r).toHaveLength(4);
  });
});

describe('worker', () => {
  const job = (over: Partial<Job> = {}): Job => ({ id: 9, kind: 'probe_sources', payload: {}, attempts: 1, max_attempts: 3, ...over });
  const claimOnce = (j: Job) => { let given = false; return (fn: string) => (fn === 'gis_claim_jobs' ? (given ? [] : ((given = true), [j])) : null); };

  it('marks a finished job done', async () => {
    const db = fakeDb({ rpc: claimOnce(job()) });
    const r = await runWorker(db, { probe_sources: async () => ({ status: 'done', result: { ok: 1 } }) }, 60_000);
    expect(r.done).toBe(1);
    expect(db.updates[0].patch).toMatchObject({ status: 'done', result: { ok: 1 } });
  });
  it('requeues a failed job with backoff, and gives up after the last attempt', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const db = fakeDb({ rpc: claimOnce(job({ attempts: 1 })) });
    await runWorker(db, { probe_sources: async () => { throw new Error('boom'); } }, 60_000);
    expect(db.updates[0].patch).toMatchObject({ status: 'queued', error: 'boom' });
    const db2 = fakeDb({ rpc: claimOnce(job({ attempts: 3 })) });
    await runWorker(db2, { probe_sources: async () => { throw new RetryLater('slow down', 1000); } }, 60_000);
    expect(db2.updates[0].patch).toMatchObject({ status: 'failed' });
    expect(backoffMs(1)).toBe(120_000); expect(backoffMs(3)).toBe(1_920_000); expect(backoffMs(20)).toBe(12 * 3600_000);
  });
  it('requeues a job that ran out of time with its cursor, without counting a failure', async () => {
    const db = fakeDb({ rpc: claimOnce(job({ kind: 'harvest_layer' })) });
    await runWorker(db, { harvest_layer: async () => ({ status: 'continue', payload: { lastOid: 42 } }) }, 60_000);
    expect(db.updates[0].patch).toMatchObject({ status: 'queued', attempts: 0, payload: { lastOid: 42 } });
  });
  it('stands down while the database is slow or failing, so sign-in and saved work come first', async () => {
    const ran = vi.fn(async () => ({ status: 'done' as const }));
    let t = 1_000_000; const clock = vi.spyOn(Date, 'now').mockImplementation(() => t);
    try {
      let claims = 0;
      const slow = fakeDb({ rpc: (fn: string) => { if (fn !== 'gis_claim_jobs') return null; claims++; t += SLOW_DB_MS + 1; return [job({ id: claims })]; } });
      expect(await runWorker(slow, { probe_sources: ran }, 240_000)).toMatchObject({ done: 1, busy: true });
      expect(claims).toBe(1); // what was claimed is finished, nothing more is taken
    } finally { clock.mockRestore(); }
    const failing = { from: () => { throw new Error('not reached'); }, rpc: async () => ({ data: null, error: { message: 'canceling statement due to statement timeout' } }) };
    expect(await runWorker(failing as never, { probe_sources: ran }, 60_000)).toMatchObject({ done: 0, busy: true });
    expect(ran).toHaveBeenCalledTimes(1);
  });
  it('stops a job in the middle when an answer takes too long, and says what it asked', async () => {
    let t = 1_000_000, asked = 0; const clock = vi.spyOn(Date, 'now').mockImplementation(() => t), info = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      let claims = 0;
      const base = fakeDb({ rpc: (fn: string) => (fn === 'gis_claim_jobs' ? (claims++ ? [] : [job({ kind: 'sweep_homes' })]) : null), select: (table) => { if (table === 'public_gis_sources') t += ++asked === 4 ? SLOW_DB_MS + 500 : 50; return []; } });
      const r = await runWorker(base, { sweep_homes: async (_job, ctx) => {
        while (Date.now() < ctx.deadline) await ctx.db.from('public_gis_sources').select('layer_id').in('layer_id', ['a']);
        return { status: 'continue', payload: { next: asked } };
      } }, 240_000);
      expect(asked).toBe(4); // the fourth answer was slow: nothing more is asked
      expect(r).toMatchObject({ continued: 1, busy: true });
      expect(claims).toBe(1);
      expect(base.updates[0].patch).toMatchObject({ status: 'queued', payload: { next: 4 } }); // it goes on from there next time
      expect(r.db['public_gis_sources select']).toEqual([4, 150 + SLOW_DB_MS + 500, SLOW_DB_MS + 500]); // times asked, total and longest wait
      expect(String(info.mock.calls[0]?.[0])).toContain('public_gis_sources select');
    } finally { clock.mockRestore(); info.mockRestore(); }
  });
  it('accepts only the database token or the cron secret', async () => {
    const token = 'a'.repeat(64);
    const db = fakeDb({ select: (t) => (t === 'gis_worker_config' ? { token } : null) });
    const req = (h: Record<string, string>) => ({ headers: h }) as never;
    expect(await workerAuthorized(req({ 'x-worker-token': token }), db)).toBe(true);
    expect(await workerAuthorized(req({ 'x-worker-token': 'b'.repeat(64) }), db)).toBe(false);
    expect(await workerAuthorized(req({}), db)).toBe(false);
    vi.stubEnv('CRON_SECRET', 'cron-secret-value');
    expect(await workerAuthorized(req({ authorization: 'Bearer cron-secret-value' }), db)).toBe(true);
    vi.unstubAllEnvs();
  });
});

describe('sweeps keep their place without reading the whole job table', () => {
  /** A job table that finds rows by their exact key only: that is what its index does. Any other question fails the test. */
  const keyed = (finished: (key: string) => boolean) => {
    const asked: string[][] = [];
    return { asked, db: { from: () => ({ select: () => ({ in: async (_c: string, keys: string[]) => { asked.push(keys); return { data: keys.filter(finished).map((dedupe_key) => ({ dedupe_key })), error: null }; } }) }) } as never };
  };
  const list = Array.from({ length: 250 }, (_, i) => `k${i}`), later = () => Date.now() + 60_000;
  const walkJob = (payload: Record<string, unknown> = {}): Job => ({ id: 1, kind: 'sweep_land_gaps', payload, attempts: 1, max_attempts: 4 });

  it('reads finished searches by exact key, every one of them, even when an answer is cut at 1,000 rows', async () => {
    const rows = list.flatMap((k, i) => Array.from({ length: i % 25 }, (_, t) => ({ k, finished_at: `2026-12-${String(1 + t).padStart(2, '0')}` })));
    const db = { from: () => ({ select: () => ({ in: async (_c: string, keys: string[]) => ({ data: rows.filter((r) => keys.includes(r.k)).slice(0, 1000), error: null }) }) }) } as never;
    const got = await byKeys<{ k: string; finished_at: string }>(db, 'k, finished_at', list);
    expect(got.length).toBe(rows.length);
    expect(got[0].finished_at).toBe('2026-12-24'); // newest first
  });
  it('walks a long list in order, skipping what is finished, 100 keys a question', async () => {
    const { asked, db } = keyed((k) => Number(k.slice(1)) < 120), seen: string[] = [];
    expect(await walkList(walkJob(), { db, deadline: later() }, list, (k) => k, 0, async (k) => { seen.push(k); })).toBeNull();
    expect(seen).toEqual(list.slice(120));
    expect(asked.map((a) => a.length)).toEqual([100, 100, 50]);
  });
  it('goes on from its place in the next run, and keeps it when a slow database lets it do nothing', async () => {
    const { asked, db } = keyed(() => false), seen: string[] = [];
    let deadline = later();
    const stopped = await walkList(walkJob(), { db, get deadline() { return deadline; } }, list, (k) => k, 0, async (k) => { seen.push(k); if (seen.length === 130) deadline = 0; });
    expect(stopped).toMatchObject({ next: 130 });
    asked.length = 0;
    const again = await walkList(walkJob({ ...stopped }), { db, deadline: 0 }, list, (k) => k, 0, async (k) => { seen.push(k); });
    expect(again).toEqual(stopped); // nothing done, nothing lost
    expect(asked).toEqual([]); // and nothing asked
    expect(await walkList(walkJob({ ...again }), { db, deadline: later() }, list, (k) => k, 0, async (k) => { seen.push(k); })).toBeNull();
    expect(asked[0][0]).toBe('k130');
    expect(seen).toEqual(list);
  });
  it('starts a changed list from the top, still skipping what is finished', async () => {
    const all = keyed(() => false), stopped = await walkList(walkJob(), { db: all.db, deadline: later() }, list, (k) => k, 0, async (k) => { if (k === 'k99') throw new Error('stop'); }).catch(() => null);
    expect(stopped).toBeNull(); // a failure is passed on: the queue tries again later
    const { db } = keyed((k) => k === 'k249'), seen: string[] = [];
    await walkList(walkJob({ next: 200, mark: 'of another list' }), { db, deadline: later() }, [...list].reverse(), (k) => k, 0, async (k) => { seen.push(k); });
    expect(seen).toEqual([...list].reverse().slice(1));
  });
  it('does no work when it cannot tell what is finished', async () => {
    const visit = vi.fn(async () => {}), db = { from: () => ({ select: () => ({ in: async () => ({ data: null, error: { message: 'timeout' } }) }) }) } as never;
    await expect(walkList(walkJob(), { db, deadline: later() }, list, (k) => k, 0, visit)).rejects.toThrow('timeout');
    expect(visit).not.toHaveBeenCalled();
  });
  it.each([['water systems', sweepWaterSystems, '2026-Q4'], ['counties', sweepLandGaps, '2026-12']] as const)('the sweep of %s looks finished items up by key', async (_name, sweep, cycle) => {
    const { asked, db } = keyed(() => true);
    expect(await sweep(walkJob({ cycle }), { db, deadline: later() })).toMatchObject({ status: 'done', result: { cycle, searched: 0, finished: true } });
    expect(asked.flat().length).toBeGreaterThan(1000);
    expect(new Set(asked.flat()).size).toBe(asked.flat().length); // each once
    const idle = await sweep(walkJob({ cycle, next: 0 }), { db, deadline: 0 });
    expect(idle).toMatchObject({ status: 'continue', payload: { cycle, next: 0 } });
  });
  it('the hourly schedule asks for the 56 state searches by name', async () => {
    const asked: string[] = [], c: Record<string, unknown> = {};
    for (const k of ['select', 'eq', 'neq', 'not', 'order', 'range', 'limit']) c[k] = () => c;
    c.in = (_col: string, keys: string[]) => { asked.push(...keys); return c; };
    c.maybeSingle = async () => ({ data: { searched_at: new Date().toISOString() }, error: null });
    c.then = (done: (v: unknown) => void) => done({ data: asked.length ? asked.map((cell) => ({ cell, searched_at: new Date().toISOString() })) : [], error: null });
    const r = await scheduleRefresh(walkJob(), { db: { from: () => c, rpc: async () => ({ data: 1, error: null }) } as never, deadline: later() });
    expect(asked).toHaveLength(56);
    expect(r.result).toMatchObject({ states: [] }); // all searched just now
  });
  it('the homes sweep goes on from the place kept with its job, or after a failure from the one kept with its totals, and never counts rows', async () => {
    let failing = false, totals: unknown = { all: {}, states: {}, squares: 5, withHomes: 0 };
    const db = { from: () => ({ select: (_c: string, o?: { count?: string }) => {
      if (o?.count) throw new Error('counting reads the whole table');
      const c: Record<string, unknown> = {};
      for (const k of ['eq', 'limit']) c[k] = () => c;
      c.then = (done: (v: unknown) => void) => done(failing ? { data: null, error: { message: 'canceling statement due to statement timeout' } } : { data: totals ? [{ id: 3, result: totals }] : [], error: null });
      return c;
    } }) } as never;
    const run = (attempts: number, payload: Record<string, unknown> = { cycle: '2026-Q4', next: 7 }) => sweepHomes({ id: 1, kind: 'sweep_homes', payload, attempts, max_attempts: 4 }, { db, deadline: 0 });
    expect(await run(1)).toMatchObject({ status: 'continue', payload: { next: 7 } });
    expect(await run(2)).toMatchObject({ status: 'continue', payload: { next: 5 } }); // totals of an older version: the squares they hold
    totals = { all: {}, states: {}, squares: 12, withHomes: 0, next: 9 };
    expect(await run(2)).toMatchObject({ status: 'continue', payload: { next: 9 } });
    expect(await run(1, { cycle: '2026-Q4' })).toMatchObject({ status: 'continue', payload: { next: 9 } });
    totals = null;
    expect(await run(1, { cycle: '2027-Q1' })).toMatchObject({ status: 'continue', payload: { next: 0 } }); // a new quarter
    failing = true;
    await expect(run(1)).rejects.toThrow('timeout'); // the totals so far could not be read: they are not replaced by zeros
    await expect(run(2)).rejects.toThrow('timeout');
  });
  it('a failed look at the queue is not "never queued"', async () => {
    const rpc = vi.fn(async () => ({ data: 1, error: null })), c: Record<string, unknown> = {};
    for (const k of ['select', 'eq', 'limit']) c[k] = () => c;
    c.then = (done: (v: unknown) => void) => done({ data: null, error: { message: 'timeout' } });
    await expect(enqueueOnce({ from: () => c, rpc } as never, 'sweep_homes', 'homes:2026-Q4')).rejects.toThrow('timeout');
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('store records and documents', () => {
  it('carries evidence details from the store to the map', () => {
    const [r] = storeRowToRecord({ layer_id: 'd-1', source_record_id: '5', category: 'water', noun: 'Water main', name: null, label: null, owner: null, agency: 'City', source_url: 'https://x/0',
      source_class: 'discovered', evidence_class: 'official_record', verification_method: 'AB', positional_accuracy: null, source_crs: 'EPSG:2278', attributes: { Diameter: '8 in' },
      source_updated: '2025-01-02', retrieved_at: '2026-12-14T00:00:00Z', version: 3, geojson: '{"type":"LineString","coordinates":[[-95,29],[-95.1,29.1]]}' });
    expect(r).toMatchObject({ id: 'd-1:5', g: { t: 'l' }, e: { cls: 'official_record', v: 3, vm: 'AB', crs: 'EPSG:2278', upd: '2025-01-02' } });
  });
  it('detects GeoPDF registration markers without claiming to read them', () => {
    expect(geoPdfMarkers(new TextEncoder().encode('%PDF-1.7 ... /Measure << /GPTS [29.7 -95.3 ...] >> PROJCS["NAD83 / Texas South Central"'))).toEqual(['geographic points (ISO 32000 Measure)', 'measure dictionary', 'projected CRS (WKT)']);
    expect(geoPdfMarkers(new TextEncoder().encode('%PDF-1.4 plain drawing'))).toEqual([]);
  });
});

describe('reuse terms', () => {
  it('a layer whose terms forbid reuse is rejected as restricted', async () => {
    const { REUSE_FORBIDDEN } = await import('./discovery');
    expect(REUSE_FORBIDDEN.test('Reuse of this data is not permitted without prior authorization. The Baker Institute reserves all rights.')).toBe(true);
    expect(REUSE_FORBIDDEN.test('City of Seattle, Seattle Department of Transportation')).toBe(false);
    expect(REUSE_FORBIDDEN.test('For internal use only')).toBe(true);
  });
});
