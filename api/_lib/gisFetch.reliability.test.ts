import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { layerTile, normalizeArcGIS, QUIET, TILE_LIMIT, tileBBox } from './gisFetch';

const layer = (id: string, service = id) => ({ id, layer: 'storm' as const, noun: 'Storm pipe', adapter: 'arcgis' as const, url: `https://gis.example.gov/${service}/MapServer/${id.length}`, coverage: [-180, -85, 180, 85] as [number, number, number, number] });
const [w, s] = tileBBox(16, 15000, 26000);
const answer = () => new Response(JSON.stringify({ objectIdFieldName: 'OBJECTID', fields: [{ name: 'OBJECTID', type: 'esriFieldTypeOID' }], features: [{ attributes: { OBJECTID: 1 }, geometry: { paths: [[[w + 0.001, s + 0.001], [w + 0.002, s + 0.002]]] } }] }));
const silent = (_: unknown, init?: RequestInit) => new Promise<Response>((_ok, no) => init?.signal?.addEventListener('abort', () => no(new Error('timeout'))));

describe('a publisher that does not answer', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const tile = async (l: ReturnType<typeof layer>, x = 15000, stored?: Map<string, never>) => {
    const t0 = Date.now(); const p = layerTile(l, 'discovered', 16, x, 26000, null, undefined, stored ? { stored } : {}).then((r) => ({ r, ms: Date.now() - t0 }));
    await vi.advanceTimersByTimeAsync(TILE_LIMIT + 100);
    return p;
  };
  it('holds a tile no longer than the limit, is then left alone for a minute, and is asked again by itself', async () => {
    const f = vi.fn(silent); vi.stubGlobal('fetch', f);
    const l = layer('quiet-a');
    const first = await tile(l, 15000), second = await tile(l, 15001);
    expect(first.r.error).toMatch(/did not answer in time/); expect(first.ms).toBeLessThanOrEqual(TILE_LIMIT); expect(second.r.error).toBeTruthy();
    f.mockClear();
    const third = await tile(l, 15002);
    expect(third.ms).toBe(0); expect(third.r.error).toMatch(/asked again/); // said at once, and as an error: never "nothing here"
    f.mockImplementation(async () => answer());
    await vi.advanceTimersByTimeAsync(QUIET);
    expect((await tile(l, 15000)).r).toMatchObject({ records: [{ id: 'quiet-a:1' }] });
  });
  it('never holds back another publisher', async () => {
    vi.stubGlobal('fetch', vi.fn((u: string, i?: RequestInit) => (String(u).includes('quiet-b') ? silent(u, i) : Promise.resolve(answer()))));
    const [bad, good] = [tile(layer('quiet-b')), layerTile(layer('fine-b'), 'discovered', 16, 15000, 26000, null)];
    expect((await good).records).toHaveLength(1); expect((await bad).r.error).toBeTruthy();
  });
  it('the older stored copy is shown, with its date, when the publisher fails', async () => {
    vi.stubGlobal('fetch', vi.fn(silent));
    const old = { records: [{ id: 'quiet-c:9' }], truncated: false, fetchedAt: '2026-01-02T00:00:00Z', at: Date.parse('2026-01-02') };
    const { r } = await tile(layer('quiet-c'), 15000, new Map([['quiet-c', old as never]]));
    expect(r.records).toHaveLength(1); expect(r.error).toMatch(/Showing records retrieved 2026-01-02/);
  });
});

describe('records as published', () => {
  const l = { id: 'd', layer: 'sewer' as const, noun: 'Sewer main' }, line = (id: number, c: number[][], extra = {}) => ({ attributes: { OBJECTID: id, ...extra }, geometry: { paths: [c] } });
  const A = [[-106.307458, 42.841984], [-106.307458, 42.841215]], B = [[-106.3, 42.84], [-106.3, 42.85]];
  it('one pipe joined to its work orders is one record; two shapes under one number are two', () => {
    expect(normalizeArcGIS(l, [line(168, A, { WORK_DATE: '2019' }), line(168, A, { WORK_DATE: '2020' }), line(169, B)]).map((r) => r.id)).toEqual(['d:168', 'd:169']);
    const two = normalizeArcGIS(l, [line(1, A), line(1, B), line(1, B)]);
    expect(two).toHaveLength(2); expect(new Set(two.map((r) => r.id)).size).toBe(2);
  });
  it('a line with no length is left out', () => {
    expect(normalizeArcGIS(l, [line(1, [[-71.471013, 42.763976], [-71.47101301, 42.76397601]]), line(2, A)]).map((r) => r.id)).toEqual(['d:2']);
  });
});
