import { describe, expect, it } from 'vitest';
import { readVertical, structureDepth } from './recordDepth';
import { pipeVertical } from './vertical';
import { FT_PER_M } from './depth';
import type { GisFeature } from './types';

/** Field names and values below were read from live agency layers on 2026-12-17. */
const line = { point: false, maxBareDepthFt: 30 }, point = { point: true, maxBareDepthFt: 30 };
const rec = (details: Record<string, string>, kind: 'line' | 'point' = 'line', layer: GisFeature['layer'] = 'sewer') => ({
  id: 'r', companyId: 'public', layer, name: 'r', label: '', confidence: 'recorded', source: '', status: '', connectedTo: [], documents: [], history: [], details,
  geometry: kind === 'line' ? { kind, path: [[40, -90], [40.001, -90]] } : { kind, at: [40, -90] },
}) as unknown as GisFeature;

describe('field names agencies use', () => {
  it('finds inverts and which end they are for', () => {
    for (const k of ['UPSTREAMINVERT', 'US_INV', 'UpstreamInvert', 'INVERT_UP', 'FROM_INV', 'UPELEV', 'StartInvertElevation', 'SAW_US_INV', 'INVERT_IN', 'INV_ELV_IN', 'NTG_USINVO', 'INVERT_ELEVATION_IN']) expect([k, readVertical(k, '101.5', line)]).toMatchObject([k, { kind: 'invert', end: 'up' }]);
    for (const k of ['DOWNSTREAMINVERT', 'DS_INV', 'INVERT_DOW', 'TO_INV', 'DOWNELEV', 'EndInvertElevation', 'DNSTRM_INVERT', 'INVERT_OUT', 'INV_ELV_OUT', 'SADNINV']) expect([k, readVertical(k, '101.5', line)]).toMatchObject([k, { kind: 'invert', end: 'down' }]);
  });
  it('finds rims and depths, and reads "rim to invert" as a depth', () => {
    expect(readVertical('USMH_RIM_EL', '218.78', line)).toMatchObject({ kind: 'rim', end: 'up' });
    expect(readVertical('RIMELEVATION', '120', point)).toMatchObject({ kind: 'rim' });
    expect(readVertical('UPSTREAMRIMTOINVERT', '9.4', line)).toMatchObject({ kind: 'invert_depth', end: 'up' });
    expect(readVertical('DWNDEPTH', '10.32', line)).toMatchObject({ kind: 'depth', end: 'down' });
  });
  it('"INVERT_IN" is the invert coming in, not inches', () => expect(readVertical('INVERT_IN', '1003.47', line)!.m).toBeCloseTo(1003.47 / FT_PER_M));
  it('ignores placeholders, sizes, dates and everything that is not a height', () => {
    for (const [k, v] of [['UPSTREAMINVERT', '999'], ['INVERTDOWN', '-999'], ['INV_ELEV', '9999'], ['DEPTH', 'Less Than 24"'], ['INVERT1_SIZE', '12'], ['INVERT1_DI', '8'], ['INVERT_IN_SOURCE_YEAR', '1972'], ['COVERDIAMETER', '24'], ['SUMPDEPTH', '2'], ['GROUNDWATER', '4'], ['MATERIAL', '3'], ['ELEVATION', '812']]) expect([k, readVertical(k, v, point)]).toEqual([k, null]);
  });
});

describe('depth below ground', () => {
  it('a pipe that carries its own rims needs no manhole record (Marquette MI)', () => {
    const v = pipeVertical(rec({ SAW_US_INV: '617.3', SAW_DS_INV: '615.34', SAW_US_RIM: '629.16', SAW_DS_RIM: '624.43' }))!;
    expect(v).toMatchObject({ basis: 'rim_invert', assumedUnit: true });
    const z = v.centerZ([0, 0]);
    expect((z[0] - v.diameterM / 2) * FT_PER_M).toBeCloseTo(-11.86);
    expect((z[1] - v.diameterM / 2) * FT_PER_M).toBeCloseTo(-9.09);
  });
  it('uses the depth at each end where the record has both (Charleston County SC)', () => {
    const v = pipeVertical(rec({ updepth: '4.4', downdepth: '4.77' }))!;
    expect(v.basis).toBe('record_depth');
    expect(v.coverM!.map((m) => m * FT_PER_M)).toEqual([expect.closeTo(4.4), expect.closeTo(4.77)]);
  });
  it('never places a pipe above the ground, whatever the record says', () => {
    for (const d of [{ UPSTREAMINVERT: '130', DOWNSTREAMINVERT: '129', UP_RIM: '120', DN_RIM: '119' }, { DEPTH: '-4' }, { DEPTH: '0' }] as Record<string, string>[]) pipeVertical(rec(d))!.centerZ([0, 0]).forEach((z) => expect(z).toBeLessThan(0));
  });
  it('manholes: rim minus the lowest invert, else a stated depth, else nothing', () => {
    const a = structureDepth(rec({ RIMELEV: '119.5', INVERTELEV: '112.48', INV_IN: '113' }, 'point'))!;
    expect(a.m * FT_PER_M).toBeCloseTo(7.02); expect(a).toMatchObject({ basis: 'rim_invert', assumedUnit: true });
    expect(structureDepth(rec({ MHDEPTH: '8.5' }, 'point'))!.m * FT_PER_M).toBeCloseTo(8.5);
    expect(structureDepth(rec({ DEPTH: '93' }, 'point', 'storm'))).toBeNull(); // inches or feet: not said
    expect(structureDepth(rec({ MATERIAL: 'BRICK' }, 'point'))).toBeNull();
  });
  it('an invert written as the distance down from the grate is a depth, not an elevation (Snohomish County WA)', () => {
    const a = structureDepth(rec({ GRATE_ELEV: '117.969', POT_INVRT: '7.467', POT_ELEV: '110.502' }, 'point', 'storm'))!;
    expect(a.basis).toBe('record_depth'); expect(a.m * FT_PER_M).toBeCloseTo(7.467);
    const b = structureDepth(rec({ GRATE_ELEV: '111.927', POT_INVRT: '2.86', POT_ELEV: '109.067', PIN1_INVRT: '2.1', PIN1_ELEV: '109.827' }, 'point', 'storm'))!;
    expect(b.m * FT_PER_M).toBeCloseTo(2.86); // the lowest point of the structure
    expect(structureDepth(rec({ GRATE_ELEV: '117.969', POT_INVRT: '7.467' }, 'point', 'storm'))).toBeNull(); // cannot be told apart
    expect(structureDepth(rec({ RIMELEV: '18.33', INVERTELEV: '1.78' }, 'point'))!.m * FT_PER_M).toBeCloseTo(16.55); // low ground, Tampa
    expect(structureDepth(rec({ RIM_ELEV: '120', INV_ELEV: '112', DEPTH: '8' }, 'point'))!.basis).toBe('rim_invert');
  });
});
