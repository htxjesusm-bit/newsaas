import { describe, expect, it } from 'vitest';
import { refineClass, stormPipes } from './usApproval';
import { coverageReport, kindOf, levelOf } from './usCoverage';

describe('coverage report', () => {
  it('does not take strays, connections or culverts for a city network', () => {
    expect(levelOf(undefined, 5000)).toBe('none');
    expect(levelOf([7, 4, 1, 0, 4, 4], 2_746_388)).toBe('none'); // a neighbor's pipes crossing the limit of a large city
    expect(levelOf([400, 0, 300, 0, 2, 0], 5000)).toBe('some');
    expect(levelOf([400, 0, 300, 0, 200, 0], 5000)).toBe('all');
    expect(kindOf('sewer', 'Sewer service lateral', true)).toBe(3);
    expect(kindOf('storm', 'Culvert', true)).toBe(5);
    expect(kindOf('gas', 'Gas main', true)).toBe(7);
    expect(kindOf('electric', 'Electric transmission line', true)).toBe(-1); // passes through, does not serve
    expect(levelOf([0, 0, 0, 0, 0, 0, 900, 900], 5000)).toBe('none'); // power and gas never stand in for water or sewer
  });
  it('reports every state, and one state by county and city', async () => {
    const us = await coverageReport();
    expect(us.states!.length).toBe(52);
    expect(us.nation!.counties.total).toBeGreaterThan(3100);
    const tx = await coverageReport('TX');
    expect(tx.counties!.length).toBe(254);
    const houston = tx.places!.find((p) => p.name === 'Houston city')!;
    expect(houston.records[0]).toBeGreaterThan(100_000);
  });
});

describe('what a line layer is', () => {
  const is = (title: string, service: string, layer: string) => refineClass({ title, service, layer, noun: 'x', geometry: 'line' })?.noun;
  it('reads names written as one word, and names a network only its service explains', () => {
    expect(is('Mont_Sewerlines', 'Mont_Sewerlines', 'sewer')).toBe('x'); // the automatic class stands
    expect(is('WATERMAINS', 'watermains022420', 'water')).toBe('x');
    expect(is('Gravity Mains', 'StormwaterNetwork', 'sewer')).toBe('Storm sewer');
    expect(is('Gravity Mains', 'Basemap', 'sewer')).toBeUndefined(); // nothing says which network
    expect(is('Closed Conveyances', 'Storm', 'storm')).toBe('x');
    expect(is('Oil and Gas Gathering Lines', 'Kentucky Oil and Gas Gathering Lines', 'gas')).toBe('Oil and gas gathering line');
    expect(is('Sewer Gravity Mains', 'SewerMaintenance', 'sewer')).toBe('x');
    expect(is('Sewer Pipes To Clean Maintenance', 'SewerMaintenance', 'sewer')).toBeUndefined();
    expect(is('Sewer Mains', 'Inactive Utility Infrastructure', 'sewer')).toBeUndefined();
  });
  it('keeps house connections apart from mains', () => {
    expect(is('SewerWyes', 'Master sewer', 'sewer')).toBe('Sewer service lateral');
    expect(is('Storm Lateral Lines', 'Storm', 'storm')).toBe('Storm lateral');
    expect(is('Water Services', 'SPU', 'water')).toBe('Water service line (lateral)');
    expect(is('Culverts', 'Storm', 'storm')).toBe('Culvert');
    expect(is('Storm Ditches', 'Storm', 'storm')).toBeUndefined();
  });
  it('does not take streams, ditches, flow paths or weather for storm pipes', () => {
    const out: [string, string, string[]?][] = [['Drainage', 'LiDAR Drainage Paths', ['arcid', 'grid_code']], ['Kauai_Hurricane_Storm_Track', 'Kauai Hurricane Storm Track'], ['Anadromous Fish Distribution (DFW)', 'Stormwater Utility Assets prod'], ['M3 HCFCD Drainage Network', 'M3 HCFCD Drainage Network'],
      ['Drains - Regulated Drains', 'HamCoDrains'], ['StormShelterLines', 'CityHall StormShelterLines'], ['Natural Drainage', 'WaterResources', ['MATERIAL']], ['StormwaterChannel', 'StormwaterChannel', ['MATERIAL']], ['Drainage', 'Drainage', ['RIVER', 'CREEK']]];
    for (const [t, s, f] of out) expect(stormPipes(t, s, f), t).toBe(false);
    const keep: [string, string, string[]?][] = [['Riverside Stormwater Main', 'Riverside Stormwater Main'], ['Pipes', 'Storm Data Separated For Online'], ['Stormwater_Piping', 'Stormwater Piping'], ['Storm_Drain', 'ccpw Stormdrains Public'], ['StormLines', 'StormLines'], ['Drainage', 'Utilities', ['DIAMETER', 'MATERIAL']], ['Sanitary and Stream Crossing Pipe', 'Storm']];
    for (const [t, s, f] of keep) expect(stormPipes(t, s, f), t).toBe(true);
  });
});

describe('Houston benchmark', () => {
  it('compares each kind Houston has, per resident, and never counts kinds Houston lacks', async () => {
    const { vsBenchmark, rendersIn } = await import('./usCoverage');
    const houston = ['4835000', 'Houston city', 1000, [100, 50, 80, 40, 120, 60, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]] as never;
    expect(vsBenchmark([100, 50, 80, 40, 120, 60, 9, 9], 1000, houston)).toBe(1);
    expect(vsBenchmark([10, 5, 8, 4, 12, 6, 500, 500], 1000, houston)).toBeCloseTo(0.1); // electric and gas do not make up for pipes
    expect(vsBenchmark([10, 0, 0, 0, 0, 0], 100, houston)).toBeCloseTo(1 / 6);
    expect(vsBenchmark([10], 0, houston)).toBeNull();
    expect(rendersIn([0, 0, 0, 0, 0, 0, 30])).toEqual({ in2d: true, in3d: false });
    expect(rendersIn([0, 0, 5])).toEqual({ in2d: true, in3d: true });
    expect(rendersIn(undefined)).toEqual({ in2d: false, in3d: false });
  });
});

describe('Houston compared with the country', () => {
  it('puts Houston beside the largest cities and lists every city of 25,000+ under half its standard', async () => {
    const r = await coverageReport() as unknown as { comparison: { houston: { name: string; vsHouston: number }; largest: { population: number }[]; below: [string, string, number, number, number, number][]; checked: number } };
    const c = r.comparison;
    expect(c.houston).toMatchObject({ name: 'Houston city', vsHouston: 1 });
    expect(c.largest).toHaveLength(50);
    expect(c.largest.every((a, i) => i === 0 || a.population <= c.largest[i - 1].population)).toBe(true);
    expect(c.below.length).toBeGreaterThan(0);
    expect(c.below.length).toBeLessThanOrEqual(c.checked);
    expect(c.below.every(([name, , pop, vs]) => name !== 'Houston city' && pop >= 25_000 && vs < 0.5)).toBe(true);
  });
});
