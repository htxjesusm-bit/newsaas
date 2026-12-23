import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetStore, _setHealth, checkSources, healthOf, lastEditOf, storeRecords, toRows } from './gisStore';
import { layerTile } from './gisFetch';
import { LAYER_INDEX } from './gisRegistry';
import { geojsonInBox, parseSourceUrl } from './publicGis';

const meta = { id: 'coh-water-main', sourceId: 'coh-water', agency: 'City of Houston', url: 'https://example.invalid/0', cls: 'official_record', confidence: 'recorded', license: 'Public' };
const rec = { id: 'coh-water-main:7', layer: 'water', noun: 'Water main', name: 'Water main 7', g: { t: 'l' as const, c: [[-95.37, 29.76], [-95.369, 29.761]] as [number, number][] }, a: { Diameter: '8 in', 'Install date': '1987-05-01', Owner: 'City of Houston' } };

describe('public GIS store', () => {
  beforeEach(() => _resetStore());
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('maps records to rows keeping source, owner, installation and the publisher edit date', () => {
    _setHealth({ layerId: 'coh-water-main', status: 'ok', lastEdit: '2025-02-06T12:00:00Z', failures: 0 });
    const [r] = toRows(meta, [rec]);
    expect(r).toMatchObject({ layer_id: 'coh-water-main', source_record_id: '7', category: 'water', agency: 'City of Houston', owner: 'City of Houston', installed: '1987-05-01', source_updated: '2025-02-06', source_class: 'official_record' });
    expect(JSON.parse(r.geojson)).toEqual({ type: 'LineString', coordinates: rec.g.c });
  });

  it('writes in batches and steps aside when the database is not ready, without throwing', async () => {
    const rpc = vi.fn(async () => ({ data: 1, error: null }));
    expect(await storeRecords({ from: () => null, rpc }, meta, [rec])).toBe(1);
    const failing = vi.fn(async () => ({ data: null, error: { message: 'function public_gis_upsert_features does not exist' } }));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await storeRecords({ from: () => null, rpc: failing }, meta, [rec])).toBeNull();
    expect(await storeRecords({ from: () => null, rpc }, meta, [rec])).toBeNull(); // paused for a while after an error
  });

  it('health job records edit dates and coordinate systems, and logs a source that is down', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async (url: string) => {
      const u = String(url);
      if (u.includes('wHydrant')) return new Response('down', { status: 500 });
      if (u.includes('returnCountOnly')) return Response.json({ count: 1234 });
      if (u.includes('resultRecordCount=1')) return Response.json({ features: [{ attributes: { OBJECTID: 1 } }] });
      if (u.includes('interpreter')) return Response.json({ elements: [] });
      return Response.json({ name: 'Layer', editingInfo: { dataLastEditDate: Date.parse('2025-02-06T00:00:00Z') }, sourceSpatialReference: { wkid: 102740, latestWkid: 2278 } });
    });
    const res = await checkSources(null);
    expect(res.length).toBeGreaterThan(10);
    expect(healthOf('coh-water-main')).toMatchObject({ status: 'ok', recordCount: 1234, crs: 'EPSG:2278', lastEdit: '2025-02-06T00:00:00.000Z' });
    expect(healthOf('coh-hydrant')).toMatchObject({ status: 'down', failures: 1 });
    expect(err.mock.calls.some((c) => String(c[0]).includes('source down: coh-hydrant'))).toBe(true);
    expect(lastEditOf('coh-water-main')).toBe(Date.parse('2025-02-06T00:00:00Z'));
  });

  // 227 single writes at one moment kept sign-in waiting for up to 11 seconds each (2026-12-23).
  it('stores what the health job found in a few writes, one after the other, and keeps an area it was not told again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async (url: string) => {
      const u = String(url);
      if (u.includes('returnCountOnly')) return Response.json({ count: 5 });
      if (u.includes('resultRecordCount=1')) return Response.json({ features: [{ attributes: { OBJECTID: 1 } }] });
      if (u.includes('interpreter')) return Response.json({ elements: [] });
      const wkid = u.includes('wHydrant') ? 4326 : 2278;
      return Response.json({ name: 'Layer', extent: { xmin: -96, ymin: 29, xmax: -95, ymax: 30, spatialReference: { wkid } } });
    });
    const writes: Record<string, unknown>[][] = []; let open = 0, most = 0;
    const q: Record<string, unknown> = {}; for (const m of ['select', 'eq', 'order', 'limit']) q[m] = () => q;
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    q.upsert = async (rows: Record<string, unknown>[]) => { most = Math.max(most, ++open); await new Promise((r) => { setTimeout(r, 1); }); open--; writes.push([rows].flat()); return { error: null }; };
    const res = await checkSources({ from: () => q, rpc: async () => ({ data: null, error: null }) } as never);
    expect(new Set(writes.flat().map((r) => r.layer_id)).size).toBe(res.length);
    expect(writes.length).toBeLessThanOrEqual(6);
    expect(most).toBe(1);
    // Rows written together name the same columns: a missing one would be stored as empty.
    for (const w of writes) expect(new Set(w.map((r) => Object.keys(r).sort().join())).size).toBe(1);
    expect(writes.flat().filter((r) => 'extent' in r).length).toBeGreaterThan(0);
    expect(writes.flat().every((r) => !('extent' in r) || Array.isArray(r.extent))).toBe(true);
  });

  it('refreshes a cached tile once the publisher has edited the layer since (incremental update)', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', async () => { calls++; return Response.json({ features: [{ attributes: { OBJECTID: calls }, geometry: { paths: [[[-95.37, 29.76], [-95.369, 29.761]]] } }] }); });
    const l = LAYER_INDEX.get('coh-sewer-gravity')!;
    const a = await layerTile(l, 'official_record', 16, 15405, 27120, null);
    const b = await layerTile(l, 'official_record', 16, 15405, 27120, null);
    expect(calls).toBe(1);
    expect(b.records[0].id).toBe(a.records[0].id);
    _setHealth({ layerId: 'coh-sewer-gravity', status: 'ok', lastEdit: new Date(Date.now() + 1000).toISOString(), failures: 0 });
    await layerTile(l, 'official_record', 16, 15405, 27120, null);
    expect(calls).toBe(2);
  });
});

describe('WFS and GeoJSON sources', () => {
  const box: [number, number, number, number] = [-95.4, 29.7, -95.3, 29.8];
  it('recognizes ArcGIS, WFS and GeoJSON addresses and rejects unsafe ones', () => {
    expect(parseSourceUrl('https://gis.example.org/arcgis/rest/services/W/MapServer/3').kind).toBe('arcgis');
    expect(parseSourceUrl('https://gis.example.org/geoserver/wfs?service=WFS&typeNames=util:water_mains')).toMatchObject({ kind: 'wfs', typeName: 'util:water_mains' });
    expect(parseSourceUrl('https://data.example.org/files/sewer.geojson').kind).toBe('geojson');
    expect(() => parseSourceUrl('https://gis.example.org/geoserver/wfs?service=WFS')).toThrow(/typeNames/);
    expect(() => parseSourceUrl('https://data.example.org/x.geojson?apikey=1')).toThrow(/key/);
    expect(() => parseSourceUrl('https://10.0.0.1/x.geojson')).toThrow();
    expect(() => parseSourceUrl('http://data.example.org/x.geojson')).toThrow(/https/);
  });
  it('keeps features in the area, fixes swapped axes, and refuses other coordinate systems', () => {
    const fc = (feats: object[], crs?: string) => ({ type: 'FeatureCollection', ...(crs ? { crs: { properties: { name: crs } } } : {}), features: feats });
    const line = (c: number[][]) => ({ type: 'Feature', properties: { Diameter: 8, empty: '' }, geometry: { type: 'LineString', coordinates: c } });
    const r = geojsonInBox(fc([line([[-95.35, 29.75], [-95.34, 29.76]]), line([[-97, 30], [-97.1, 30.1]])]), box);
    expect(r.features).toHaveLength(1);
    expect(r.features[0].properties).toEqual({ Diameter: '8' });
    const sw = geojsonInBox(fc([line([[29.75, -95.35], [29.76, -95.34]])], 'urn:ogc:def:crs:EPSG::4326'), box);
    expect(sw.swapped).toBe(true);
    expect((sw.features[0].geometry as GeoJSON.LineString).coordinates[0]).toEqual([-95.35, 29.75]);
    expect(() => geojsonInBox(fc([line([[3100000, 13800000], [3100100, 13800100]])], 'EPSG:2278'), box)).toThrow(/EPSG:2278/);
    expect(() => geojsonInBox(fc([line([[3100000, 13800000], [3100100, 13800100]])]), box)).toThrow(/WGS 84/);
  });
});
