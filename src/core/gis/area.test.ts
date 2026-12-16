import { describe, expect, it } from 'vitest';
import { aboutArea, boxRing, freehandRing, insideRing, ringAreaPx, simplify, type Px } from './area';

const circle = (n: number, r: number): Px[] => Array.from({ length: n }, (_, i) => [200 + r * Math.cos((i / n) * 2 * Math.PI), 200 + r * Math.sin((i / n) * 2 * Math.PI)]);

describe('area selection', () => {
  it('drops points that add nothing', () => {
    expect(simplify([[0, 0], [5, 0.1], [10, 0]], 1)).toEqual([[0, 0], [10, 0]]);
    expect(simplify([[0, 0], [5, 8], [10, 0]], 1)).toHaveLength(3);
  });
  it('keeps the size of a freehand shape with few points', () => {
    const r = freehandRing(circle(400, 100))!;
    expect(r.length).toBeLessThan(80);
    expect(ringAreaPx(r) / (Math.PI * 100 * 100)).toBeGreaterThan(0.95);
  });
  it('cuts off the tail where an outline crosses itself', () => {
    // A square whose last stroke overshoots its start.
    const r = freehandRing([[0, 0], [100, 0], [100, 100], [0, 100], [0, 50], [10, -20], [30, -20]])!;
    expect(ringAreaPx(r)).toBeGreaterThan(8500);
    expect(Math.min(...r.map((p) => p[1]))).toBeGreaterThan(-1);
  });
  it('is nothing for a click or a straight stroke', () => {
    expect(freehandRing([[0, 0], [2, 1], [3, 1]])).toBeNull();
    expect(freehandRing([[0, 0], [50, 50], [100, 100]])).toBeNull();
  });
  it('tests what is inside', () => {
    const ring = boxRing([0, 0], [10, 10]);
    expect(insideRing([5, 5], ring)).toBe(true);
    expect(insideRing([5, 11], ring)).toBe(false);
  });
  it('writes a size people can read', () => {
    expect(aboutArea(93)).toBe('About 1,000 sq ft');
    expect(aboutArea(4046.86 * 2.34)).toBe('About 2.3 acres');
    expect(aboutArea(2.59e6 * 3)).toBe('About 3.0 sq mi');
  });
});
