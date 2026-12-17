import { describe, expect, it } from 'vitest';
import { drawnFeatures, hiddenLayersAt, WATER_STORM_LINE_ZOOM, WATER_STORM_MIN_ZOOM } from './mapVisibility';

const f = (id: string, layer: string, kind: string, reference?: object) => ({ id, layer, geometry: { kind }, reference });
const all = [f('own hydrant', 'water', 'point'), f('own main', 'water', 'line'), f('public hydrant', 'water', 'point', {}), f('own manhole', 'storm', 'point'), f('own pole', 'aerial', 'point')];
const at = (z: number) => drawnFeatures(all, new Set(hiddenLayersAt(z))).map((x) => x.id);

describe('map pins and zoom', () => {
  it('keeps company pins at every zoom, and hides only dense lines and public records', () => {
    for (const z of [3, 9, 14, WATER_STORM_LINE_ZOOM - 0.1]) expect(at(z)).toEqual(['own hydrant', 'own manhole', 'own pole']);
  });
  it('draws the lines from the neighborhood, and the public structures on them from the street', () => {
    for (const z of [WATER_STORM_LINE_ZOOM, WATER_STORM_MIN_ZOOM - 0.1]) expect(at(z)).toEqual(['own hydrant', 'own main', 'own manhole', 'own pole']);
  });
  it('draws everything again on zooming back in, without changing the records', () => {
    const before = JSON.stringify(all); at(4);
    expect(at(WATER_STORM_MIN_ZOOM)).toHaveLength(all.length);
    expect(JSON.stringify(all)).toBe(before);
  });
});
