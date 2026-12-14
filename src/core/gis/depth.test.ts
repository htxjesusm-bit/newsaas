import { describe, expect, it } from 'vitest';
import { depthOf } from './depth';
import type { GisFeature } from './types';

const f = (p: Partial<GisFeature>): GisFeature => ({ id: 'x', companyId: 'c', layer: 'water', name: 'n', geometry: { kind: 'line', path: [[0, 0], [0, 1]] }, confidence: 'recorded', details: {}, ...p } as GisFeature);

describe('asset depth', () => {
  it('typical depths by type, marked estimated', () => {
    expect(depthOf(f({ layer: 'water' }))).toMatchObject({ ft: 4, kind: 'estimated' });
    expect(depthOf(f({ layer: 'gas' }))).toMatchObject({ ft: 3, kind: 'estimated' });
    expect(depthOf(f({ layer: 'fiber_route' }))).toMatchObject({ ft: 2, kind: 'estimated' });
  });
  it('a recorded depth wins and is converted to feet', () => {
    const d = depthOf(f({ layer: 'water', depthM: 1.524, depthSource: 'measured' }))!;
    expect(d.kind).toBe('recorded'); expect(d.ft).toBeCloseTo(5, 2); expect(d.note).toMatch(/measured/);
  });
  it('a depth profile is used before any estimate', () => {
    expect(depthOf(f({ depthProfile: [{ stationM: 0, depthM: 1, source: 'measured' }, { stationM: 10, depthM: 2, source: 'measured' }] }))).toMatchObject({ kind: 'profile' });
  });
  it('aerial or overhead assets get no depth; overhead-capable types need a stated underground placement', () => {
    expect(depthOf(f({ layer: 'fiber_route', details: { Placement: 'Aerial' } }))).toBeNull();
    expect(depthOf(f({ layer: 'electric' }))).toBeNull();
    expect(depthOf(f({ layer: 'electric', details: { 'Line type': 'Underground' } }))).toMatchObject({ ft: 3, kind: 'estimated' });
    expect(depthOf(f({ layer: 'telecom', reference: { fiber: { place: 'underground', from: {} } } as GisFeature['reference'] }))).toMatchObject({ ft: 2 });
    expect(depthOf(f({ layer: 'pole', geometry: { kind: 'point', at: [0, 0] } }))).toBeNull();
  });
});
