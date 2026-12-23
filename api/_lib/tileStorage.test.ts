import { afterEach, describe, expect, it, vi } from 'vitest';
import { FEDERAL_LAND_SOURCES } from './federalLand';
import { listedId, ONLY, whereOf } from './layerFilter';
import { MIXED } from './mixedSystems.data';
import { SOURCES } from './gisRegistry';
import { layerIdFor } from './engine/discovery';
import { tileAction } from './tileAction';
import { US_ROWS } from './usCatalog.data';

// The publisher response is stubbed below. Resolve its host locally too, so this test
// still exercises the cache and the public-address check without contacting the network.
vi.mock('node:dns/promises', () => ({ lookup: async () => [{ address: '93.184.215.14', family: 4 }] }));

afterEach(() => vi.unstubAllGlobals());
const kc = (n: number) => `https://gismaps.kingcounty.gov/arcgis/rest/services/Wastewater/KCWTD_localconveyance/MapServer/${n}`;

it('layers that share one table ask only for their own records', () => {
  expect(whereOf(kc(6))).toBe("NMNL_PRBL_FLOW_CODE='D'");
  expect(whereOf(kc(7))).toContain("'S'");
  expect(whereOf('https://gis.example.gov/arcgis/rest/services/Water/MapServer/1')).toBe('1=1');
  const hand = [...SOURCES, ...FEDERAL_LAND_SOURCES].flatMap((s) => s.layers.map((l) => l.url)).filter((u) => !!u);
  const listed = new Set([...US_ROWS.map((r) => r[1]), ...hand].map((u) => u!.toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '')));
  expect(Object.keys(ONLY).filter((k) => !listed.has(k))).toEqual([]); // every condition belongs to a listed layer
});

it('a tile of many layers asks the database once and stores no record twice', async () => {
  const rows = US_ROWS.filter((r) => /arcgis\/rest/i.test(r[1])).slice(0, 12), [known] = rows;
  const asked: string[][] = [], saved: string[] = []; let busy = 0, most = 0;
  const q = { select: () => q, eq: () => q, in: (_c: string, ids: string[]) => { asked.push(ids); return q; },
    then: (f: (v: unknown) => void) => f({ data: asked.length ? [{ layer_id: known[0], records: [], truncated: false, fetched_at: new Date().toISOString() }] : [], error: null }) };
  const rpc = vi.fn(async () => ({ data: 0, error: null }));
  const db = { rpc, from: (t: string) => (t === 'public_gis_tiles' ? { ...q, upsert: async (r: { layer_id: string }) => { most = Math.max(most, ++busy); await new Promise((d) => setTimeout(d, 5)); busy--; saved.push(r.layer_id); return { error: null }; } }
    : { select: () => ({ in: async () => ({ data: [], error: null }) }) }) };
  const fetched: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (u: unknown) => { fetched.push(String(u)); return new Response(JSON.stringify({ features: [{ attributes: { OBJECTID: 1 }, geometry: { paths: [[[-100, 40], [-100.001, 40]]] } }] }), { headers: { 'content-type': 'application/json' } }); }));
  const discovered = rows.map((r) => ({ id: r[0], url: r[1], title: r[2], layer: r[5], noun: 'Water main', geometry: r[7] === 'l' ? 'line' : 'point' }));
  const r = await tileAction({ z: 16, x: 14563, y: 24800, layers: [], discovered }, db as never);
  expect(Object.keys(r.results)).toHaveLength(12);
  expect(asked).toHaveLength(1); expect(asked[0]).toHaveLength(12);
  expect(fetched.some((u) => u.includes(known[1]))).toBe(false); // the stored copy was used
  expect(saved).toHaveLength(11); expect(most).toBeLessThanOrEqual(2);
  expect(rpc).not.toHaveBeenCalledWith('public_gis_upsert_features', expect.anything());
  expect(layerIdFor(known[1])).toBe(known[0]);
});

it('background sweeps never touch the tile cache or the record store, only the review state', async () => {
  const rows = US_ROWS.filter((r) => /arcgis\/rest/i.test(r[1])).slice(20, 24), tables: string[] = [];
  const rpc = vi.fn(async () => ({ data: 0, error: null }));
  const db = { rpc, from: (t: string) => { tables.push(t); return { select: () => ({ in: async () => ({ data: [], error: null }) }) }; } };
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ features: [{ attributes: { OBJECTID: 1 }, geometry: { paths: [[[-100, 40], [-100.001, 40]]] } }] }), { headers: { 'content-type': 'application/json' } })));
  const discovered = rows.map((r) => ({ id: r[0], url: r[1], title: r[2], layer: r[5], noun: 'Water main', geometry: r[7] === 'l' ? 'line' : 'point' }));
  const r = await tileAction({ z: 16, x: 14564, y: 24801, layers: [], discovered }, db as never, undefined, { keep: false });
  expect(Object.keys(r.results)).toHaveLength(4);
  expect(Object.values(r.results).some((t) => t.error)).toBe(false);
  expect(new Set(tables)).toEqual(new Set(['public_gis_sources']));
  expect(rpc).not.toHaveBeenCalled();
});

describe('tables that hold storm drains and sewage together', () => {
  const pairs = Object.entries(MIXED);
  it('lists each half on its own, with the publisher\'s own column telling them apart', () => {
    expect(pairs.length).toBeGreaterThan(50);
    const row = new Map(US_ROWS.map((r) => [r[0], r]));
    for (const [id, m] of pairs) { const r = row.get(id)!; expect(r, id).toBeTruthy(); expect(r[1]).toBe(m.url); expect(whereOf(r[1], id)).toBe(m.where); }
    const halves = new Map<string, string[]>(); for (const [id, m] of pairs) halves.set(m.url, [...(halves.get(m.url) ?? []), row.get(id)![5]]);
    for (const h of halves.values()) expect(new Set(h).size).toBe(h.length); // never the same utility twice
  });
  it('takes the second half\'s id only together with its own address', () => {
    const [id, m] = pairs.find(([i, x]) => i !== layerIdFor(x.url))!;
    expect(listedId(m.url, id, 'hash')).toBe(id);
    expect(listedId('https://gis.example.gov/arcgis/rest/services/Water/MapServer/1', id, 'hash')).toBe('hash');
    expect(listedId(m.url, 'd-000000000000', 'hash')).toBe('hash');
  });
});
it('asks the federal drainage tables only for storm pipes, lined channels and culverts over water', () => {
  const where = (id: string) => SOURCES.flatMap((s) => s.layers).find((l) => l.id === id)?.where ?? '';
  expect(where('nhd-storm-pipe')).toMatch(/4282\d/); expect(where('nhd-storm-channel')).toContain('33603'); expect(where('nbi-culvert')).toContain("'19'");
});
