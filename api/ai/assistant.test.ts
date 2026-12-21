import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---- mocks: database (service role) and the Anthropic SDK ----
const state = { role: 'crew', settings: { aiAssistant: true } as Record<string, unknown>, recordsCompany: '' };
const RECORDS = [
  { collection: 'projects', id: 'p1', data: { name: 'Katy Lateral', companyId: 'c1' } },
  { collection: 'finance.costs', id: 'f1', data: { description: 'Secret cost', amountUsd: 999, companyId: 'c1' } },
];
const sent: { system?: unknown; messages?: unknown }[] = [];

vi.mock('../_lib/db.js', async () => {
  const { HttpError } = await import('../_lib/stripe.js');
  const real = await vi.importActual<typeof import('../_lib/db.js')>('../_lib/db.js');
  return {
    ...real,
    requireMember: async (_req: unknown, companyId: string) => ({ userId: 'u1', companyId, role: state.role }),
    requireActiveSubscription: async () => ({}),
    rateLimit: () => {},
    db: () => ({
      from: (table: string) => {
        const q: Record<string, unknown> = {};
        const chain = {
          select: () => chain,
          eq: (col: string, val: string) => { q[col] = val; return chain; },
          maybeSingle: async () => (table === 'companies' ? { data: { name: 'Co', settings: state.settings, billing_exempt: true }, error: null } : { data: null, error: new HttpError(500, 'x') }),
          range: async () => { state.recordsCompany = q.company_id as string; return { data: RECORDS, error: null }; },
          update: () => ({ eq: async () => ({ error: null }) }),
        };
        return chain;
      },
    }),
  };
});
vi.mock('@anthropic-ai/sdk', () => ({
  default: class { beta = { messages: { create: async (p: { system: unknown }) => { sent.push(p); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Katy Lateral is active [projects:p1] [projects:fake]' }] }; } } }; },
}));

const { default: route } = await import('./assistant');

function call(method: string, body: unknown) {
  const res = { code: 0, body: null as unknown, writableEnded: false, setHeader() {}, status(c: number) { this.code = c; return this; }, json(b: unknown) { this.body = b; this.writableEnded = true; return this; } };
  return route({ method, body, query: body, headers: {} } as never, res as never).then(() => res);
}

describe('/api/ai/assistant', () => {
  beforeEach(() => { process.env.ANTHROPIC_API_KEY = 'test'; state.role = 'crew'; state.settings = { aiAssistant: true }; sent.length = 0; });

  it('refuses when the server has no key', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    expect((await call('POST', { companyId: 'c1', question: 'hi' })).code).toBe(503);
  });
  it('refuses when an owner has turned it off', async () => {
    state.settings = { aiAssistant: false };
    expect((await call('POST', { companyId: 'c1', question: 'hi' })).code).toBe(403);
  });
  it('only reads the caller company and hides finance from non-managers', async () => {
    const r = await call('POST', { companyId: 'c1', question: 'status?' });
    expect(r.code).toBe(200);
    expect(state.recordsCompany).toBe('c1');
    const ctx = JSON.stringify(sent[0].system);
    expect(ctx).toContain('Katy Lateral');
    expect(ctx).not.toContain('Secret cost');
  });
  it('never reads records of removed features (finance, quality, people, equipment), not even for owners', async () => {
    state.role = 'owner';
    await call('POST', { companyId: 'c1', question: 'costs?' });
    expect(JSON.stringify(sent[0].system)).not.toContain('Secret cost');
  });
  it('returns only sources that exist in the records', async () => {
    const r = await call('POST', { companyId: 'c1', question: 'status?' });
    expect((r.body as { sources: unknown[] }).sources).toEqual([{ collection: 'projects', id: 'p1', label: 'Katy Lateral' }]);
  });
  it('only owners/admins can toggle it', async () => {
    expect((await call('PATCH', { companyId: 'c1', enabled: true })).code).toBe(403);
    state.role = 'admin';
    expect((await call('PATCH', { companyId: 'c1', enabled: false })).body).toMatchObject({ enabled: false });
  });
  it('is on by default for a new company, and off only when an owner turned it off', async () => {
    state.role = 'owner';
    state.settings = {};
    expect((await call('GET', { companyId: 'c1' })).body).toMatchObject({ enabled: true });
    state.settings = { aiAssistant: false };
    expect((await call('GET', { companyId: 'c1' })).body).toMatchObject({ enabled: false });
  });
  it('adds server-computed distances for map questions, from stored geometry only', async () => {
    RECORDS.push(
      { collection: 'gis.features', id: 'b1', data: { name: 'BP-1', layer: 'bore_path', geometry: { kind: 'line', path: [[29.76, -95.37], [29.76, -95.369]] }, companyId: 'c1' } } as never,
      { collection: 'gis.features', id: 'g1', data: { name: 'GAS-1', layer: 'gas', geometry: { kind: 'line', path: [[29.7599, -95.3695], [29.7601, -95.3695]] }, companyId: 'c1' } } as never,
      { collection: 'gis.features', id: 'w1', data: { name: 'WTR-FAR', layer: 'water', geometry: { kind: 'point', at: [29.8, -95.3] }, companyId: 'c1' } } as never,
      { collection: 'gis.features', id: 'v1', data: { name: 'GAS-POTHOLED', layer: 'gas', confidence: 'recorded', source: 'Owner map', evidence: [{ kind: 'exposed', method: 'Vacuum excavation', at: '2026-11-02' }], geometry: { kind: 'point', at: [29.9, -95.3] }, companyId: 'c1' } } as never,
      { collection: 'gis.features', id: 'v2', data: { name: 'GAS-CLAIMED', layer: 'gas', confidence: 'field_verified', source: 'Foreman', geometry: { kind: 'point', at: [29.9, -95.31] }, companyId: 'c1' } } as never,
    );
    // Public services: the City of Houston water main layer answers with one main under the bore; every other service fails.
    vi.stubGlobal('fetch', async (url: string) => (String(url).includes('Houston_Water_Main')
      ? new Response(JSON.stringify({ features: [{ attributes: { OBJECTID: 42, DIAMETER: 12 }, geometry: { paths: [[[-95.3696, 29.7598], [-95.3696, 29.7602]]] } }] }), { status: 200 })
      : new Response('unavailable', { status: 503 })));
    const r = await call('POST', { companyId: 'c1', question: 'What is near this bore?', map: { selectedId: 'b1', radiusM: 50 } });
    vi.unstubAllGlobals();
    const msg = JSON.stringify(sent[0].messages);
    expect(msg).toContain('[gis.features:g1] GAS-1 (gas): crosses in plan view');
    expect(msg).not.toContain('WTR-FAR');
    expect(msg).toContain('[public:ref:coh-water-main:42]');
    expect(msg).toMatch(/City of Houston[^\]]*official published record, not field verified/);
    expect(msg).toContain('could not be checked');
    // Verification status: computed on the server with the app's rules; a published record is records-based, never verified.
    expect(msg).toMatch(/official published record, not field verified/);
    expect(msg).toContain('verification status: Records-based');
    const ctx = JSON.stringify(sent[0]);
    expect(ctx).toMatch(/verificationStatus\\":\\"Verified\\",[^\n]*GAS-POTHOLED/);
    expect(ctx).toMatch(/verificationStatus\\":\\"Not field verified\\",[^\n]*GAS-CLAIMED/);
    expect(JSON.stringify(sent[0].system)).toContain('never call a record verified because an official or public source contains it');
    expect(r.code).toBe(200);
    RECORDS.splice(2);
  });
  it('accepts only small JPEG/PNG/WebP photos', async () => {
    expect((await call('POST', { companyId: 'c1', question: 'What is this?', image: { mediaType: 'image/gif', data: 'x' } })).code).toBe(400);
    const r = await call('POST', { companyId: 'c1', question: 'What is this?', image: { mediaType: 'image/jpeg', data: 'aGVsbG8=' } });
    expect(r.code).toBe(200);
    expect(JSON.stringify(sent[0].messages)).toContain('"type":"image"');
  });
});
