import { beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeFeatures, type CloudLayer } from '../_lib/giscloud';

/**
 * GIS Cloud integration through /api/gis/public with a mocked GIS Cloud service and an in-memory table.
 * The maps, layers and features are fictional; response shapes follow https://docs.giscloud.com/rest.
 */
const state = { role: 'owner', company: 'c1', userId: 'u1' };
const rows = new Map<string, Record<string, unknown>>();
const auditRows: Record<string, unknown>[] = [];
const requests: { url: string; key: string | null }[] = [];

vi.mock('../_lib/db.js', async () => {
  const { HttpError } = await import('../_lib/stripe.js');
  const real = await vi.importActual<typeof import('../_lib/db.js')>('../_lib/db.js');
  return {
    ...real,
    requireMember: async (_req: unknown, companyId: string, roles?: string[]) => {
      if (companyId !== state.company) throw new HttpError(403, 'Not a member of this company.');
      if (roles && !roles.includes(state.role)) throw new HttpError(403, 'Your role does not allow this action.');
      return { userId: state.userId, companyId, role: state.role };
    },
    requireActiveSubscription: async () => ({}),
    rateLimit: () => {},
    db: () => ({
      from: (table: string) => {
        const q: Record<string, unknown> = {};
        const c = {
          select: () => c,
          eq: (k: string, v: unknown) => { q[k] = v; return c; },
          maybeSingle: async () => ({ data: table === 'companies' ? { billing_exempt: true } : rows.get(String(q.company_id)) ?? null, error: null }),
          upsert: async (r: Record<string, unknown>) => { rows.set(String(r.company_id), { ...r }); return { error: null }; },
          insert: async (r: Record<string, unknown>) => { auditRows.push(r); return { error: null }; },
          update: (patch: Record<string, unknown>) => ({ eq: async (_k: string, v: string) => { const r = rows.get(v); if (r) rows.set(v, { ...r, ...patch }); return { error: null }; } }),
          delete: () => ({ eq: async (_k: string, v: string) => { rows.delete(v); return { error: null }; } }),
        };
        return c;
      },
    }),
  };
});

const { default: route } = await import('./public');
function call(body: Record<string, unknown>) {
  const res = { code: 0, body: null as unknown, writableEnded: false, setHeader() {}, status(c: number) { this.code = c; return this; }, json(b: unknown) { this.body = b; this.writableEnded = true; return this; } };
  return route({ method: 'POST', body: { companyId: 'c1', ...body }, query: {}, headers: {} } as never, res as never).then(() => res);
}
const GOOD = 'a'.repeat(32);
// Fictional GIS Cloud account: one map with a water main line layer, a hydrant point layer and a service-area polygon layer.
function giscloud() {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const key = new Headers(init?.headers).get('API-Key');
    requests.push({ url: String(url), key });
    if (key !== GOOD) return new Response('{"error":"unauthorized"}', { status: 401 });
    const u = new URL(String(url));
    if (u.pathname === '/1/maps.json') return Response.json({ type: 'maps', total: 1, page: 1, data: [{ id: 901, name: 'Test Utility Network (fictional)' }] });
    if (u.pathname === '/1/maps/901/layers.json') return Response.json({ type: 'layers', total: 3, data: [
      { id: 11, name: 'Water Mains', type: 'line' }, { id: 12, name: 'Fire Hydrants', type: 'point' }, { id: 13, name: 'Service Area', type: 'polygon' }] });
    if (u.pathname === '/1/layers/11/features.json') return Response.json({ type: 'features', total: 2, page: 1, data: [
      { id: 501, geometry: JSON.stringify({ type: 'LineString', coordinates: [[-95.37, 29.76], [-95.369, 29.7605]] }), data: { FACILITYID: 'WM-501', DIAMETER: '8' } },
      { id: 502, geometry: { type: 'LineString', coordinates: [[-80, 40], [-80.001, 40]] }, data: {} }] }); // outside the tile: dropped
    return new Response('not found', { status: 404 });
  });
}

describe('GIS Cloud integration', () => {
  beforeEach(() => { state.role = 'owner'; rows.clear(); auditRows.length = 0; requests.length = 0; giscloud(); });

  it('checks the key with GIS Cloud before storing it, and never returns it', async () => {
    expect((await call({ action: 'cloud_connect', apiKey: 'b'.repeat(32) })).code).toBe(400);
    expect(rows.size).toBe(0);
    const r = await call({ action: 'cloud_connect', apiKey: GOOD });
    expect(r.code).toBe(200);
    expect(rows.get('c1')?.api_key).toBe(GOOD);
    expect(requests.every((q) => !q.url.includes(GOOD))).toBe(true); // header only, never in a URL
    const st = await call({ action: 'cloud_status' });
    expect(JSON.stringify(st.body)).not.toContain(GOOD);
    expect(st.body).toMatchObject({ connected: true, canManage: true });
    expect(auditRows.map((a) => a.summary)).toContain('GIS Cloud connected.');
  });

  it('only owners and admins can connect, browse or choose layers; members see only enabled layers', async () => {
    await call({ action: 'cloud_connect', apiKey: GOOD });
    await call({ action: 'cloud_layers', layers: [{ id: '11', layer: 'water', noun: 'Water main' }, { id: '12', layer: 'water', noun: 'Fire hydrant', enabled: false }] });
    state.role = 'crew';
    for (const action of ['cloud_connect', 'cloud_browse', 'cloud_layers', 'cloud_disconnect', 'cloud_check']) expect((await call({ action, apiKey: GOOD })).code).toBe(403);
    const st = (await call({ action: 'cloud_status' })).body as { layers: { id: string }[]; lastError?: unknown };
    expect(st.layers.map((l) => l.id)).toEqual(['11']);
    expect('lastError' in st).toBe(false);
  });

  it('lists map layers with suggested types and offers no polygon layers', async () => {
    await call({ action: 'cloud_connect', apiKey: GOOD });
    const r = (await call({ action: 'cloud_browse' })).body as { layers: { id: string; geometry: string | null; suggested: { layer: string } | null }[] };
    expect(r.layers.find((l) => l.id === '11')).toMatchObject({ geometry: 'line', suggested: { layer: 'water' } });
    expect(r.layers.find((l) => l.id === '12')).toMatchObject({ geometry: 'point', suggested: { layer: 'water' } });
    expect(r.layers.find((l) => l.id === '13')?.geometry).toBeNull();
    expect((await call({ action: 'cloud_layers', layers: [{ id: '13', layer: 'water' }] })).code).toBe(400);
    expect((await call({ action: 'cloud_layers', layers: [{ id: '11', layer: 'not-a-type' }] })).code).toBe(400);
  });

  it('loads records for a map tile with their GIS Cloud IDs, and only inside the tile', async () => {
    await call({ action: 'cloud_connect', apiKey: GOOD });
    await call({ action: 'cloud_layers', layers: [{ id: '11', layer: 'water', noun: 'Water main' }] });
    state.role = 'crew';
    // Tile 16/15406/27088 holds -95.37, 29.76.
    const r = (await call({ action: 'cloud_tile', z: 16, x: 15406, y: 27088, layers: ['gc:11', 'gc:12'] })).body as { results: Record<string, { records: { id: string; name: string; a: Record<string, string> }[]; error?: string }> };
    expect(r.results['gc:11'].records.map((x) => x.id)).toEqual(['gc-11:501']);
    expect(r.results['gc:11'].records[0].name).toBe('WM-501');
    expect(r.results['gc:11'].records[0].a['GIS Cloud feature ID']).toBe('501');
    expect(r.results['gc:12'].error).toMatch(/not enabled/);
    const q = new URL(requests.find((x) => x.url.includes('/layers/11/features.json'))!.url);
    expect(q.searchParams.get('geometry')).toBe('geojson');
    expect(q.searchParams.get('epsg')).toBe('4326');
    expect(q.searchParams.get('bounds')?.split(',')).toHaveLength(4);
  });

  it('reports a refused key per layer without failing the map', async () => {
    await call({ action: 'cloud_connect', apiKey: GOOD });
    await call({ action: 'cloud_layers', layers: [{ id: '11', layer: 'water' }] });
    rows.set('c1', { ...rows.get('c1')!, api_key: 'c'.repeat(32) }); // key revoked in GIS Cloud
    const r = await call({ action: 'cloud_tile', z: 16, x: 15406, y: 27089, layers: ['gc:11'] });
    expect(r.code).toBe(200);
    expect((r.body as { results: Record<string, { error?: string }> }).results['gc:11'].error).toMatch(/refused the API key/);
    const chk = (await call({ action: 'cloud_check' })).body as { layers: { ok: boolean }[] };
    expect(chk.layers[0].ok).toBe(false);
  });

  it('gives the AI the company’s GIS Cloud records near a point, labeled with their source', async () => {
    const { cloudNear, publicNote } = await import('../_lib/gisNearby');
    expect((await cloudNear('c1', [29.76, -95.37], 50)).records).toEqual([]); // not connected
    await call({ action: 'cloud_connect', apiKey: GOOD });
    await call({ action: 'cloud_layers', layers: [{ id: '11', layer: 'water', noun: 'Water main' }] });
    const r = await cloudNear('c1', [29.76, -95.37], 50);
    expect(r.records.map((x) => x.id)).toEqual(['ref:gc-11:501']);
    expect(publicNote(r.records[0])).toMatch(/verification status: Records-based; source: your GIS Cloud account \(Test Utility Network \(fictional\): Water Mains\) \(company GIS Cloud record, not field verified\)/);
  });

  it('disconnecting removes the key', async () => {
    await call({ action: 'cloud_connect', apiKey: GOOD });
    await call({ action: 'cloud_disconnect' });
    expect(rows.size).toBe(0);
    expect((await call({ action: 'cloud_status' })).body).toMatchObject({ connected: false });
  });
});

describe('GIS Cloud feature conversion', () => {
  const layer: CloudLayer = { id: '7', mapId: '1', mapName: 'm', title: 't', layer: 'gas', noun: 'Gas main', geometry: 'line', enabled: true };
  it('keeps lines and points, splits multi-part lines, skips areas and projected coordinates', () => {
    const { records, skipped } = normalizeFeatures(layer, [
      { id: 1, geometry: { type: 'MultiLineString', coordinates: [[[-95, 29], [-95.001, 29]], [[-95.002, 29], [-95.003, 29]]] }, data: {} },
      { id: 2, geometry: { type: 'Polygon', coordinates: [[[-95, 29], [-95.1, 29], [-95.1, 29.1], [-95, 29]]] }, data: {} },
      { id: 3, geometry: { type: 'LineString', coordinates: [[3100000, 13800000], [3100100, 13800000]] }, data: {} },
      { id: 4, geometry: { type: 'Point', coordinates: [-95, 29] }, data: { name: 'Valve 4' } },
    ]);
    expect(records.map((r) => r.id)).toEqual(['gc-7:1~0', 'gc-7:1~1', 'gc-7:4']);
    expect(records[2].name).toBe('Valve 4');
    expect(skipped).toEqual({ area: 1, bad: 1 });
  });
});
