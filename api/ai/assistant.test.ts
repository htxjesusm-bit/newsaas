import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---- mocks: database (service role) and the Anthropic SDK ----
const state = { role: 'crew', settings: { aiAssistant: true } as Record<string, unknown>, recordsCompany: '' };
const RECORDS = [
  { collection: 'projects', id: 'p1', data: { name: 'Katy Lateral', companyId: 'c1' } },
  { collection: 'finance.costs', id: 'f1', data: { description: 'Secret cost', amountUsd: 999, companyId: 'c1' } },
];
const sent: { system?: unknown }[] = [];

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
  it('refuses when the company has not turned it on', async () => {
    state.settings = {};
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
  it('includes finance for managers', async () => {
    state.role = 'project_manager';
    await call('POST', { companyId: 'c1', question: 'costs?' });
    expect(JSON.stringify(sent[0].system)).toContain('Secret cost');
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
});
