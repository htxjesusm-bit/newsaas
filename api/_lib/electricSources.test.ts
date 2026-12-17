import { describe, expect, it } from 'vitest';
import { ELECTRIC_SOURCES } from './electricSources.js';
import { SOURCES } from './gisRegistry.js';
import { normalizeArcGIS } from './gisFetch.js';

const layers = ELECTRIC_SOURCES.flatMap((s) => s.layers);
describe('power company lines', () => {
  it('are registered once each, over https, as electric lines', () => {
    const ids = SOURCES.flatMap((s) => s.layers.map((l) => l.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of layers) { expect(ids).toContain(l.id); expect(l.url).toMatch(/^https:/); expect(l.layer).toBe('electric'); }
  });
  it('state overhead or underground only where the record does', () => {
    const cmp = layers.find((l) => l.id === 'cmp-3ph')!, path = [[-70, 44], [-70.001, 44]];
    const [a, b, c] = normalizeArcGIS(cmp, [{ attributes: { OBJECTID: 1, FolderPath: 'x/Overhead Line' }, geometry: { paths: [path] } }, { attributes: { OBJECTID: 2, FolderPath: 'x/Cable' }, geometry: { paths: [path] } }, { attributes: { OBJECTID: 3, FolderPath: 'x' }, geometry: { paths: [path] } }]);
    expect(a.a?.Placement).toBe('Overhead'); expect(b.a?.Placement).toBe('Underground'); expect(c.a?.Placement).toBeUndefined();
  });
  it('keep only the pieces of a county-wide circuit that touch the tile, and give each record its own id', () => {
    const l = layers.find((x) => x.id === 'dominion-line')!;
    const near = [[-77.5, 37.5], [-77.501, 37.5]], far = [[-76, 36], [-76.001, 36]];
    const r = normalizeArcGIS(l, [{ attributes: {}, geometry: { paths: [near, far] } }, { attributes: {}, geometry: { paths: [[[-77.5, 37.501], [-77.501, 37.501]]] } }], {}, [-77.51, 37.49, -77.49, 37.51]);
    expect(r).toHaveLength(2); expect(new Set(r.map((x) => x.id)).size).toBe(2);
  });
});
