import { describe, expect, it } from 'vitest';
import sample from './__fixtures__/houston-sewer-sample.json';
import { lengthM, pipeDiameter, pipeVertical, stations } from './vertical';
import { FT_PER_M } from './depth';
import type { GisFeature, LatLng } from './types';

/** Real City of Houston records (see the fixture's source line), loaded the way Ractify stores public records. */
const ref = { sourceId: 'coh-wastewater', sourceName: 'Houston wastewater collection system', provider: 'City of Houston' };
const base = (id: string, layer: GisFeature['layer']): Omit<GisFeature, 'geometry' | 'name' | 'details'> => ({
  id, companyId: 'public', layer, label: '', confidence: 'recorded', source: 'City of Houston', status: '', connectedTo: [], documents: [], history: [], reference: ref as GisFeature['reference'],
});
const mains: GisFeature[] = sample.mains.map((m) => ({ ...base(`m${m.oid}`, 'sewer'), name: `Gravity sewer main ${m.oid}`, details: m.details, geometry: { kind: 'line', path: m.path as LatLng[] } }));
const manholes: GisFeature[] = sample.manholes.map((h) => ({ ...base(`h${h.oid}`, 'sewer'), name: h.name, details: h.details, geometry: { kind: 'point', at: h.at as LatLng } }));
const ft = (m: number) => m * FT_PER_M;

describe('units', () => {
  it('reads the unit from the value or the field name, and refuses a length without one', () => {
    expect(lengthM('24 in', 'Diameter')).toBeCloseTo(0.6096);
    expect(lengthM('44.43', 'Rim elevation (ft, city datum)')).toBeCloseTo(44.43 / FT_PER_M);
    expect(lengthM('3.5', 'Depth in feet')).toBeCloseTo(3.5 / FT_PER_M);
    expect(lengthM('1.2', 'DEPTH_M')).toBeCloseTo(1.2);
    expect(lengthM('200 mm', 'Size')).toBeCloseTo(0.2);
    expect(lengthM('4.5', 'Depth')).toBeNull();
  });
  it('uses the stated diameter, else a nominal one that says so', () => {
    expect(pipeDiameter(mains[0])).toMatchObject({ stated: true, m: expect.closeTo(0.6096, 4) });
    const none = pipeDiameter({ ...mains[0], details: {} });
    expect(none.stated).toBe(false);
    expect(none.note).toMatch(/not on record/);
  });
});

describe('real Houston gravity mains: rim minus invert', () => {
  const both = mains.slice(0, 3);
  it('places mains with a manhole at each end from the rim and invert elevations', () => {
    for (const m of both) {
      const v = pipeVertical(m, manholes)!;
      expect(v.basis).toBe('rim_invert');
      expect(v.note).toMatch(/below rim of Sewer manhole/);
    }
  });
  it('agrees with the depth the City records for each manhole (rim to flow line)', () => {
    // Depth to invert at a pipe end should match the manhole's recorded depth wherever the pipe's invert is that
    // manhole's flow line (pipes entering higher, drop connections, are shallower).
    let compared = 0;
    for (const m of both) {
      const v = pipeVertical(m, manholes)!;
      const path = (m.geometry as { path: LatLng[] }).path;
      const z = v.centerZ(path.map(() => 0)); // ground at 0: z is minus depth to the center line
      const r = v.diameterM / 2;
      for (const [end, i] of [[path[0], 0], [path[path.length - 1], path.length - 1]] as const) {
        const mh = manholes.find((h) => Math.abs((h.geometry as { at: LatLng }).at[0] - end[0]) < 1e-5 && Math.abs((h.geometry as { at: LatLng }).at[1] - end[1]) < 1e-5);
        if (!mh) continue;
        const rim = Number(mh.details['Rim elevation (ft, city datum)']), flow = Number(mh.details['Flow elevation (ft)']);
        const depthToInvertFt = ft(-(z[i] - r));
        const inverts = [Number(m.details['Upstream invert (ft, city datum)']), Number(m.details['Downstream invert (ft, city datum)'])];
        // The depth used is the rim minus one of this pipe's stated inverts, never anything else.
        expect(inverts.some((inv) => Math.abs(rim - inv - depthToInvertFt) < 0.01)).toBe(true);
        if (inverts.some((inv) => Math.abs(inv - flow) < 0.01) && Math.abs(depthToInvertFt - (rim - flow)) < 0.01) {
          expect(depthToInvertFt).toBeCloseTo(Number(mh.details['Manhole depth recorded by City (ft)']), 0);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(0);
  });
  it('puts every pipe below the ground, top of pipe at least its cover deep', () => {
    for (const m of mains) {
      const v = pipeVertical(m, manholes)!;
      const path = (m.geometry as { path: LatLng[] }).path;
      const ground = path.map((_, i) => 13 + i * 0.01);
      v.centerZ(ground).forEach((z, i) => expect(z + v.diameterM / 2).toBeLessThan(ground[i]));
    }
  });
  it('ties one end to its manhole and follows the stated invert slope when only one end has a rim', () => {
    const one = mains[3];
    const last = (one.geometry as { path: LatLng[] }).path.at(-1)!;
    // Only the manhole at the first vertex is loaded.
    const firstOnly = manholes.filter((h) => { const at = (h.geometry as { at: LatLng }).at; return Math.abs(at[0] - last[0]) > 2e-5 || Math.abs(at[1] - last[1]) > 2e-5; });
    const v = pipeVertical(one, firstOnly)!;
    expect(v.basis).toBe('rim_invert');
    expect(v.note).toMatch(/other end follows the stated invert slope/);
    const path = (one.geometry as { path: LatLng[] }).path;
    const z = v.centerZ(path.map(() => 0));
    const fall = Math.abs(Number(one.details['Upstream invert (ft, city datum)']) - Number(one.details['Downstream invert (ft, city datum)']));
    expect(Math.abs(ft(z[0] - z[z.length - 1]))).toBeCloseTo(fall, 1);
  });
  it('never relates inverts to the ground through another publisher, and then says the depth is estimated', () => {
    const otherPublisher = manholes.map((h) => ({ ...h, reference: { ...h.reference!, provider: 'Someone else' } }));
    const v = pipeVertical(mains[0], otherPublisher)!;
    expect(v.basis).toBe('estimated');
    expect(v.note).toMatch(/no rim elevation from the same publisher/);
  });
  it('does not compare city-datum inverts with the terrain model', () => {
    expect(pipeVertical(mains[0], [])!.basis).toBe('estimated');
  });
});

describe('other depth sources', () => {
  const line = (details: Record<string, string>, extra: Partial<GisFeature> = {}): GisFeature => ({ ...base('x', 'water'), name: 'x', details, geometry: { kind: 'line', path: [[29.75, -95.37], [29.751, -95.37]] }, ...extra });
  it('measured depth to top wins and is not confused with the center line', () => {
    const v = pipeVertical(line({ Diameter: '12 in' }, { depthM: 1.5, depthSource: 'measured' }))!;
    expect(v.basis).toBe('measured');
    expect(v.centerZ([10, 10])[0]).toBeCloseTo(10 - 1.5 - 0.1524);
  });
  it('a depth attribute needs a unit', () => {
    expect(pipeVertical(line({ 'Depth (ft)': '5' }))!.basis).toBe('record_depth');
    expect(pipeVertical(line({ Depth: '5' }))!.basis).toBe('estimated');
  });
  it('crown elevation is converted to invert with the diameter; NAVD 88 elevations are used directly', () => {
    const v = pipeVertical(line({ Diameter: '12 in', 'Upstream crown elevation (ft, NAVD 88)': '40', 'Downstream crown elevation (ft, NAVD 88)': '39' }))!;
    expect(v.basis).toBe('navd88');
    const z = v.centerZ([0, 0]);
    expect(z[0]).toBeCloseTo(40 / FT_PER_M - 0.3048 + 0.1524);
  });
  it('estimated depth is labelled as such', () => {
    const v = pipeVertical(line({ Diameter: '8 in' }))!;
    expect(v.basis).toBe('estimated');
    expect(v.note).toMatch(/^Estimated/);
  });
  it('aerial lines are not placed underground', () => {
    expect(pipeVertical({ ...line({ Placement: 'Aerial' }), layer: 'telecom' })).toBeNull();
  });
  it('stations are distances along the path', () => {
    expect(stations([[29.75, -95.37], [29.751, -95.37]])[1]).toBeCloseTo(110.5, 0);
  });
});
