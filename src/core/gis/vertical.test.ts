import { describe, expect, it } from 'vitest';
import sample from './__fixtures__/houston-sewer-sample.json';
import utilities from './__fixtures__/houston-utilities-sample.json';
import { depthReference, drawsAsPipe, heldUnderGround, lengthM, pipeDiameter, pipeVertical, recordedDepthFt, stations } from './vertical';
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
  it('a depth without a unit is read as feet and says so, unless it could be inches', () => {
    expect(pipeVertical(line({ 'Depth (ft)': '5' }))!).toMatchObject({ basis: 'record_depth' });
    expect(pipeVertical(line({ 'Depth (ft)': '5' }))!.assumedUnit).toBeUndefined();
    const bare = pipeVertical(line({ DEPTH: '5' }))!;
    expect(bare).toMatchObject({ basis: 'record_depth', assumedUnit: true });
    expect(bare.note).toMatch(/no unit on record; read as feet/);
    expect(pipeVertical(line({ DEPTH: '48' }))!.basis).toBe('estimated'); // 48 in or 48 ft: not used
    expect(pipeVertical(line({ DEPTH_INCH: '48' }))!.coverM![0]).toBeCloseTo(48 * 0.0254);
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


describe('depth fields: what they measure to', () => {
  const line = (details: Record<string, string>): GisFeature => ({ ...base('d', 'water'), name: 'd', details: { Diameter: '12 in', ...details }, geometry: { kind: 'line', path: [[29.75, -95.37], [29.751, -95.37]] } });
  const centerAt0 = (details: Record<string, string>) => pipeVertical(line(details))!.centerZ([0, 0])[0];
  it('reads the reference point from the field name', () => {
    expect(depthReference('Depth to invert (ft)')).toBe('invert');
    expect(depthReference('CL_DEPTH_FT')).toBe('center');
    expect(depthReference('Depth of cover (ft)')).toBe('top');
    expect(depthReference('Depth (ft)')).toBe('unstated');
  });
  it('places the centerline correctly for each (12 in pipe, 5 ft)', () => {
    const five = 5 / FT_PER_M, r = 0.1524;
    expect(centerAt0({ 'Depth to invert (ft)': '5' })).toBeCloseTo(-(five - r)); // invert is the bottom: center is r above it
    expect(centerAt0({ 'Centerline depth (ft)': '5' })).toBeCloseTo(-five);
    expect(centerAt0({ 'Depth of cover (ft)': '5' })).toBeCloseTo(-(five + r)); // cover is to the top: center is r below
  });
  it('5 ft of burial is 5 ft below the ground, never above, also when stored as a negative number', () => {
    expect(centerAt0({ 'Depth of cover (ft)': '-5' })).toBeCloseTo(-(5 / FT_PER_M + 0.1524));
    expect(pipeVertical(line({ 'Depth of cover (ft)': '-5' }))!.note).toMatch(/recorded as -5/);
  });
  it('a bare "depth" is said to be approximate', () => {
    expect(pipeVertical(line({ 'Depth (ft)': '5' }))!.note).toMatch(/approximate/);
  });
  it('a depth field is never read as an invert or crown elevation', () => {
    const v = pipeVertical(line({ 'Depth to invert (ft)': '6', 'Depth to crown (ft)': '5' }))!;
    expect(v.basis).toBe('record_depth');
  });
});

describe('every utility category from real records', () => {
  const ref2 = (provider: string) => ({ ...ref, provider }) as GisFeature['reference'];
  const water: GisFeature[] = utilities.water.map((w) => ({ ...base(`w${w.oid}`, 'water'), reference: ref2('City of Houston'), name: `Water main ${w.oid}`, details: w.details as Record<string, string>, geometry: { kind: 'line', path: w.path as LatLng[] } }));
  const storm: GisFeature[] = utilities.storm.map((w) => ({ ...base(`s${w.oid}`, 'storm'), reference: ref2('City of Houston'), name: `Storm sewer ${w.oid}`, details: w.details as Record<string, string>, geometry: { kind: 'line', path: w.path as LatLng[] } }));
  const smh: GisFeature[] = utilities.stormManholes.map((h) => ({ ...base(`sm${h.oid}`, 'storm'), reference: ref2('City of Houston'), name: h.name, details: h.details, geometry: { kind: 'point', at: h.at as LatLng } }));
  const gas: GisFeature[] = utilities.gas.map((g) => ({ ...base(`g${g.oid}`, 'gas'), reference: ref2('U.S. Energy Information Administration'), name: `Gas pipeline ${g.oid}`, details: g.details, geometry: { kind: 'line', path: g.path as LatLng[] } }));

  it('water mains, storm sewers, sewer mains and gas pipelines are all drawn as pipes below ground', () => {
    for (const f of [...water, ...storm, ...mains, ...gas]) {
      expect(drawsAsPipe(f)).toBe(true);
      const v = pipeVertical(f, [...smh, ...manholes])!;
      const path = (f.geometry as { path: LatLng[] }).path;
      v.centerZ(path.map(() => 12)).forEach((z) => expect(z + v.diameterM / 2).toBeLessThan(12));
    }
  });
  it('Houston water mains have no depth on record: estimated, with their stated diameter', () => {
    for (const f of water) {
      const v = pipeVertical(f)!;
      expect(v.basis).toBe('estimated');
      if (f.details.Diameter) expect(v.diameterStated).toBe(true);
    }
  });
  it('storm sewers: depth is the rim minus the stated invert at each end (same publisher)', () => {
    for (const f of storm) {
      const v = pipeVertical(f, smh)!;
      expect(v.basis).toBe('rim_invert');
      const path = (f.geometry as { path: LatLng[] }).path;
      const z = v.centerZ(path.map(() => 0));
      const at = (end: LatLng) => smh.find((h) => { const a = (h.geometry as { at: LatLng }).at; return Math.hypot((a[0] - end[0]) * 110540, (a[1] - end[1]) * 96500) < 2; })!;
      const rim0 = Number(at(path[0]).details['Rim elevation (ft)']);
      const inverts = [Number(f.details['Upstream elevation (ft)']), Number(f.details['Downstream elevation (ft)'])];
      const depth0 = -(z[0] - v.diameterM / 2) * FT_PER_M;
      expect(inverts.some((inv) => Math.abs(rim0 - inv - depth0) < 0.01)).toBe(true);
    }
  });
  it('overhead or unplaced electric and telecom lines are not drawn as underground pipes', () => {
    const l = (layer: GisFeature['layer'], details: Record<string, string>): GisFeature => ({ ...base('x', layer), name: 'x', details, geometry: { kind: 'line', path: [[29.75, -95.37], [29.751, -95.37]] } });
    expect(drawsAsPipe(l('electric', {}))).toBe(false);
    expect(drawsAsPipe(l('electric', { Placement: 'Overhead' }))).toBe(false);
    expect(drawsAsPipe(l('electric', { Placement: 'Underground conduit' }))).toBe(true);
    expect(drawsAsPipe(l('telecom', { 'Install type': 'Underground' }))).toBe(true);
    expect(drawsAsPipe(l('fiber_route', {}))).toBe(true);
    expect(drawsAsPipe(l('conduit', {}))).toBe(true);
    expect(drawsAsPipe(l('aerial', {}))).toBe(false);
  });
});

describe('never above the ground', () => {
  it('holds a pipe under a dip the recorded slope would cross, says by how much, and leaves the rest as recorded', () => {
    const r = heldUnderGround([8, 8.2, 8.4], [10, 8.1, 10], 0.25);
    expect(r.z[0]).toBe(8); expect(r.z[2]).toBe(8.4);
    expect(r.z[1] + 0.125).toBeLessThan(8.1);
    expect(r.heldM).toBeCloseTo(8.2 - (8.1 - 0.15 - 0.125), 6);
  });
});

describe('depth on record, for a sentence', () => {
  const f = (layer: string, details: Record<string, string>, point = false) => ({ ...base('x', layer as GisFeature['layer']), name: 'x', details, geometry: point ? { kind: 'point', at: [30, -95] } : { kind: 'line', path: [[30, -95], [30.001, -95]] } }) as GisFeature;
  it('is the cover a record states, at both ends where it has them, and nothing where it states none', () => {
    expect(recordedDepthFt(f('water', { 'Depth of cover (ft)': '6' }))!.map((x) => Math.round(x * 10) / 10)).toEqual([6, 6]);
    expect(recordedDepthFt(f('sewer', { UPDEPTH: '7.5', DNDEPTH: '5' }))!.map((x) => Math.round(x * 10) / 10)).toEqual([5, 7.5]);
    expect(recordedDepthFt(f('water', { DIAMETER: '8' }))).toBeNull(); // the 3D view would draw it at a typical depth
    expect(Math.round(recordedDepthFt(f('sewer', { MHDEPTH: '12.5' }, true))![0] * 10) / 10).toBe(12.5);
  });
});
