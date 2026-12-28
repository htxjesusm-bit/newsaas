import { afterEach, describe, expect, it, vi } from 'vitest';
import { officialOwns } from '../gisFetch.js';
import { US_ROWS, US_TEXT } from '../usCatalog.data.js';
import { bboxAround } from './geo.js';

vi.mock('../gisNearby.js', () => ({ cloudNear: async () => ({ records: [], unavailable: [] }) }));
const { searchUtilities } = await import('./utilities.js');

const at: [number, number] = [29.76006, -95.36938]; // downtown Houston
const box = bboxAround([at], 150);
const reach = US_ROWS.filter((r) => r[8][0] < box[2] && r[8][2] > box[0] && r[8][1] < box[3] && r[8][3] > box[1] && !officialOwns(box, { layer: r[5], noun: US_TEXT[r[6]], owner: US_TEXT[r[4]] }));
const far = US_ROWS.find((r) => /Boise/.test(US_TEXT[r[4]]))!;
const layerOf = (url: string) => decodeURIComponent(url).split('/query')[0];

describe('records around a place', () => {
  afterEach(() => vi.unstubAllGlobals());
  const search = async (answer: (layer: string) => Response | Promise<Response>) => {
    const asked = new Map<string, number>();
    vi.stubGlobal('fetch', async (u: string) => { const l = layerOf(String(u)); if (/\/query\?/.test(String(u))) asked.set(l, (asked.get(l) ?? 0) + 1); return answer(l); });
    return { asked, out: await searchUtilities({ from: { kind: 'point', at }, radiusM: 150 }, { cache: null, companyId: 'c1', companyFeatures: [], waitMs: 3000 }) };
  };
  const one = (l: string) => new Response(JSON.stringify({ objectIdFieldName: 'OBJECTID', features: [{ attributes: { OBJECTID: l.length }, geometry: { x: at[1], y: at[0] } }] }));

  it('asks every catalogued layer that reaches the place once, not only a few of them', async () => {
    expect(reach.length).toBeGreaterThan(12);
    const { asked, out } = await search(one);
    const arcgis = reach.filter((r) => !/\/resource\//.test(r[1]));
    expect(arcgis.filter((r) => !asked.has(r[1])).map((r) => r[1])).toEqual([]);
    expect(arcgis.every((r) => asked.get(r[1]) === 1)).toBe(true);
    expect(asked.has(far[1])).toBe(false); // another city's layers are left alone
    expect(new Set(out.results.map((r) => r.sourceUrl)).size).toBeGreaterThan(12);
  }, 30_000);
  it('keeps every answer when one publisher is silent, and says which one was', async () => {
    const dead = reach.find((r) => r[7] === 'p' && !/\/resource\//.test(r[1]))![1];
    const { out } = await search((l) => (l === dead ? new Response('down', { status: 500 }) : one(l)));
    expect(new Set(out.results.map((r) => r.sourceUrl)).size).toBeGreaterThan(11);
    expect(out.unavailable.length).toBeGreaterThan(0);
  }, 30_000);
});
