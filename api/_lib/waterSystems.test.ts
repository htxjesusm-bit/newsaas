import { describe, expect, it } from 'vitest';
import { searchName, stateTotals, statusOf, systemQuery, type SystemRow } from './waterSystems';
import { systemsToSearch } from './engine/systems';

describe('water systems', () => {
  it('searches under the utility\'s own name, not its generic words', () => {
    expect(searchName('CITY OF HOUSTON')).toBe('Houston');
    expect(searchName('AQUA TEXAS INC')).toBe('Aqua Texas');
    expect(searchName('HARRIS COUNTY MUD 165')).toBe('Harris County 165');
    expect(systemQuery('WATER SUPPLY CORPORATION', 'Texas', 'TX')).toBeNull();
    expect(systemQuery('NAVAJO TRIBAL UTILITY', undefined, 'R9')).toBeNull();
    expect(systemQuery('CITY OF BELLVILLE', 'Texas', 'TX')).toMatch(/^\("Bellville"\) AND \("Texas" OR TX\) AND \(water/);
  });
  it('a service area without main records is "missing", below the network standard "partial"', () => {
    expect(statusOf(0, 50_000)).toBe('missing');
    expect(statusOf(50, 50_000)).toBe('partial');
    expect(statusOf(200, 50_000)).toBe('mapped');
    expect(statusOf(10, 300)).toBe('mapped');
  });
  it('searches the unmapped systems, most people first, and totals every state', () => {
    const rows: SystemRow[] = [['TX1', 'A', 'TX', 1000, [0, 0, 1, 1], 500, 1, 0], ['TX2', 'B', 'TX', 90_000, [0, 0, 1, 1], 0, 0, 1], ['OK1', 'C', 'OK', 5000, [0, 0, 1, 1], 3, 1, 0]];
    expect(systemsToSearch(rows).map((r) => r[0])).toEqual(['TX2', 'OK1']);
    expect(stateTotals(rows).find((t) => t.st === 'TX')).toMatchObject({ systems: 2, mapped: 1, missing: 1, missingPop: 90_000 });
  });
});
