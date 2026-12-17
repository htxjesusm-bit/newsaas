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
    expect(kindOf('gas', 'Gas main', true)).toBe(-1);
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
