import { describe, expect, it } from 'vitest';
import { US_STATES } from '../../api/_lib/engine/states';
import { isUtilityStyleLayer, streetZoom, utilitiesVisible } from './mapVisibility';

describe('utilities appear at street level only', () => {
  it.each(US_STATES.map((s) => [s.abbr, s.bbox] as const))('%s: hidden at every wider zoom, shown at the 100 ft scale, from south to north', (_abbr, [, s, , n]) => {
    for (const lat of [s, (s + n) / 2, n]) {
      for (let z = 0; z <= 15; z += 0.5) expect(utilitiesVisible(lat, z)).toBe(false);
      expect(utilitiesVisible(lat, streetZoom(lat) - 0.6)).toBe(false);
      expect(utilitiesVisible(lat, streetZoom(lat))).toBe(true);
      expect(utilitiesVisible(lat, 18)).toBe(true);
    }
  });
  it('covers every utility layer of the map style, and none of the basemap or the user\'s own drawing tools', () => {
    for (const id of ['line-solid', 'line-label', 'pins', 'clusters', 'warn', 'actual', 'dwg-1']) expect(isUtilityStyleLayer(id)).toBe(true);
    for (const id of ['bg', 'base', 'base-ov0', 'draft-line', 'area-line', 'prop-line']) expect(isUtilityStyleLayer(id)).toBe(false);
  });
});
