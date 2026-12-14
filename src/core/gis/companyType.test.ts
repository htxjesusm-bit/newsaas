import { describe, expect, it } from 'vitest';
import { defaultLayers } from './companyType';

describe('company type defaults', () => {
  it('water contractors see water, sewer and storm, not fiber or gas', () => {
    const s = defaultLayers('water');
    for (const l of ['water', 'sewer', 'storm'] as const) expect(s.has(l)).toBe(true);
    for (const l of ['gas', 'telecom', 'electric', 'fiber_route'] as const) expect(s.has(l)).toBe(false);
  });
  it('fiber contractors see fiber, conduit and supporting utilities', () => {
    const s = defaultLayers('fiber');
    for (const l of ['fiber_route', 'aerial', 'conduit', 'telecom', 'electric'] as const) expect(s.has(l)).toBe(true);
    for (const l of ['water', 'sewer', 'storm', 'gas'] as const) expect(s.has(l)).toBe(false);
  });
  it('electrical contractors see electric only among utilities', () => {
    const s = defaultLayers('electrical');
    expect(s.has('electric')).toBe(true);
    for (const l of ['water', 'gas', 'telecom', 'fiber_route'] as const) expect(s.has(l)).toBe(false);
  });
  it('general contractors see every utility', () => {
    const s = defaultLayers('general');
    for (const l of ['electric', 'gas', 'pipeline', 'telecom', 'water', 'sewer', 'storm', 'utility', 'fiber_route'] as const) expect(s.has(l)).toBe(true);
  });
});
