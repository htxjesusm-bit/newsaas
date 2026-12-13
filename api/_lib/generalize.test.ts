import { describe, expect, it } from 'vitest';
import { mergeLines, simplify } from './generalize';

describe('display generalization', () => {
  it('joins segments that continue each other, in either direction, and stops at junctions', () => {
    const a: [number, number][] = [[0, 0], [1, 0]], b: [number, number][] = [[2, 0], [1, 0]], c: [number, number][] = [[2, 0], [3, 0]];
    const t1: [number, number][] = [[3, 0], [4, 0]], t2: [number, number][] = [[3, 0], [3, 1]]; // junction at [3,0]: three ends meet
    const m = mergeLines([a, b, c, t1, t2]);
    expect(m.reduce((n, x) => n + x.parts, 0)).toBe(5); // every input is in exactly one output
    // At the junction the route continues straight ahead; the side branch stays its own route.
    const main = m.find((x) => x.parts === 4)!;
    expect(main.path).toEqual([[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]);
    expect(m.find((x) => x.parts === 1)!.path).toEqual([[3, 0], [3, 1]]);
    expect(m).toHaveLength(2);
  });
  it('leaves a closed loop and isolated segments intact', () => {
    const m = mergeLines([[[0, 0], [1, 0]], [[1, 0], [1, 1]], [[1, 1], [0, 0]], [[5, 5], [6, 6]]]);
    expect(m.reduce((n, x) => n + x.parts, 0)).toBe(4);
    expect(m.find((x) => x.parts === 1)!.path).toEqual([[5, 5], [6, 6]]);
  });
  it('simplify drops vertices within tolerance and keeps the ends and real bends', () => {
    const p: [number, number][] = [[0, 0], [0.5, 0.000001], [1, 0], [1, 1]];
    expect(simplify(p, 0.0001)).toEqual([[0, 0], [1, 0], [1, 1]]);
  });
});
