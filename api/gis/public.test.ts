import { beforeEach, describe, expect, it, vi } from 'vitest';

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
    expect(calls[0]).toMatch(/^https:\/\/geo\.dot\.gov\/server\/rest\/services\/hosted\/Natural_Gas_Pipelines_US_EIA\/FeatureServer\/0\/query\?/);
    expect(b.features[0].geometry.type).toBe('LineString');
    expect(b.features[0].properties).toEqual({ typepipe: 'Interstate', operator: 'Pipeline Co', status: 'Operating' });
    expect(b.attribution).toMatch(/Energy Information Administration/);
    expect(b.note).toMatch(/Never use it to locate a pipe/);
  });
});
