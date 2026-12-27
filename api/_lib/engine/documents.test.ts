import { beforeEach, describe, expect, it, vi } from 'vitest';

// The database, the file store and OpenAI are replaced; the request that would be sent is checked.
const state = { doc: {} as Record<string, unknown>, type: 'application/pdf', saved: null as Record<string, unknown> | null };
vi.mock('../db.js', async () => {
  const real = await vi.importActual<typeof import('../db.js')>('../db.js');
  const table = (name: string) => {
    const chain = {
      select: () => chain, eq: () => chain, error: null,
      maybeSingle: async () => ({ data: name === 'companies' ? { settings: {}, billing_exempt: true } : { data: state.doc } }),
      update: (row: { data: Record<string, unknown> }) => { state.saved = row.data; return chain; },
      insert: async () => ({ error: null }),
    };
    return chain;
  };
  return { ...real, requireMember: async () => ({ userId: 'u1', companyId: 'c1', role: 'owner' }), requireActiveSubscription: async () => ({}), rateLimit: () => {},
    db: () => ({ from: table, storage: { from: () => ({ download: async () => ({ data: new Blob(['%PDF-1.7 x'], { type: state.type }), error: null }) }) } }) };
});
const { documentAction, EXTRACTION_SCHEMA } = await import('./documents');
const { setResearchClient } = await import('../research/serve');

const sent: Record<string, any>[] = [];
const answers = (out: object) => setResearchClient({ responses: { create: async (p: Record<string, unknown>) => { sent.push(p); return out; } } } as never);
const said = (text: string) => ({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] });
const read = () => documentAction({ headers: {} } as never, { action: 'doc_extract', companyId: 'c1', documentId: 'd1' });

describe('reading a drawing', () => {
  beforeEach(() => { sent.length = 0; state.saved = null; state.type = 'application/pdf'; state.doc = { title: 'Main St as-built', path: 'c1/drawings/a.pdf', mediaType: 'application/pdf' }; });

  it('sends a PDF as a file, asks for the fixed shape and saves it for review', async () => {
    answers(said('{"title":"Main St"}'));
    const { document } = await read();
    expect(sent[0]).toMatchObject({ store: false, text: { format: { type: 'json_schema', strict: true, schema: EXTRACTION_SCHEMA } } });
    expect(sent[0].input[0].content[0]).toEqual({ type: 'input_file', filename: 'drawing.pdf', file_data: `data:application/pdf;base64,${Buffer.from('%PDF-1.7 x').toString('base64')}` });
    expect(document).toMatchObject({ status: 'needs_review', extraction: { title: 'Main St' }, extractionError: null });
    expect(state.saved).toEqual(document);
  });
  it('sends a photo of a drawing as an image', async () => {
    state.doc = { ...state.doc, mediaType: 'image/png' }; answers(said('{}'));
    await read();
    expect(sent[0].input[0].content[0]).toMatchObject({ type: 'input_image', image_url: expect.stringMatching(/^data:image\/png;base64,/) });
  });
  it('says when a drawing is too large, and never saves half an answer', async () => {
    answers({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [{ type: 'message', content: [{ type: 'output_text', text: '{"title":' }] }] });
    expect((await read()).document).toMatchObject({ status: 'extraction_failed', extraction: null, extractionError: expect.stringContaining('too large') });
  });
  it('every object of the schema lists all its properties and allows no others (strict mode refuses anything else)', () => {
    const walk = (s: any): void => {
      if (!s || typeof s !== 'object') return;
      if (s.type === 'object') { expect(s.additionalProperties).toBe(false); expect([...s.required].sort()).toEqual(Object.keys(s.properties).sort()); Object.values(s.properties).forEach(walk); }
      walk(s.items); (s.anyOf ?? []).forEach(walk);
    };
    walk(EXTRACTION_SCHEMA);
  });
});
