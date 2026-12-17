import { describe, expect, it } from 'vitest';
import { MAX_LABELS, thinLabels, type LabelSpot } from './labelThinning';

const block = (n: number): LabelSpot[] => Array.from({ length: n }, (_, i) => ({ at: [47.61 + (i % 150) * 0.00005, -122.35 + Math.floor(i / 150) * 0.00005], z: 1, lengthM: i % 97 }));
describe('names on a crowded map', () => {
  it('keeps every name when there are few', () => { const l = block(MAX_LABELS); expect(thinLabels(l)).toBe(l); });
  it('stays under the limit in a dense city and covers the whole area', () => {
    const kept = thinLabels(block(22_000));
    expect(kept.length).toBeLessThanOrEqual(MAX_LABELS); expect(kept.length).toBeGreaterThan(300);
    expect(Math.max(...kept.map((l) => l.at[1])) - Math.min(...kept.map((l) => l.at[1]))).toBeGreaterThan(0.006);
  });
  it('always keeps the selected line’s name, and prefers long lines', () => {
    const sel: LabelSpot = { at: [47.61, -122.35], z: 101, lengthM: 1 }, main: LabelSpot = { at: [47.6135, -122.3465], z: 1, lengthM: 900 };
    const kept = thinLabels([...block(22_000), sel, main]);
    expect(kept).toContain(sel); expect(kept).toContain(main);
  });
  it('holds even when the lines are spread very wide', () => expect(thinLabels(Array.from({ length: 9000 }, (_, i) => ({ at: [30 + i * 0.01, -95] as [number, number], z: 0, lengthM: 1 })))).toHaveLength(MAX_LABELS));
});
