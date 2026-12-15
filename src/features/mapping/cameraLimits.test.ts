import { describe, expect, it } from 'vitest';
import { keepOnMap, latToY, minZoomFor, reach, yToLat } from './cameraLimits';

const size = { width: 1440, height: 800 };
const onMap = (lat: number, zoom: number, pitch: number, bearing: number) => {
  const world = 512 * 2 ** zoom, y = latToY(lat) * world, r = reach(pitch, bearing, size);
  return r.north <= y + 1 && r.south <= world - y + 1;
};

describe('camera limits', () => {
  it('leaves street and state views alone, at full tilt and any rotation', () => {
    for (const [lat, zoom] of [[29.76, 17], [39.5, 8], [21.3, 12], [64.2, 10]]) for (const bearing of [0, 45, 190]) {
      expect(keepOnMap({ lat, zoom, pitch: 60, bearing }, size)).toEqual({ lat, pitch: 60 });
    }
  });
  it('a tilted, zoomed-out view really does run off the map, and is eased until it does not', () => {
    expect(onMap(39.5, 2, 60, 0)).toBe(false);
    const r = keepOnMap({ lat: 39.5, zoom: 2, pitch: 60, bearing: 0 }, size);
    expect(r.pitch).toBeLessThan(60);
    expect(r.lat).toBe(39.5);
  });
  it('every resulting view shows only map, anywhere in the world', () => {
    for (const zoom of [minZoomFor(size), 2, 3, 4, 5, 8]) for (const lat of [-80, 0, 21, 39.5, 64, 71, 84]) for (const pitch of [0, 30, 60, 70]) for (const bearing of [0, 35, 90, 180, 215, -60]) {
      const r = keepOnMap({ lat, zoom, pitch, bearing }, size);
      expect(onMap(r.lat, zoom, r.pitch, bearing), JSON.stringify({ zoom, lat, pitch, bearing, r })).toBe(true);
      expect(r.pitch).toBeLessThanOrEqual(pitch);
    }
  });
  it('converts latitude both ways', () => { for (const lat of [-60, 0, 21.3, 64.2]) expect(yToLat(latToY(lat))).toBeCloseTo(lat, 9); });
});
