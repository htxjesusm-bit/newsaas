import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AddressReport } from '../../src/core/gis/addressReport';

const state = { role: 'foreman', limited: false };
const calls: string[] = [];

vi.mock('../_lib/db.js', async () => {
  const { HttpError } = await import('../_lib/stripe.js');
  const real = await vi.importActual<typeof import('../_lib/db.js')>('../_lib/db.js');
  return {
    ...real,
    requireMember: async (_req: unknown, companyId: string, roles?: string[]) => {
      if (roles && !roles.includes(state.role)) throw new HttpError(403, 'Your role does not allow this action.');
      return { userId: 'u1', companyId, role: state.role };
    },
    requireViewer: async (_req: unknown, companyId: string) => ({ userId: 'u1', companyId, role: state.role }),
    requireActiveSubscription: async () => ({}),
    rateLimit: () => { if (state.limited) throw new HttpError(429, 'Too many requests.'); },
    db: () => ({ from: () => { const c = { select: () => c, eq: () => c, maybeSingle: async () => ({ data: { billing_exempt: true }, error: null }) }; return c; } }),
  };
});

const { default: route } = await import('./public');
function call(body: unknown) {
  const res = { code: 0, body: null as unknown, writableEnded: false, setHeader() {}, status(c: number) { this.code = c; return this; }, json(b: unknown) { this.body = b; this.writableEnded = true; return this; } };
  return route({ method: 'POST', body, query: {}, headers: {} } as never, res as never).then(() => res);
}
const HOUSTON = [-95.45, 29.70, -95.30, 29.82];

describe('/api/gis/public', () => {
  beforeEach(() => {
    state.role = 'foreman'; state.limited = false; calls.length = 0;
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(String(url));
      return new Response(JSON.stringify({ features: [{ attributes: { typepipe: 'Interstate', operator: 'Pipeline Co', status: 'Operating', objectid: 7 }, geometry: { paths: [[[-95.4, 29.75], [-95.35, 29.76]]] } }] }), { status: 200 });
    });
  });

  it('refuses roles that cannot import map data', async () => {
    state.role = 'crew';
    expect((await call({ companyId: 'c1', source: 'eia_gas', bbox: HOUSTON })).code).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it('refuses unknown sources, large areas and unsafe layer URLs before any request', async () => {
    expect((await call({ companyId: 'c1', source: 'npms', bbox: HOUSTON })).code).toBe(400);
    expect((await call({ companyId: 'c1', source: 'osm', bbox: HOUSTON })).code).toBe(400); // > 0.15° for OSM
    expect((await call({ companyId: 'c1', source: 'arcgis', bbox: [-95.4, 29.7, -95.3, 29.8], url: 'http://10.0.0.5/arcgis/rest/services/W/MapServer/1' })).code).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it('applies the rate limit', async () => {
    state.limited = true;
    expect((await call({ companyId: 'c1', source: 'eia_gas', bbox: HOUSTON })).code).toBe(429);
  });

  it('returns EIA pipelines as GeoJSON with attribution and an accuracy warning', async () => {
    const r = await call({ companyId: 'c1', source: 'eia_gas', bbox: HOUSTON });
    expect(r.code).toBe(200);
    const b = r.body as { features: { properties: Record<string, string>; geometry: { type: string } }[]; attribution: string; note: string };
    expect(calls[0]).toMatch(/\/Natural_Gas_Interstate_and_Intrastate_Pipelines_1\/FeatureServer\/0\/query\?.*outFields=TYPEPIPE%2COperator%2CStatus/);
    expect(b.features[0].geometry.type).toBe('LineString');
    expect(b.features[0].properties).toEqual({ typepipe: 'Interstate', operator: 'Pipeline Co', status: 'Operating' });
    expect(b.attribution).toMatch(/Energy Information Administration/);
    expect(b.note).toMatch(/Never use it to locate a pipe/);
  });
});

describe('/api/gis/public automatic reference data', () => {
  // z16 tile over downtown Houston (covered by the City of Houston layers).
  const tile = { z: 16, x: 15405, y: 27120 };
  beforeEach(() => { state.role = 'crew'; state.limited = false; calls.length = 0; });

  it('lets any member read the catalog, with connected and unconnected sources', async () => {
    const r = await call({ companyId: 'c1', action: 'catalog' });
    expect(r.code).toBe(200);
    const b = r.body as { sources: { id: string; layers: { id: string; describe?: unknown }[] }[]; unconnected: { id: string; status: string }[] };
    expect(b.sources.map((s) => s.id)).toEqual(expect.arrayContaining(['coh-water', 'coh-wastewater', 'coh-storm', 'rrc-pipelines', 'eia-pipelines', 'hifld-transmission', 'osm']));
    expect(b.sources[0].layers[0].describe).toBeUndefined();
    expect(b.unconnected.find((u) => u.id === 'npms')?.status).toBe('restricted');
  });

  it('returns each layer of a tile separately, and one failing service does not stop the others', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(String(url));
      if (String(url).includes('wHydrant')) return new Response('bad gateway', { status: 502 });
      return new Response(JSON.stringify({ features: [{ attributes: { OBJECTID: 11, DIAMETER: 8 }, geometry: { paths: [[[-95.37, 29.76], [-95.369, 29.761]]] } }] }), { status: 200 });
    });
    const r = await call({ companyId: 'c1', action: 'tile', ...tile, layers: ['coh-water-main', 'coh-hydrant', 'eia-gas'] });
    expect(r.code).toBe(200);
    const res = (r.body as { results: Record<string, { records: { id: string; layer: string; g: { t: string } }[]; error?: string }> }).results;
    expect(res['coh-water-main'].records[0]).toMatchObject({ id: 'coh-water-main:11', layer: 'water', g: { t: 'l' } });
    expect(res['coh-hydrant'].records).toHaveLength(0);
    expect(res['coh-hydrant'].error).toBeTruthy();
    expect(res['eia-gas']).toBeUndefined(); // EIA tiles are z10, not z16
    expect(calls.every((u) => u.includes('geometry=') && u.includes('outSR=4326'))).toBe(true);
  });

  it('streamed: one line per layer as it is ready, then done; errors stay per layer', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      if (String(url).includes('wHydrant')) return new Response('bad gateway', { status: 502 });
      return new Response(JSON.stringify({ features: [{ attributes: { OBJECTID: 12 }, geometry: { paths: [[[-95.37, 29.76], [-95.369, 29.761]]] } }] }), { status: 200 });
    });
    const out: string[] = []; const headers: Record<string, string> = {};
    const res = { code: 0, writableEnded: false, setHeader(k: string, v: string) { headers[k.toLowerCase()] = v; }, status(c: number) { this.code = c; return this; }, json() { throw new Error('streamed answers are not JSON'); },
      write(c: string) { out.push(c); return true; }, end(c?: string) { if (c) out.push(c); this.writableEnded = true; } };
    await route({ method: 'POST', body: { companyId: 'c1', action: 'tile', ...tile, layers: ['coh-water-main', 'coh-hydrant'], stream: true }, query: {}, headers: {} } as never, res as never);
    expect(res.code).toBe(200);
    expect(headers['content-type']).toContain('application/x-ndjson');
    const lines = out.join('').trim().split('\n').map((l) => JSON.parse(l) as { id?: string; r?: { records: unknown[]; error?: string }; done?: boolean });
    expect(lines.at(-1)).toEqual({ done: true });
    const by = Object.fromEntries(lines.filter((l) => l.id).map((l) => [l.id, l.r]));
    expect(by['coh-water-main']!.records).toHaveLength(1);
    expect(by['coh-hydrant']!.error).toBeTruthy();
  });

  it('overview tiles: lines only, simplified by the publisher, joined into routes, never stored as records', async () => {
    const segs = [[[-95.37, 29.76], [-95.369, 29.76]], [[-95.369, 29.76], [-95.368, 29.76]], [[-95.368, 29.76], [-95.367, 29.7601]]];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(String(url));
      return new Response(JSON.stringify({ features: segs.map((p, i) => ({ attributes: { OBJECTID: 100 + i, DIAMETER: 8 }, geometry: { paths: [p] } })) }), { status: 200 });
    });
    const z = 14, x = Math.floor(tile.x / 4), y = Math.floor(tile.y / 4);
    const r = await call({ companyId: 'c1', action: 'tile', z, x, y, overview: true, layers: ['coh-water-main', 'coh-hydrant'] });
    expect(r.code).toBe(200);
    const res = (r.body as { results: Record<string, { records: { id: string; s?: number; a: Record<string, string>; g: { t: string; c: number[][] } }[] }> }).results;
    expect(res['coh-hydrant']).toBeUndefined(); // points load at street level only
    const recs = res['coh-water-main'].records;
    expect(recs).toHaveLength(1); // three segments that continue each other: one route
    expect(recs[0]).toMatchObject({ s: 1, a: { n: '3' }, g: { t: 'l' } });
    expect(recs[0].id).toBe(`coh-water-main:o${z}/${x}/${y}:0`); // never the id of a source record
    expect(calls.every((u) => u.includes('maxAllowableOffset='))).toBe(true);
    // The catalog tells the browser where overview tiles exist (lines from ArcGIS services only).
    const cat = (await call({ companyId: 'c1', action: 'catalog' })).body as { sources: { layers: { id: string; overviewZoom?: number }[] }[] };
    const all = cat.sources.flatMap((s) => s.layers);
    expect(all.find((l) => l.id === 'coh-water-main')?.overviewZoom).toBe(14);
    expect(all.find((l) => l.id === 'coh-hydrant')?.overviewZoom).toBeUndefined();
    expect(all.find((l) => l.id === 'osm-utilities')?.overviewZoom).toBeUndefined();
  });

  it('gives any member a full report for an address, even while no public server answers', async () => {
    vi.stubGlobal('fetch', async () => new Response('down', { status: 503 }));
    const r = await call({ companyId: 'c1', action: 'report', at: [29.7601, -95.3694], label: '901 Bagby St, Houston, TX 77002' });
    expect(r.code).toBe(200);
    const { report } = r.body as { report: AddressReport };
    expect(report.address).toBe('901 Bagby St, Houston, TX 77002');
    expect(report.sections.map((s) => s.id)).toEqual(expect.arrayContaining(['summary', 'records', 'dig']));
    expect(report.sections.find((s) => s.id === 'dig')!.title).toBe('Before you dig in Texas');
    expect(report.silent.length).toBeGreaterThan(0); // and it says what did not answer
  }, 30_000);
  it('refuses a report for a position that is not one, and when asked too often', async () => {
    for (const at of [undefined, [1], ['29', '-95'], [91, 0], [29, 181], [NaN, 0]]) expect((await call({ companyId: 'c1', action: 'report', at })).code).toBe(400);
    state.limited = true;
    expect((await call({ companyId: 'c1', action: 'report', at: [29.7601, -95.3694] })).code).toBe(429);
  });

  it('rejects bad tiles and discovered layers pointing at private addresses', async () => {
    expect((await call({ companyId: 'c1', action: 'tile', z: 3, x: 0, y: 0, layers: [] })).code).toBe(400);
    const r = await call({ companyId: 'c1', action: 'tile', ...tile, layers: [], discovered: [{ id: 'd-x', url: 'https://127.0.0.1/arcgis/rest/services/W/MapServer/1', layer: 'water', geometry: 'line', noun: 'Water main' }] });
    expect(r.code).toBe(200);
    expect(Object.values((r.body as { results: Record<string, { error?: string }> }).results)[0].error).toBeTruthy();
    expect(calls).toHaveLength(0);
  });
});

describe('/api/gis/public scheduled job', () => {
  const get = async (auth?: string) => {
    const res = { code: 0, body: null as unknown, writableEnded: false, setHeader() {}, status(c: number) { this.code = c; return this; }, json(b: unknown) { this.body = b; this.writableEnded = true; return this; } };
    await route({ method: 'GET', body: null, query: { job: 'health' }, headers: auth ? { authorization: auth } : {} } as never, res as never);
    return res;
  };
  it('runs only with the cron secret, and never when none is configured', async () => {
    process.env.CRON_SECRET = 'test-secret';
    expect((await get('Bearer wrong')).code).toBe(401);
    expect((await get()).code).toBe(401);
    delete process.env.CRON_SECRET;
    expect((await get('Bearer undefined')).code).toBe(401);
  });
});
