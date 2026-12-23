import { describe, expect, it } from 'vitest';
import { drawsIn3d, lineVertical, structure3d } from './stand3d';
import type { GisFeature, LayerId } from './types';

const line = (layer: LayerId, details: Record<string, string> = {}) => ({ id: 'x', layer, name: 'n', details, geometry: { kind: 'line', path: [[30, -95], [30, -95.001]] } }) as unknown as GisFeature;
const point = (layer: LayerId, noun: string, details: Record<string, string> = {}) => ({ id: 'p', layer, name: noun, details, reference: { noun }, geometry: { kind: 'point', at: [30, -95] } }) as unknown as GisFeature;

describe('every utility in 3D', () => {
  it('draws every utility line type, and leaves work areas flat', () => {
    for (const l of ['water', 'sewer', 'storm', 'gas', 'pipeline', 'electric', 'telecom', 'utility', 'fiber_route', 'aerial', 'conduit', 'duct_bank', 'bore_path'] as LayerId[]) { expect(drawsIn3d(line(l)), l).toBe(true); expect(lineVertical(line(l)), l).not.toBeNull(); }
    for (const l of ['trench', 'excavation', 'boundary'] as LayerId[]) expect(drawsIn3d(line(l)), l).toBe(false);
  });
  it('underground lines keep their placement; overhead ones stand above the ground and say the height is typical', () => {
    expect(lineVertical(line('water'))!.basis).toBe('estimated');
    expect(lineVertical(line('water', { 'Depth of cover (ft)': '5' }))!.basis).toBe('record_depth');
    const v = lineVertical(line('electric', { Placement: 'Overhead' }))!;
    expect(v.basis).toBe('overhead'); expect(v.centerZ([10])[0]).toBeCloseTo(10 + 30 * 0.3048); expect(v.note).toMatch(/height is not on record/); expect(v.coverM).toBeUndefined();
  });
  it('an open drainage channel lies on the ground, never buried, whatever depth its banks have', () => {
    const ditch = { ...line('storm', { 'Depth of cover (ft)': '6', WIDTH: '20' }), reference: { noun: 'Open drainage channel' } } as unknown as GisFeature;
    const v = lineVertical(ditch)!;
    expect(v.basis).toBe('surface'); expect(v.centerZ([10])[0]).toBeGreaterThan(10); expect(v.coverM).toBeUndefined(); expect(v.diameterM).toBeLessThan(1);
    expect(lineVertical({ ...ditch, reference: { noun: 'Culvert' } } as unknown as GisFeature)!.basis).toBe('record_depth');
  });
  it('a line whose placement no record states is just under the surface and says its depth is unknown', () => {
    const v = lineVertical(line('electric'))!;
    expect(v.basis).toBe('unplaced'); expect(v.centerZ([10])[0]).toBeLessThan(10); expect(v.centerZ([10])[0]).toBeGreaterThan(9.7); expect(v.note).toMatch(/Depth unknown/); expect(v.coverM).toBeUndefined();
    expect(lineVertical(line('water', { Type: 'EXPOSED PVC' }))!.basis).toBe('surface');
  });
  it('structures: the recorded depth where there is one, else a typical size said to be estimated', () => {
    expect(structure3d(point('sewer', 'Sewer manhole', { 'Depth (ft)': '9' }))).toMatchObject({ estimated: false, up: false });
    expect(structure3d(point('sewer', 'Sewer manhole'))).toMatchObject({ estimated: true, up: false });
    expect(structure3d(point('water', 'Fire hydrant'))).toMatchObject({ estimated: true, up: true });
    expect(structure3d(point('pole', 'Utility pole'))).toMatchObject({ up: true });
    expect(structure3d(point('captures' as LayerId, 'Field capture'))).toBeNull();
  });
  it('a septic permit marks the property; only a mapped tank is drawn in the ground, and septic lines draw as pipes', () => {
    expect(structure3d(point('sewer', 'Septic system (property record)'))).toMatchObject({ basis: 'marker', m: 0 });
    expect(structure3d(point('sewer', 'Septic tank'))).toMatchObject({ basis: 'estimated', up: false, estimated: true });
    const pipe = { ...line('sewer'), reference: { noun: 'Septic system line' } } as unknown as GisFeature;
    expect(drawsIn3d(pipe)).toBe(true); expect(lineVertical(pipe)!.centerZ([10])[0]).toBeLessThan(10);
  });
});
