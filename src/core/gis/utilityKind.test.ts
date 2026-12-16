import { describe, expect, it } from 'vitest';
import { UTILITY_KINDS, utilityFacts, utilityKindOf, meaningful } from './utilityKind';

const f = (layer: string, extra: Record<string, unknown> = {}) => ({ layer, name: 'x', label: '', details: {}, ...extra }) as never;

describe('utility kinds', () => {
  it('gives each requested utility its color', () => {
    expect(UTILITY_KINDS[utilityKindOf(f('water'))!].color).toBe('#2563eb');
    expect(utilityKindOf(f('sewer'))).toBe('sewer');
    expect(utilityKindOf(f('storm'))).toBe('storm');
    expect(utilityKindOf(f('gas'))).toBe('gas');
    expect(utilityKindOf(f('electric'))).toBe('electric');
    expect(utilityKindOf(f('conduit'))).toBe('conduit');
    expect(utilityKindOf(f('aerial'))).toBe('fiber_aerial');
    expect(utilityKindOf(f('fiber_route'))).toBe('fiber_ug');
    expect(utilityKindOf(f('utility'))).toBe('unknown');
    expect(utilityKindOf(f('bore_path'))).toBeNull();
  });
  it('reads fiber placement from what the record states', () => {
    expect(utilityKindOf(f('telecom', { reference: { fiber: { place: 'aerial' } } }))).toBe('fiber_aerial');
    expect(utilityKindOf(f('telecom', { reference: { fiber: { place: 'underground' } } }))).toBe('fiber_ug');
    expect(utilityKindOf(f('telecom', { name: '4" telecom conduit' }))).toBe('conduit');
    expect(utilityKindOf(f('telecom'))).toBe('fiber_ug');
  });
  it('colors are distinct', () => {
    const cs = Object.values(UTILITY_KINDS).map((k) => k.color);
    expect(new Set(cs).size).toBe(cs.length);
  });
});

describe('utility facts', () => {
  it('pulls stated attributes and drops placeholders', () => {
    const r = utilityFacts({ OWNER: 'City of Houston', MATERIAL: 'DI', DIAMETER: '8', INSTALLDATE: '1965-01-01T00:00:00Z', STATUS: 'Unknown', NOTES: '<Null>', FACILITYID: 'W-123' });
    expect(r.facts.map((x) => [x.label, x.value])).toEqual([['Owner', 'City of Houston'], ['Material', 'DI'], ['Diameter', '8 in'], ['Install date', '1965']]);
    expect(r.other).toEqual([['FACILITYID', 'W-123']]);
  });
  it('invents nothing when fields are missing', () => {
    expect(utilityFacts({}).facts).toEqual([]);
    // A plan number in an "as built" field is not an install date.
    expect(utilityFacts({ ASBUILT: 'DR-P-4' }).facts).toEqual([]);
    expect(utilityFacts({ ASBUILT: 'DR-P-4', INSTALLDATE: '1987' }).facts).toMatchObject([{ key: 'installed', value: '1987' }]);
    expect(meaningful('Unknown')).toBe(false);
    expect(meaningful('PVC')).toBe(true);
  });
});

import { labelAnchor } from './labels';
describe('line labels', () => {
  it('sit at the middle of the length, along the line, never upside down', () => {
    const e = labelAnchor([[29.76, -95.38], [29.76, -95.36]])!;
    expect(e.at[1]).toBeCloseTo(-95.37, 6);
    expect(e.rot).toBe(0);
    expect(labelAnchor([[29.76, -95.36], [29.76, -95.38]])!.rot).toBe(0); // drawn westward: still upright
    expect(Math.abs(labelAnchor([[29.75, -95.37], [29.77, -95.37]])!.rot)).toBe(90);
    expect(labelAnchor([[29.75, -95.38], [29.76, -95.37]])!.rot).toBeLessThan(0); // rising to the right
    // Midpoint by length, not by vertex count.
    const m = labelAnchor([[29.76, -95.40], [29.76, -95.399], [29.76, -95.30]])!;
    expect(m.at[1]).toBeCloseTo(-95.35, 3);
  });
});
