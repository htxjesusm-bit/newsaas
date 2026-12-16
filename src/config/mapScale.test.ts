import { describe, expect, it } from 'vitest';
import { isCloseUp, metersPerPixel, SCALE_BAR_PX } from './mapScale';

/** What MapLibre's scale bar shows for a width: the largest of 1, 2, 3, 5 × 10ⁿ that fits. */
const bar = (v: number) => { const p = 10 ** Math.floor(Math.log10(v)); const d = v / p; return p * (d >= 10 ? 10 : d >= 5 ? 5 : d >= 3 ? 3 : d >= 2 ? 2 : 1); };

describe('close-up threshold', () => {
  it.each([[0], [29.76], [40.7], [47.6], [61.2]])('is where the scale bar reads 50 m and 100 ft, at latitude %s', (lat) => {
    let z = 10;
    while (!isCloseUp(lat, z)) z += 0.001;
    const m = metersPerPixel(lat, z) * SCALE_BAR_PX;
    expect(bar(m)).toBe(50);
    expect(bar((m - 0.1) * 3.28084)).toBe(100);
  });
  it('falls at different zooms in different places', () => {
    expect(isCloseUp(29.76, 16.7)).toBe(false);
    expect(isCloseUp(61.2, 16.7)).toBe(true);
  });
  it('does not flicker at the edge', () => {
    const z = 17; // Houston: a hair outside the threshold
    expect(isCloseUp(29.76, z)).toBe(false);
    expect(isCloseUp(29.76, z, true)).toBe(true);
    expect(isCloseUp(29.76, 16.5, true)).toBe(false);
  });
});
