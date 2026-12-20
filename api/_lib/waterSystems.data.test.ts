import { describe, expect, it } from 'vitest';
import { WS_ROWS, WS_SMALL } from './waterSystems.data';

/** The map's water status reads these lists: a system in neither was counted and has no main on record. */
describe('water system search results', () => {
  it('every system with mains on record is listed once, large or small', () => {
    const big = new Set(WS_ROWS.map((r) => r[0])), small = new Set(WS_SMALL.map((r) => r[0]));
    expect(big.size).toBe(WS_ROWS.length); expect(small.size).toBe(WS_SMALL.length);
    expect(small.size).toBeGreaterThan(1000);
    expect(WS_SMALL.filter(([id, mains, layers]) => big.has(id) || mains < 1 || layers < 1)).toEqual([]);
  });
});
