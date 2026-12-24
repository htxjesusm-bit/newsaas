import { describe, expect, it } from 'vitest';
import { insideAreas, nearestStreet, placed, unseen, spotsOf, zoned } from './estimateTile';

const sq = (a: number, b: number): [number, number][] => [[a, a], [b, a], [b, b], [a, b], [a, a]];
describe('zones for estimated pipes', () => {
  it('counts a hole in a service area as outside', () => {
    const a = [{ rings: [sq(0, 10), sq(4, 6)] }];
    expect(insideAreas([2, 2], a)).toBe(true); expect(insideAreas([5, 5], a)).toBe(false); expect(insideAreas([11, 5], a)).toBe(false);
  });
  it('keeps every building, and adds an address only where no building stands', () => {
    const m = 1 / 110_540, b = [{ LONGITUDE: -91.5, LATITUDE: 36.7, SQMETERS: 150 }, { LONGITUDE: -91.5, LATITUDE: 36.7 + 300 * m, SQMETERS: 10_000 }];
    const at = (n: number, t = 'Residential') => ({ Longitude: -91.5, Latitude: 36.7 + n * m, Addr_Type: t });
    expect(spotsOf(b, [at(20), at(220), at(120), at(125), at(150), at(160, 'Vacant'), { Longitude: null, Latitude: null }]).map((c) => Math.round((c[1] - 36.7) / m))).toEqual([0, 300, 120, 150]);
  });
  it('places a building listed in metres by the centre of its outline', () => {
    const b = placed({ attributes: { LONGITUDE: 414770.7, LATITUDE: 2120600.5, SQMETERS: 150 }, centroid: { x: -91.2, y: 42.2 } });
    expect(spotsOf([b], [])).toEqual([[-91.2, 42.2]]);
    expect(placed({ attributes: { LONGITUDE: -91.2, LATITUDE: 42.2 } })).toEqual({ LONGITUDE: -91.2, LATITUDE: 42.2 });
  });
  it('cuts a street at the edge of a zone and keeps the part in none, for the possible mains', () => {
    const p = zoned([[1, 1], [3, 1], [13, 1], [15, 1], [30, 1], [32, 1]], 'Main St', [{ rings: [sq(0, 10)] }], [{ rings: [sq(0, 20)] }]);
    expect(p.map((x) => [x.w, x.u, x.c.length])).toEqual([[true, true, 3], [false, true, 2], [false, false, 3]]);
  });
  it('keeps a road with several names once', () => {
    const seen = new Set<string>(); expect(unseen([[0, 0], [1, 0], [2, 0]], seen)).toEqual([[[0, 0], [1, 0], [2, 0]]]);
    expect(unseen([[2, 0], [1, 0], [0, 0]], seen)).toEqual([]);
    expect(unseen([[0, 5], [0, 0], [1, 0], [1, 5]], seen)).toEqual([[[0, 5], [0, 0]], [[1, 0], [1, 5]]]);
  });
  it('finds the nearest point of a street', () => {
    const n = nearestStreet([5, 1], [[[0, 9], [10, 9]], [[0, 3], [10, 3]]], 110_540); expect(n.at).toEqual([5, 3]); expect(n.d).toBeCloseTo(221_080, 0);
    expect(nearestStreet([0, 0], [], 1).at).toBeUndefined();
  });
});
