import { afterEach, expect, it, vi } from 'vitest';
import { whereOf } from './layerFilter';
import { layerIdFor } from './engine/discovery';
import { tileAction } from './tileAction';
import { US_ROWS } from './usCatalog.data';

afterEach(() => vi.unstubAllGlobals());
const kc = (n: number) => `https://gismaps.kingcounty.gov/arcgis/rest/services/Wastewater/KCWTD_localconveyance/MapServer/${n}`;

it('layers that share one table ask only for their own records', () => {
  expect(whereOf(kc(6))).toBe("NMNL_PRBL_FLOW_CODE='D'");
  expect(whereOf(kc(7))).toContain("'S'");
  expect(whereOf('https://gis.example.gov/arcgis/rest/services/Water/MapServer/1')).toBe('1=1');
  expect(US_ROWS.filter((r) => whereOf(r[1]) !== '1=1')).toHaveLength(7); // every condition belongs to a listed layer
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
