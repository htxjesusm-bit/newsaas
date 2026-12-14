import { describe, expect, it } from 'vitest';
import { GeorefError, fitAffine, fitQuality, fromMerc, imageCorners, metersPerPixel, pixelToLatLng, toMerc, type ControlPoint } from './georef';

// A drawing 2000 × 1500 px at 0.1 m per pixel, rotated 30°, placed in Houston.
const origin = toMerc([29.76, -95.37]);
const k = 1 / Math.cos((29.76 * Math.PI) / 180); // ground meters → mercator meters at this latitude
const rot = (30 * Math.PI) / 180;
const truth = (x: number, y: number) => fromMerc([origin[0] + k * 0.1 * (x * Math.cos(rot) + y * Math.sin(rot)), origin[1] + k * 0.1 * (x * Math.sin(rot) - y * Math.cos(rot))]);
const cp = (x: number, y: number, shiftM = 0): ControlPoint => { const [lat, lng] = truth(x, y); return { id: `${x},${y}`, px: [x, y], at: [lat + shiftM / 111_320, lng] }; };

describe('control-point georeferencing', () => {
  it('needs three well spread points', () => {
    expect(() => fitAffine([cp(0, 0), cp(100, 100)])).toThrow(GeorefError);
    expect(() => fitAffine([cp(0, 0), cp(500, 500), cp(1000, 1000)])).toThrow(/line/);
  });
  it('three points fit exactly and are flagged as unchecked', () => {
    const fit = fitAffine([cp(0, 0), cp(2000, 0), cp(0, 1500)]);
    expect(fit.rmseM).toBeNull();
    expect(fitQuality(fit).tone).toBe('warning');
    const [lat, lng] = pixelToLatLng(fit, [1000, 750]);
    const [tl, tg] = truth(1000, 750);
    expect(Math.abs(lat - tl) * 111_320).toBeLessThan(0.01);
    expect(Math.abs(lng - tg) * 111_320).toBeLessThan(0.01);
    expect(metersPerPixel(fit, [29.76, -95.37])).toBeCloseTo(0.1, 3);
  });
  it('recovers the transform from four exact points with near-zero error', () => {
    const fit = fitAffine([cp(0, 0), cp(2000, 0), cp(2000, 1500), cp(0, 1500)]);
    expect(fit.rmseM!).toBeLessThan(0.01);
    expect(fitQuality(fit).tone).toBe('success');
    const corners = imageCorners(fit, 2000, 1500);
    const [lat, lng] = truth(2000, 1500);
    expect(Math.abs(corners[2][0] - lng) * 111_320).toBeLessThan(0.01);
    expect(Math.abs(corners[2][1] - lat) * 111_320).toBeLessThan(0.01);
  });
  it('reports a misplaced point as a large residual', () => {
    const fit = fitAffine([cp(0, 0), cp(2000, 0), cp(2000, 1500), cp(0, 1500), cp(1000, 700, 25)]);
    expect(fit.rmseM!).toBeGreaterThan(5);
    expect(fit.residualsM.indexOf(Math.max(...fit.residualsM))).toBe(4);
    expect(fitQuality(fit).tone).toBe('danger');
  });
});
