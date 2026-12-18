import { describe, expect, it } from 'vitest';
import { checkPipes } from './pipeGeometry.js';
import { classifyLayer } from './gisFetch.js';
import { refineClass } from './usApproval.js';

const line = (x: number, y: number, dx = 0.001) => ({ geometry: { paths: [[[x, y], [x + dx, y]]] }, attributes: { DIAMETER: 8 } });
const loop = { geometry: { paths: [[[-95, 30], [-95, 30.02], [-95.02, 30.02], [-95.02, 30], [-95, 30]]] }, attributes: { NAME: 'MUD 12' } };
const L = 'esriGeometryPolyline';

describe('checkPipes', () => {
  it('accepts mapped pipe lines and reports what it saw', () => {
    const r = checkPipes(L, [line(-95, 30), line(-95.01, 30), line(-95.02, 30)]);
    expect(r).toMatchObject({ ok: true, lines: 3, vertices: 2, facts: 1 });
    expect(r.medianM).toBeGreaterThan(90); expect(r.medianM).toBeLessThan(100);
  });
  it('never accepts service areas: polygons, or outlines published as lines', () => {
    expect(checkPipes('esriGeometryPolygon', [loop]).ok).toBe(false);
    expect(checkPipes(L, [loop, loop, loop]).reason).toMatch(/boundaries/);
  });
  it('rejects records without coordinates, with no length, or kilometres long without pipe facts', () => {
    expect(checkPipes(L, []).ok).toBe(false);
    expect(checkPipes(L, [{ geometry: null }, { geometry: { paths: [[[-95, 30], [-95, 30]]] } }]).ok).toBe(false);
    expect(checkPipes(L, [{ ...line(-95, 30, 0.2), attributes: {} }]).ok).toBe(false);
    const dissolved = { geometry: { paths: Array.from({ length: 300 }, (_, i) => [[-95 + i / 1000, 30], [-95 + i / 1000, 30.001]]) } };
    expect(checkPipes(L, [dissolved]).ok).toBe(true); // a town's network saved as one record
    expect(checkPipes(L, [line(-95, 30, 0.2)]).ok).toBe(true); // a long transmission main that states its size
  });
});

describe('names written unevenly', () => {
  it('a storm pipe is never a water main because of its capitals', () => {
    expect(refineClass({ title: 'WES_STormwater_Pipes', service: 'Clackamas River Water Providers', layer: 'storm', noun: 'Storm sewer', geometry: 'line' })?.layer).toBe('storm');
    expect(refineClass({ title: 'wPressurizedMain', service: 'Water', layer: 'water', noun: 'Water main', geometry: 'line' })?.noun).toBe('Water main');
  });
  it('telephone and cable television lines are read as what they are', () => {
    expect(classifyLayer('Telephone Lines', 'Utilities', 'line')?.noun).toBe('Telephone line');
    expect(classifyLayer('CATV', 'Utilities', 'line')?.noun).toBe('Cable television line');
  });
});

describe('a utility district is a publisher, not a boundary', () => {
  it('reads pipe layers whose service is named after a district, area or zone', () => {
    expect(classifyLayer('wMain', 'Little Thompson Water District', 'line')?.noun).toBe('Water main');
    expect(classifyLayer('wPressurizedMain', 'Utilities', 'line')?.noun).toBe('Water main');
    expect(classifyLayer('swGravityMain', 'Utilities', 'line')?.layer).toBe('storm');
    expect(classifyLayer('wLateralLine', 'Utilities', 'line')?.noun).toBe('Water service line (lateral)');
    expect(classifyLayer('Water Lines', 'Lyons Mehama Water District Infrastructure', 'line')?.noun).toBe('Water main');
    expect(classifyLayer('Gravity Sewer Pipe', 'Sewer District', 'line')?.layer).toBe('sewer');
    expect(classifyLayer('Water Main', 'Water Main by Pressure Zone', 'line')?.noun).toBe('Water main');
    expect(classifyLayer('GIS.DBO.District_Sewerlines', 'DistrictSewerLines', 'line')?.layer).toBe('sewer');
    expect(classifyLayer('Harris County MUD District Water Mains', 'Utilities', 'line')?.noun).toBe('Water main');
  });
  it('still refuses the boundaries themselves and pipes that are not in the ground', () => {
    for (const [n, s] of [['Water District', 'Water Districts'], ['Sewer District Boundary', 'Sewer'], ['Water Service Area', 'Utilities'], ['District Lines', 'Water District'], ['Boundary', 'Water District'], ['Water Main', 'Proposed Water Mains'], ['Water Lines', 'National Flood Hazard Layer'], ['Water Main', 'Water Main Breaks'], ['Abandoned Water Main', 'Water District'], ['Water CCN', 'Water CCN Service Areas']])
      expect(classifyLayer(n, s, 'line'), `${n} | ${s}`).toBeNull();
  });
});
