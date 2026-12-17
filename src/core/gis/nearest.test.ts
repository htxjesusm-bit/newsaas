import { describe, expect, it } from 'vitest';
import { closestPair, nearestServices } from './nearest';
import type { GisFeature, LatLng } from './types';

const at: LatLng = [30, -95];
const north = (m: number): LatLng => [30 + m / 110_574, -95];
const line = (id: string, layer: string, m: number) => ({ id, layer, name: id, geometry: { kind: 'line', path: [[north(m)[0], -95.001], [north(m)[0], -94.999]] } }) as unknown as GisFeature;
const pt = (id: string, layer: string, m: number) => ({ id, layer, name: id, geometry: { kind: 'point', at: north(m) } }) as unknown as GisFeature;

describe('nearest utilities of a property', () => {
  it('measures to the closest place on a line, not to its ends', () => {
    const c = closestPair([at], [[north(20)[0], -95.01], [north(20)[0], -94.99]]);
    expect(c.distanceM).toBeGreaterThan(19.5); expect(c.distanceM).toBeLessThan(20.5);
    expect(c.to[1]).toBeCloseTo(-95, 6);
  });
  it('is zero where a line runs under the building', () => {
    const r = 5 / 110_574, ring: LatLng[] = [[30 - r, -95 - r], [30 + r, -95 - r], [30 + r, -95 + r], [30 - r, -95 + r]];
    expect(nearestServices(ring, [line('w', 'water', 0)]).water!.distanceM).toBe(0);
  });
  it('gives the nearest of each service, a line before a closer point, and nothing far away', () => {
    const r = nearestServices([at], [line('w2', 'water', 40), line('w1', 'water', 12), pt('hydrant', 'water', 3), pt('mh', 'sewer', 9), line('g', 'gas', 400)]);
    expect(r.water!.feature.id).toBe('w1');
    expect(r.sewer!.feature.id).toBe('mh');
    expect(r.gas).toBeUndefined(); expect(r.electric).toBeUndefined();
  });
});
