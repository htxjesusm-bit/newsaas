import { describe, expect, it } from 'vitest';
import { floodFacts, soilFacts, tankFacts, type SoilTable } from './ground.js';

const HEAD = ['muname', 'compname', 'comppct_r', 'compkind', 'drainagecl', 'corcon', 'corsteel', 'wtdepannmin', 'hzdept_r', 'hzdepb_r', 'tex', 'reskind', 'resdept'];
const value = (facts: { label: string; value: string }[], label: string) => facts.find((f) => f.label === label)?.value;

describe('soil in plain words (rows as the USDA soil survey sends them)', () => {
  it('names the layers a crew digs through, joins layers of the same soil, and says where rock starts', () => {
    const l = ['Lancaster-Hedville complex, 3 to 20 percent slopes', 'Lancaster', '60', 'Series', 'Well drained', 'Moderate', 'Low', null], r = ['Paralithic bedrock', '89'];
    const h = ['Lancaster-Hedville complex, 3 to 20 percent slopes', 'Hedville', '30', 'Series', 'Somewhat excessively drained', 'Low', 'Low', null], r2 = ['Lithic bedrock', '38'];
    const t: SoilTable = [HEAD, [...l, '0', '24', 'Loam', ...r], [...l, '24', '40', 'Loam', ...r], [...l, '40', '64', 'Clay loam', ...r], [...l, '64', '89', 'Loam', ...r], [...l, '89', '114', 'Bedrock', ...r], [...h, '0', '38', 'Loam', ...r2]];
    const f = soilFacts(t);
    expect(value(f, 'Soil')).toBe('Loam to 16 in, clay loam to 2 ft, loam to 3 ft, then bedrock (Lancaster soil)');
    expect(value(f, 'Rock')).toBe('Hard bedrock as shallow as 15 in; soft bedrock at about 3 ft');
    expect(value(f, 'Water in the ground')).toBe('No water table on record in the top 3.5 ft');
    expect(value(f, 'Rust and corrosion')).toBe('Buried steel: low risk. Concrete: moderate risk.');
  });
  it('warns about a cemented hardpan', () => {
    const p = ['Purdam-Power-Urban land complex', 'Purdam', '40', 'Series', 'Well drained', 'Moderate', 'High', '76'], r = ['Duripan', '61'];
    const f = soilFacts([HEAD, [...p, '0', '61', 'Silt loam', ...r], [...p, '61', '97', 'Cemented material', ...r]]);
    expect(value(f, 'Rock')).toBe('Cemented hardpan at about 2 ft');
    expect(value(f, 'Water in the ground')).toBe('As shallow as 2.5 ft in the wet season');
  });
  it('says no rock is on record only as deep as the survey went', () => {
    const g = ['Glenbar clay loam', 'Glenbar', '85', 'Series', 'Well drained', 'Low', 'Moderate', null];
    expect(value(soilFacts([HEAD, [...g, '0', '46', 'Clay loam', null, null], [...g, '46', '152', 'Silty clay loam', null, null]]), 'Rock')).toBe('None on record in the top 5 ft');
  });
  it('does not call paved city land a soil: it gives the natural soil nearby, named as such', () => {
    const urban: SoilTable = [HEAD, ['Urban land', 'Urban land', '100', 'Miscellaneous area', null, null, null, null, '0', '102', 'Variable', 'Manufactured layer', '0']];
    const v = ['Vamont-Urban land complex', 'Vamont', '65', 'Series', 'Somewhat poorly drained', 'High', 'High', '46'];
    const f = soilFacts(urban, [HEAD, [...v, '0', '153', 'Clay', null, null], [...v, '153', '203', 'Clay', null, null]]);
    expect(value(f, 'Soil')).toBe('Paved or filled city land. The natural soil nearby is clay to 6.5 ft (Vamont soil).');
    expect(soilFacts(urban)).toEqual([{ label: 'Soil', value: 'Paved or filled city land, which the national soil survey does not describe. Dig a test hole to see what is there.' }]);
  });
  it('gives nothing when the survey has no answer', () => { expect(soilFacts([])).toEqual([]); expect(soilFacts([HEAD])).toEqual([]); });
});

describe('flood risk in plain words (FEMA)', () => {
  const zone = (FLD_ZONE: string, ZONE_SUBTY: string | null = null, STATIC_BFE = -9999) => floodFacts([{ attributes: { FLD_ZONE, ZONE_SUBTY, STATIC_BFE } }])[0]?.value;
  it('reads the zones', () => {
    expect(zone('X', 'AREA OF MINIMAL FLOOD HAZARD')).toBe('Low risk (FEMA zone X)');
    expect(zone('X', '0.2 PCT ANNUAL CHANCE FLOOD HAZARD')).toBe('Moderate risk (FEMA zone X, the 500-year flood area)');
    expect(zone('X', 'AREA WITH REDUCED FLOOD RISK DUE TO LEVEE')).toBe('Protected by a levee (FEMA zone X)');
    expect(zone('AE', null, 45)).toBe('High risk (FEMA zone AE): at least a 1 in 100 chance of flooding every year. Flood level: 45 ft.');
    expect(zone('VE')).toBe('High risk with waves (FEMA zone VE): at least a 1 in 100 chance of flooding every year');
    expect(zone('D')).toBe('Not studied by FEMA (zone D)');
  });
  it('says when FEMA has no map here', () => { expect(floodFacts([])).toEqual([{ label: 'Flood risk', value: 'FEMA has no digital flood map for this spot' }]); });
});

describe('buried fuel tanks (EPA)', () => {
  const at: [number, number] = [40.7282, -73.7949];
  const site = (Name: string, Latitude: number, Longitude: number, o = {}) => ({ attributes: { Name, Address: '74-15 175TH ST', Open_USTs: 1, Closed_USTs: 0, TOS_USTs: 0, Latitude, Longitude, ...o } });
  it('lists the closest sites first, within 1,000 ft only', () => {
    const f = tankFacts([site('FAR AWAY', 40.75, -73.79), site('HOLY FAMILY RECTORY', 40.728953, -73.794557, { Open_USTs: 0, Closed_USTs: 2, Address: '9 MAIN ST' }), site('HOLY FAMILY SCHOOL', 40.728743, -73.794867)], at);
    expect(f).toHaveLength(1);
    expect(f[0].value).toBe('2 sites within 1,000 ft. Closest: 74-15 175th St, 197 ft away (1 tank in use). Then 9 Main St, 289 ft away (2 tanks closed).');
  });
  it('never shows the name on the record: small sites are often listed under a person', () => {
    expect(tankFacts([site('ABBY VANERFORD', 40.728743, -73.794867, { Address: '' })], at)[0].value).toBe('1 site within 1,000 ft. Closest: 197 ft away (1 tank in use).');
  });
  it('names a second place only when it is another address', () => {
    expect(tankFacts([site('A', 40.728743, -73.794867), site('B', 40.728743, -73.794867)], at)[0].value).toBe('2 sites within 1,000 ft. Closest: 74-15 175th St, 197 ft away (1 tank in use).');
  });
  it('says so when there are none', () => { expect(tankFacts([], at)[0].value).toBe('No tank sites on record within 1,000 ft'); });
});
