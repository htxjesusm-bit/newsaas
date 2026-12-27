import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---- mocks: database (service role) ; the OpenAI client is replaced through setResearchClient ----
const state = { role: 'crew', settings: { aiAssistant: true } as Record<string, unknown>, recordsCompany: '' };
const RECORDS = [
  { collection: 'projects', id: 'p1', data: { name: 'Katy Lateral', companyId: 'c1' } },
  { collection: 'finance.costs', id: 'f1', data: { description: 'Secret cost', amountUsd: 999, companyId: 'c1' } },
];
const sent: { instructions?: unknown; input?: unknown; store?: unknown }[] = [];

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
const { default: route } = await import('./assistant');
const { setResearchClient } = await import('../_lib/research/serve');
const answering = { responses: { create: async (p: object) => { sent.push(p); return { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'Katy Lateral is active [projects:p1] [projects:fake]' }] }] }; } } };

function call(method: string, body: unknown) {
  const res = { code: 0, body: null as unknown, writableEnded: false, setHeader() {}, status(c: number) { this.code = c; return this; }, json(b: unknown) { this.body = b; this.writableEnded = true; return this; } };
  return route({ method, body, query: body, headers: {} } as never, res as never).then(() => res);
}

describe('/api/ai/assistant', () => {
  beforeEach(() => { process.env.OPENAI_API_KEY = 'test'; setResearchClient(answering as never); state.role = 'crew'; state.settings = { aiAssistant: true }; sent.length = 0; });

  it('refuses when the server has no key', async () => {
    delete process.env.OPENAI_API_KEY; setResearchClient(null);
    const r = await call('POST', { companyId: 'c1', question: 'hi' });
    expect(r.code).toBe(503);
    expect(r.body).toEqual({ error: 'Ractify AI is temporarily unavailable. Please try again soon.' });
  });
  it('refuses when an owner has turned it off', async () => {
    state.settings = { aiAssistant: false };
    expect((await call('POST', { companyId: 'c1', question: 'hi' })).code).toBe(403);
  });
  it('only reads the caller company and hides finance from non-managers', async () => {
    const r = await call('POST', { companyId: 'c1', question: 'status?' });
    expect(r.code).toBe(200);
    expect(state.recordsCompany).toBe('c1');
    const ctx = JSON.stringify(sent[0].instructions);
    expect(ctx).toContain('Katy Lateral');
    expect(ctx).not.toContain('Secret cost');
  });
  it('never reads records of removed features (finance, quality, people, equipment), not even for owners', async () => {
    state.role = 'owner';
    await call('POST', { companyId: 'c1', question: 'costs?' });
    expect(JSON.stringify(sent[0].instructions)).not.toContain('Secret cost');
  });
  it('returns only sources that exist in the records', async () => {
    const r = await call('POST', { companyId: 'c1', question: 'status?' });
    expect((r.body as { sources: unknown[] }).sources).toEqual([{ collection: 'projects', id: 'p1', label: 'Katy Lateral' }]);
  });
  it('tells a customer nothing about the provider account when the credit runs out', async () => {
    const { default: OpenAI } = await import('openai');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    setResearchClient({ responses: { create: async () => { throw new OpenAI.RateLimitError(429, { code: 'credit_balance_exhausted', type: 'insufficient_quota', message: 'x' }, 'x', new Headers()); } } } as never);
    const r = await call('POST', { companyId: 'c1', question: 'status?' });
    expect(r.code).toBe(503);
    expect(r.body).toEqual({ error: 'Ractify AI is temporarily unavailable. Please try again soon.' });
    expect(log.mock.calls.join()).toContain('no remaining credit');
    log.mockRestore();
  });
  it('sends the question once, unstored, after the earlier turns', async () => {
    await call('POST', { companyId: 'c1', question: 'and now?', history: [{ role: 'user', content: 'status?' }, { role: 'assistant', content: 'Active.' }] });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ store: false, input: [{ role: 'user', content: 'status?' }, { role: 'assistant', content: 'Active.' }, { role: 'user', content: 'and now?' }] });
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
    const msg = JSON.stringify(sent[0].input);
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
    expect(JSON.stringify(sent[0].instructions)).toContain('never call a record verified because an official or public source contains it');
    expect(r.code).toBe(200);
    RECORDS.splice(2);
  });
  it('looks up an address in the question instead of the middle of the screen, and asks when it is unclear', async () => {
    const asked: string[] = [];
    const answer = (candidates: object[]) => vi.stubGlobal('fetch', async (url: string) => { asked.push(String(url)); return String(url).includes('findAddressCandidates') ? new Response(JSON.stringify({ candidates }), { status: 200 }) : new Response('x', { status: 503 }); });
    answer([{ address: '901 Bagby St, Houston, Texas, 77002', score: 100, location: { x: -95.3692, y: 29.7604 }, attributes: { Addr_type: 'PointAddress' } }]);
    await call('POST', { companyId: 'c1', question: 'Water mains near 901 Bagby St?', map: { at: [29.7, -95.3], radiusM: 50 } });
    expect(JSON.stringify(sent[0].input)).toContain('Address in the question: 901 Bagby St, Houston, Texas, 77002');
    asked.length = 0;
    answer([{ address: '2625 Market St, Baytown, Texas, 77520', score: 92.1, location: { x: -95, y: 29.7 }, attributes: { Addr_type: 'StreetAddress' } }]);
    await call('POST', { companyId: 'c1', question: 'Water mains near 2625 Farm to Market Road?', map: { at: [29.7, -95.3], radiusM: 50 } });
    vi.unstubAllGlobals();
    expect(JSON.stringify(sent[1].input)).toContain('Ask the user for the city and state');
    expect(asked.every((u) => u.includes('findAddressCandidates'))).toBe(true); // nothing searched at a guess
  });
  it('accepts only small JPEG/PNG/WebP photos', async () => {
    expect((await call('POST', { companyId: 'c1', question: 'What is this?', image: { mediaType: 'image/gif', data: 'x' } })).code).toBe(400);
    const r = await call('POST', { companyId: 'c1', question: 'What is this?', image: { mediaType: 'image/jpeg', data: 'aGVsbG8=' } });
    expect(r.code).toBe(200);
    expect(JSON.stringify(sent[0].input)).toContain('"image_url":"data:image/jpeg;base64,aGVsbG8="');
  });
});
