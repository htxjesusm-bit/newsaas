import { describe, expect, it } from 'vitest';
import { insideAreas, zoned } from './estimateTile';

const sq = (a: number, b: number): [number, number][] => [[a, a], [b, a], [b, b], [a, b], [a, a]];
describe('zones for estimated pipes', () => {
  it('counts a hole in a service area as outside', () => {
    const a = [{ rings: [sq(0, 10), sq(4, 6)] }];
    expect(insideAreas([2, 2], a)).toBe(true); expect(insideAreas([5, 5], a)).toBe(false); expect(insideAreas([11, 5], a)).toBe(false);
  });
  it('cuts a street at the edge of a zone and leaves out the part in none', () => {
    const p = zoned([[1, 1], [3, 1], [13, 1], [15, 1], [30, 1], [32, 1]], 'Main St', [{ rings: [sq(0, 10)] }], [{ rings: [sq(0, 20)] }]);
    expect(p.map((x) => [x.w, x.u, x.c.length])).toEqual([[true, true, 3], [false, true, 2]]);
  });
});
