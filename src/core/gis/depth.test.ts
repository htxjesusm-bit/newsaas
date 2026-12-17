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
  it('a pipe recorded as exposed, or under the sea, gets no land depth; a buried one does', () => {
    expect(depthOf({ layer: 'water', details: { Type: 'EXPOSED PVC' } } as never)).toBeNull();
    expect(depthOf({ layer: 'gas', reference: { noun: 'Offshore gas pipeline' } } as never)).toBeNull();
    expect(depthOf({ layer: 'water', details: { Type: 'BURIED PVC' } } as never)?.kind).toBe('estimated');
  });
  it('a pipeline above ground gets no depth', () => expect(depthOf({ layer: 'pipeline', reference: { noun: 'Aboveground pipeline' } } as never)).toBeNull());
  it('aerial or overhead assets get no depth; overhead-capable types need a stated underground placement', () => {
    expect(depthOf(f({ layer: 'fiber_route', details: { Placement: 'Aerial' } }))).toBeNull();
    expect(depthOf(f({ layer: 'electric' }))).toBeNull();
    expect(depthOf(f({ layer: 'electric', details: { 'Line type': 'Underground' } }))).toMatchObject({ ft: 3, kind: 'estimated' });
    expect(depthOf(f({ layer: 'telecom', reference: { fiber: { place: 'underground', from: {} } } as GisFeature['reference'] }))).toMatchObject({ ft: 2 });
    expect(depthOf(f({ layer: 'pole', geometry: { kind: 'point', at: [0, 0] } }))).toBeNull();
  });
});
