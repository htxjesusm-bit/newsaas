import { describe, expect, it } from 'vitest';
import { detectInBox, imageryStatus, NEEDS_LICENSE, splitBox } from './imagery';

const box: [number, number, number, number] = [-122.34, 47.6, -122.33, 47.61]; // 0.0001 sq deg
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

describe('imagery detection', () => {
  it('without IMAGERY_API_KEY: skipped cleanly with a needs-license message, no request made', async () => {
    let called = false;
    const r = await detectInBox(box, { env: {}, fetch: (async () => { called = true; return json({}); }) as typeof fetch });
    expect(r).toMatchObject({ status: 'needs_license', configured: false, records: [], requests: 0, message: NEEDS_LICENSE });
    expect(called).toBe(false);
    expect(imageryStatus({}).message).toMatch(/Needs imagery license/);
  });
  it('unknown provider is reported, not attempted', async () => {
    expect((await detectInBox(box, { env: { IMAGERY_API_KEY: 'k', IMAGERY_PROVIDER: 'other' } })).status).toBe('unsupported_provider');
  });
  it('splits boxes under the provider area limit, refuses very large views', () => {
    expect(splitBox(box)).toHaveLength(1);
    const four = splitBox([-122.4, 47.6, -122.25, 47.75])!; // 0.0225 sq deg → 2×2
    expect(four).toHaveLength(4);
    for (const [w, s, e, n] of four) expect((e - w) * (n - s)).toBeLessThan(0.01);
    expect(splitBox([-123, 47, -122, 48])).toBeNull();
  });
  it('turns Mapillary map features into AI-inferred records, header auth, deduplicated', async () => {
    let auth = '';
    const f = (async (_u: string, init?: RequestInit) => {
      auth = String((init?.headers as Record<string, string>).Authorization);
      return json({ data: [
        { id: '111222333', object_value: 'object--support--utility-pole', geometry: { type: 'Point', coordinates: [-122.335, 47.605] }, first_seen_at: '2021-05-01T00:00:00Z', last_seen_at: '2024-08-01T00:00:00Z' },
        { id: '111222333', object_value: 'object--support--utility-pole', geometry: { type: 'Point', coordinates: [-122.335, 47.605] } },
        { id: '444555666', object_value: 'object--junction-box', geometry: { type: 'Point', coordinates: [-122.336, 47.606] } },
        { id: '777', object_value: 'object--bench', geometry: { type: 'Point', coordinates: [-122.336, 47.606] } },
      ] });
    }) as unknown as typeof fetch;
    const r = await detectInBox(box, { env: { IMAGERY_API_KEY: 'MLY|tok' }, fetch: f });
    expect(auth).toBe('OAuth MLY|tok');
    expect(r.status).toBe('ok');
    expect(r.records.map((x) => x.layer)).toEqual(['pole', 'cabinet']);
    expect(r.records[0].e?.cls).toBe('ai_inferred');
    expect(r.records[0].a['Last seen in imagery']).toBe('2024-08-01');
    expect(r.attribution?.text).toMatch(/Mapillary/);
  });
  it('rejected token gives a clear error', async () => {
    const r = await detectInBox(box, { env: { IMAGERY_API_KEY: 'bad' }, fetch: (async () => json({}, 401)) as typeof fetch });
    expect(r.status).toBe('error'); expect(r.message).toMatch(/rejected IMAGERY_API_KEY/);
  });
});
