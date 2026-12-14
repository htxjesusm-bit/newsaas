import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---- mocks: database (service role). The OpenAI client is replaced through setResearchClient. ----
const state = { role: 'crew', settings: { aiAssistant: true } as Record<string, unknown>, recordsCompany: '', logged: [] as Record<string, unknown>[], todayCount: 0 };
const RECORDS = [
  { collection: 'projects', id: 'p1', data: { name: 'Katy Lateral', status: 'active', address: 'Katy, TX', gps: { lat: 29.78, lng: -95.82 }, companyId: 'c1' } },
  { collection: 'finance.costs', id: 'f1', data: { description: 'Katy secret cost', amountUsd: 999, companyId: 'c1' } },
  { collection: 'gis.features', id: 'b1', data: { name: 'BP-1', layer: 'bore_path', geometry: { kind: 'line', path: [[29.76, -95.37], [29.76, -95.369]] }, companyId: 'c1' } },
  { collection: 'gis.features', id: 'g1', data: { name: 'GAS-1', layer: 'gas', owner: 'Gas Co', geometry: { kind: 'line', path: [[29.7599, -95.3695], [29.7601, -95.3695]] }, companyId: 'c1' } },
];

vi.mock('../db.js', async () => {
  const real = await vi.importActual<typeof import('../db.js')>('../db.js');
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
          gte: async () => ({ count: state.todayCount, error: null }),
          maybeSingle: async () => (table === 'companies' ? { data: { name: 'Co', settings: state.settings, billing_exempt: true }, error: null } : { data: null, error: null }),
          range: async () => { state.recordsCompany = q.company_id as string; return { data: RECORDS.filter((r) => r.data.companyId === q.company_id), error: null }; },
          update: () => ({ eq: async () => ({ error: null }) }),
          insert: (row: Record<string, unknown>) => { state.logged.push(row); return Promise.resolve({ error: null }); },
        };
        return chain;
      },
      rpc: async () => ({ data: null, error: { message: 'no store' } }),
    }),
  };
});

const { runResearch, runTool, canRead } = await import('./agent');
const { setResearchClient } = await import('./serve');
const { Registry } = await import('./types');
const { default: route } = await import('../../ai/assistant');

type Out = { output: { type: string; [k: string]: unknown }[]; usage?: { input_tokens: number; output_tokens: number } };
/** A scripted model: each call returns the next scripted output; requests are recorded. */
function scripted(steps: ((req: Record<string, unknown>) => Out)[]) {
  const reqs: Record<string, unknown>[] = [];
  let i = 0;
  return { reqs, client: { responses: { create: async (body: Record<string, unknown>) => { reqs.push(structuredClone(body)); const s = steps[Math.min(i++, steps.length - 1)]; return s(body); } } } };
}
const call = (name: string, args: unknown, id = name) => ({ type: 'function_call', call_id: id, name, arguments: JSON.stringify(args) });
const say = (text: string, annotations: unknown[] = []) => ({ output: [{ type: 'message', content: [{ type: 'output_text', text, annotations }] }], usage: { input_tokens: 10, output_tokens: 5 } });

const ctx = (role = 'crew') => ({ companyId: 'c1', companyName: 'Co', role, cache: null, rows: async () => RECORDS.filter((r) => canRead(r.collection, role)) });

describe('research agent loop', () => {
  it('runs tools on the server, and results come from records, not from the model', async () => {
    const m = scripted([
      () => ({ output: [call('search_company_records', { query: 'katy', kinds: null })] }),
      (req) => {
        const out = (req.input as { type?: string; output?: string }[]).find((x) => x.type === 'function_call_output')!.output!;
        expect(out).toContain('[r1]');
        expect(out).toContain('Katy Lateral');
        return say('Katy Lateral is active [r1]. Also see [r99].');
      },
    ]);
    const events: { type: string }[] = [];
    const r = await runResearch({ client: m.client, question: 'katy project?', history: [], ctx: ctx(), onEvent: (e) => events.push(e) });
    expect(r.cited).toEqual(['r1']); // r99 does not exist and is dropped
    expect(r.results[0]).toMatchObject({ id: 'r1', title: 'Katy Lateral', open: { kind: 'project', id: 'p1' }, geometry: { kind: 'point', at: [29.78, -95.82] } });
    expect(events.map((e) => e.type)).toEqual(['status', 'tool', 'tool', 'status']);
    expect(m.reqs[0]).toMatchObject({ store: false });
    expect((m.reqs[0].tools as { type: string }[]).some((t) => t.type === 'web_search')).toBe(true);
    expect(r.usage).toEqual({ input: 10, output: 5 });
  });

  it('hides finance records from roles without finance access, for managers too only what they may read', async () => {
    const reg = new Registry();
    const crew = await runTool('search_company_records', { query: 'katy', kinds: null }, ctx('crew'), reg, { openDomains: new Set() });
    expect(crew.text).not.toContain('secret');
    expect(canRead('finance.costs', 'crew')).toBe(false);
    expect(canRead('finance.costs', 'project_manager')).toBe(true);
  });

  it('collects web citations and search queries', async () => {
    const m = scripted([() => ({
      output: [
        { type: 'web_search_call', action: { type: 'search', query: 'TxDOT lettings Harris County', sources: [{ url: 'https://www.txdot.gov/business/letting-bids.html', title: 'TxDOT lettings' }] } },
        ...say('TxDOT publishes lettings monthly.', [{ type: 'url_citation', url: 'https://www.txdot.gov/business/letting-bids.html', title: 'Letting & bids' }]).output,
      ],
    })]);
    const events: { type: string; query?: string }[] = [];
    const r = await runResearch({ client: m.client, question: 'txdot bids?', history: [], ctx: ctx(), onEvent: (e) => events.push(e) });
    expect(r.web).toEqual([{ url: 'https://www.txdot.gov/business/letting-bids.html', title: 'Letting & bids' }]);
    expect(events).toContainEqual({ type: 'web', query: 'TxDOT lettings Harris County' });
  });

  it('reports a failing tool to the model instead of failing the research', async () => {
    const m = scripted([
      () => ({ output: [call('check_route_conflicts', { feature_id: 'nope', path: null, buffer_m: null, utility_types: null })] }),
      (req) => {
        const out = (req.input as { type?: string; output?: string }[]).find((x) => x.type === 'function_call_output')!.output!;
        expect(out).toMatch(/^Error: No company map record has that id/);
        return say('That route could not be found.');
      },
    ]);
    const r = await runResearch({ client: m.client, question: 'check route', history: [], ctx: ctx() });
    expect(r.tools).toMatchObject([{ tool: 'check_route_conflicts', ok: false }]);
    expect(r.answer).toBe('That route could not be found.');
  });

  it('stops calling tools past the limit', async () => {
    const many = { output: Array.from({ length: 20 }, (_, i) => call('search_company_records', { query: `x${i}`, kinds: null }, `c${i}`)) };
    const m = scripted([() => many, () => say('Done with what I have.')]);
    const r = await runResearch({ client: m.client, question: 'go', history: [], ctx: ctx() });
    expect(r.tools.length).toBe(16);
    const outs = (m.reqs[1].input as { type?: string; output?: string }[]).filter((x) => x.type === 'function_call_output');
    expect(outs.filter((o) => o.output!.startsWith('Tool limit reached')).length).toBe(4);
  });

  it('refuses rows of a dataset it has not found, and routes that are not lines', async () => {
    const reg = new Registry();
    await expect(runTool('read_open_data_rows', { domain: 'data.example.gov', dataset: 'abcd-1234', words: null }, ctx(), reg, { openDomains: new Set() })).rejects.toThrow(/search_open_data first/);
    await expect(runTool('check_route_conflicts', { feature_id: null, path: [[29.76, -95.37]], buffer_m: null, utility_types: null }, ctx(), reg, { openDomains: new Set() })).rejects.toThrow(/at least two/);
  });

  it('measures route conflicts from geometry on the server (company records, public sources unavailable)', async () => {
    vi.stubGlobal('fetch', async () => new Response('unavailable', { status: 503 }));
    const reg = new Registry();
    const r = await runTool('check_route_conflicts', { feature_id: 'b1', path: null, buffer_m: 10, utility_types: null }, ctx(), reg, { openDomains: new Set() });
    const gas = reg.all().find((x) => x.title.includes('GAS-1'))!;
    expect(gas.crosses).toBe(true);
    expect(r.text).toContain('POTENTIAL conflicts');
    expect(r.text).toMatch(/Could not be checked: .*City of Houston/);
    vi.unstubAllGlobals();
  }, 30_000);
});

// ---- the route ----
function post(body: unknown) {
  const chunks: string[] = [];
  const res = {
    code: 0, body: null as unknown, writableEnded: false, headers: {} as Record<string, string>,
    setHeader(k: string, v: string) { this.headers[k] = v; }, status(c: number) { this.code = c; return this; },
    json(b: unknown) { this.body = b; this.writableEnded = true; return this; }, write(s: string) { chunks.push(s); return true; }, end() { this.writableEnded = true; },
  };
  return route({ method: 'POST', body, query: {}, headers: {} } as never, res as never).then(() => ({ ...res, lines: chunks.join('').split('\n').filter(Boolean).map((l) => JSON.parse(l)) }));
}

describe('/api/ai/assistant research mode', () => {
  beforeEach(() => { process.env.OPENAI_API_KEY = 'test'; state.role = 'crew'; state.settings = { aiAssistant: true }; state.logged = []; state.todayCount = 0; setResearchClient(null); });

  it('needs the company opt-in', async () => {
    state.settings = {};
    expect((await post({ companyId: 'c1', mode: 'research', question: 'hi' })).code).toBe(403);
  });
  it('needs the server key', async () => {
    delete process.env.OPENAI_API_KEY;
    expect((await post({ companyId: 'c1', mode: 'research', question: 'hi' })).code).toBe(503);
  });
  it('enforces the daily company limit', async () => {
    state.todayCount = 10_000;
    setResearchClient(scripted([() => say('x')]).client as never);
    expect((await post({ companyId: 'c1', mode: 'research', question: 'hi' })).code).toBe(429);
  });
  it('streams progress and the result, reads only the caller company, and logs the run', async () => {
    const m = scripted([() => ({ output: [call('search_company_records', { query: 'katy', kinds: null })] }), () => say('Found [r1].')]);
    setResearchClient(m.client as never);
    const r = await post({ companyId: 'c1', mode: 'research', question: 'katy?', view: { center: [29.76, -95.37], zoom: 16, bounds: [-95.38, 29.75, -95.36, 29.77] } });
    expect(r.code).toBe(200);
    expect(r.headers['Content-Type']).toContain('ndjson');
    expect(state.recordsCompany).toBe('c1');
    const done = r.lines.find((l) => l.type === 'done');
    expect(done.results.map((x: { title: string }) => x.title)).toEqual(['Katy Lateral']);
    expect(JSON.stringify(r.lines)).not.toContain('secret');
    expect(String(m.reqs[0].instructions)).toContain('center 29.76');
    expect(state.logged[0]).toMatchObject({ company_id: 'c1', user_id: 'u1', question: 'katy?', result_count: 1, error: null });
    expect((state.logged[0].tools as { tool: string }[])[0].tool).toBe('search_company_records');
  });
  it('turns an OpenAI failure into a plain error line', async () => {
    const { default: OpenAI } = await import('openai');
    setResearchClient({ responses: { create: async () => { throw new OpenAI.RateLimitError(429, { message: 'slow down' }, 'slow down', new Headers()); } } } as never);
    const r = await post({ companyId: 'c1', mode: 'research', question: 'hi' });
    expect(r.lines.at(-1)).toEqual({ type: 'error', error: 'The AI service is busy or over its usage limit. Try again in a minute.' });
    expect(state.logged[0].error).toMatch(/busy/);
  });
  it('rejects an empty or very long question', async () => {
    setResearchClient(scripted([() => say('x')]).client as never);
    expect((await post({ companyId: 'c1', mode: 'research', question: '  ' })).code).toBe(400);
    expect((await post({ companyId: 'c1', mode: 'research', question: 'x'.repeat(2001) })).code).toBe(400);
  });
});
