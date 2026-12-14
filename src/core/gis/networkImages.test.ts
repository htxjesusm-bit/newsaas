import { describe, expect, it } from 'vitest';
import { imageTiles, networkImages, NETWORK_IMAGE_MIN_ZOOM } from './networkImages';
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
    expect(dyn.map((d: { id: number }) => d.id)).toEqual([21, 22]);
    expect(dyn[0].drawingInfo.renderer.symbol).toMatchObject({ color: [160, 82, 45, 255], width: 0.9 });
    expect(networkImages(catalog, { ...base, color: () => '#52525b' })[0].tiles).toContain(encodeURIComponent('[82,82,91,255]'));
  });
});
