import { describe, expect, it } from 'vitest';
import { connections, GRID_KINDS, gridKindOf, gridReport, totals, WANTED } from './usGrid';

describe('land coverage', () => {
  it('counts each category on its own: one record never makes a square complete', () => {
    const t = totals([[0, 0, 2, '48001', 0b1], [2, 0, 1, '48001', 0b1011], [3, 0, 1, '48001', 0]]);
    expect(t).toMatchObject({ squares: 4, any: 3, none: 1, local: 3 });
    expect(t.byCount.slice(0, 4)).toEqual([1, 2, 0, 1]);
    expect(t.kinds.slice(0, 4)).toEqual([3, 1, 0, 1]);
    expect(t.score).toBeCloseTo(5 / (4 * WANTED));
  });
  it('uses the same categories in every state, and other utilities never add to the score', async () => {
    expect(GRID_KINDS.length).toBe(WANTED + 1);
    expect(totals([[0, 0, 1, '48001', 1 << 13]]).score).toBe(0);
    const us = await gridReport();
    expect(us.states!.length).toBe(52);
    expect(us.states!.reduce((s, x) => s + x.squares, 0)).toBe(us.nation!.squares);
    const ak = await gridReport('AK');
    expect(ak.counties!.reduce((s, c) => s + c.squares, 0)).toBe(ak.total!.squares);
  });
  it('tells ducts and fiber from other telecom', () => {
    expect(GRID_KINDS[gridKindOf('telecom', 'Fiber optic cable')]).toBe('Fiber optic');
    expect(GRID_KINDS[gridKindOf('telecom', 'Telephone line')]).toBe('Telecommunications');
    expect(GRID_KINDS[gridKindOf('electric', 'Duct bank')]).toBe('Conduits and duct banks');
    expect(gridKindOf('something else')).toBe(-1);
  });
  it('lists publishers and the sources that could not be connected', async () => {
    const c = await connections();
    expect(c.providers.length).toBeGreaterThan(1000); expect(c.notConnected.length).toBeGreaterThan(5);
  });
});
