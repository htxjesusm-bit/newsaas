import { describe, expect, it } from 'vitest';
import { catalogImages, imageTiles, outlineFor, networkImages, NETWORK_IMAGE_MIN_ZOOM, type UsImageRow } from './networkImages';
import type { Catalog } from './reference';

const catalog: Catalog = {
  unconnected: [],
  sources: [{
    id: 'coh-water', provider: 'City of Houston', name: 'Water', homepage: '', class: 'official_record', confidence: 'recorded', contents: '', coverageLabel: '', geometry: '',
    license: '', attribution: '', updated: '', crs: '', accuracy: '', limitations: '', access: '',
    layers: [
      { id: 'coh-water-main', title: 'Water mains', layer: 'water', noun: 'Water main', geometry: 'line', adapter: 'arcgis', tileZoom: 16, minZoom: 15.5, overviewZoom: 14, coverage: [-95.79, 29.51, -94.98, 30.12],
        overviewImage: { service: 'https://gis.example.gov/arcgis/rest/services/Water/MapServer', ids: [2], width: 0.6, shows: 'all water mains' } },
      { id: 'coh-hydrant', title: 'Hydrants', layer: 'water', noun: 'Hydrant', geometry: 'point', adapter: 'arcgis', tileZoom: 16, minZoom: 15.5, coverage: [-95.79, 29.51, -94.98, 30.12] },
    ],
  }],
};
const base = { enabled: true, hiddenSources: new Set<string>(), layersOn: new Set(['water']), filtered: false };

describe('zoomed-out network images', () => {
  it('draws only layers with a publisher map service, from metro zoom up to where records load', () => {
    const r = networkImages(catalog, base);
    expect(r.map((x) => x.id)).toEqual(['coh-water-main']);
    expect(r[0]).toMatchObject({ sourceId: 'coh-water', minZoom: NETWORK_IMAGE_MIN_ZOOM, maxZoom: 14, provider: 'City of Houston', coverage: [-95.79, 29.51, -94.98, 30.12] });
  });
  it('follows the same switches as the records: public data, source, layer, filters', () => {
    expect(networkImages(catalog, { ...base, enabled: false })).toEqual([]);
    expect(networkImages(catalog, { ...base, hiddenSources: new Set(['coh-water']) })).toEqual([]);
    expect(networkImages(catalog, { ...base, layersOn: new Set(['sewer']) })).toEqual([]);
    expect(networkImages(catalog, { ...base, filtered: true })).toEqual([]); // an image cannot be filtered
    expect(networkImages(null, base)).toEqual([]);
  });
  it('asks the service to draw its own records in the layer color, at 2x for sharp lines', () => {
    const t = imageTiles('https://gis.example.gov/MapServer', [21, 22], '#a0522d', 0.9);
    expect(t.startsWith('https://gis.example.gov/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&dpi=192')).toBe(true);
    const dyn = JSON.parse(decodeURIComponent(new URL(t.replace('{bbox-epsg-3857}', '0')).searchParams.get('dynamicLayers')!));
    expect(dyn.map((d: { id: number }) => d.id)).toEqual([21, 22, 100021, 100022]) // colored lines, then their outlines;
    expect(dyn[0].drawingInfo.renderer.symbol).toMatchObject({ color: [160, 82, 45, 255], width: 0.9 });
    expect(networkImages(catalog, { ...base, color: () => '#52525b' })[0].tiles).toContain(encodeURIComponent('[82,82,91,255]'));
  });
});

describe('image outlines', () => {
  it('draws each line over an outline that stands out on imagery, colored lines on top', () => {
    expect(outlineFor('#8b5a2b')).toEqual([255, 255, 255, 120]);
    expect(outlineFor('#facc15')).toEqual([24, 24, 27, 120]);
    const dyn = JSON.parse(decodeURIComponent(imageTiles('https://x.gov/MapServer', [4], '#8b5a2b', 0.9).split('dynamicLayers=')[1].split('&')[0]));
    expect(dyn.map((d: { id: number }) => d.id)).toEqual([4, 100004]);
    expect(dyn[1]).toMatchObject({ source: { mapLayerId: 4 }, drawingInfo: { renderer: { symbol: { width: 2.1, color: [255, 255, 255, 120] } } } });
  });
});

describe('nationwide network images', () => {
  const row = (id: string, layer: string, ext: [number, number, number, number]): UsImageRow => [id, `https://gis.example.gov/arcgis/rest/services/${id}/MapServer`, 3, layer, ext, 100, `${id} mains`, 'City of Example', 10];
  const rows = [row('a', 'water', [-97.8, 30.2, -97.6, 30.4]), row('b', 'sewer', [-97.8, 30.2, -97.6, 30.4]), row('far', 'water', [-80, 40, -79.9, 40.1])];
  const o = { enabled: true, hiddenSources: new Set<string>(), layersOn: new Set(['water', 'sewer']), filtered: false };
  const view = { bounds: [-98, 30, -97.4, 30.6] as [number, number, number, number], zoom: 11 };
  it('draws only layers in view, from city scale until simplified records load, in Ractify colors', () => {
    const im = catalogImages(rows, view, o);
    expect(im.map((i) => i.id)).toEqual(['img:a', 'img:b']);
    expect(im[0]).toMatchObject({ minZoom: 10, maxZoom: 14, provider: 'City of Example', coverage: [-97.8, 30.2, -97.6, 30.4] });
    expect(decodeURIComponent(im[0].tiles)).toContain('"mapLayerId":3');
    expect(catalogImages(rows, { ...view, zoom: 14.5 }, o)).toEqual([]);
    expect(catalogImages(rows, { ...view, zoom: 8 }, o)).toEqual([]);
  });
  it('respects layers turned off, hidden publishers and record filters', () => {
    expect(catalogImages(rows, view, { ...o, layersOn: new Set(['sewer']) }).map((i) => i.id)).toEqual(['img:b']);
    expect(catalogImages(rows, view, { ...o, hiddenSources: new Set(['disc:a']) }).map((i) => i.id)).toEqual(['img:b']);
    expect(catalogImages(rows, view, { ...o, filtered: true })).toEqual([]);
    // A publisher that draws its layer only from zoom 12 is not asked for pictures further out.
    const late = rows.map((r) => [...r.slice(0, 8), r[0] === 'a' ? 12 : 10] as UsImageRow);
    expect(catalogImages(late, view, o).map((i) => i.id)).toEqual(['img:b']);
    expect(catalogImages(late, { ...view, zoom: 12 }, o)[0]).toMatchObject({ id: 'img:a', minZoom: 12 });
    // Layers drawn only at street level take no place, and only mains are pictured.
    expect(catalogImages(rows, view, { ...o, drawFrom: (l) => (l === 'water' ? 15.5 : 0) }).map((i) => i.id)).toEqual(['img:b']);
    expect(catalogImages([row('c', 'sewer', [-97.8, 30.2, -97.6, 30.4])].map((r) => { r[6] = 'Sewer Lateral Line'; return r; }), view, o)).toEqual([]);
  });
});
