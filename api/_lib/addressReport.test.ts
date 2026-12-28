import { describe, expect, it } from 'vitest';
import { composeReport, type Parts } from './addressReport.js';
import type { Near } from './closest.js';
import type { AddressReport, NearKind, ReportSection } from '../../src/core/gis/addressReport.js';

const at: [number, number] = [29.76006, -95.36938];
const near = (kind: NearKind, noun: string, distanceM: number, provider: string, a: Record<string, string> = {}, o: Partial<Near> & { label?: string; point?: boolean; name?: string } = {}): Near => ({
  kind, distanceM, provider, at: [29.7603, -95.3699],
  record: { id: `${kind}:1`, layer: 'water', noun, name: o.name ?? `${noun} 1`, label: o.label, a, g: o.point ? { t: 'p', c: [-95.3699, 29.7603] } : { t: 'l', c: [[-95.3699, 29.7603], [-95.3699, 29.77]] } } as Near['record'],
});
const full: Parts = {
  at, today: '2026-12-28',
  property: { at, building: { id: '1', ring: [], use: 'Government', areaSqFt: 41250, heightM: 46, imaged: '2023-02-11', contains: true }, address: '901 Bagby St, Houston, TX 77002', addressSource: 'USA Structures' },
  owners: [
    { kind: 'water', owners: [{ name: 'CITY OF HOUSTON', id: 'TX1010013', report: 'https://echo.epa.gov/x' }], source: 'EPA', asOf: '2026' },
    { kind: 'sewer', owners: [], source: 'EPA', asOf: '2022' },
    { kind: 'electric', owners: [{ name: 'CenterPoint Energy', phone: '713-207-2222', website: 'https://centerpointenergy.com/' }], source: 'HIFLD', asOf: '2022' },
    { kind: 'gas', owners: [{ name: 'CenterPoint Energy', phone: '713-659-2111' }], source: 'HIFLD', asOf: '2020' },
  ],
  place: { block: '482019807001080', city: 'Houston', county: 'Harris County', state: 'Texas', code: 'TX', crossing: 'Brazos St & McKinney St' },
  closest: { closest: {
    water: near('water', 'Water main', 34.7, 'City of Houston', { Diameter: '8 in', Material: 'DI', 'In service': '1998-06-01' }),
    sewer: near('sewer', 'Sewer service lateral', 16.8, 'City of Houston', { MATERIAL: 'Unknown - UNK', OWNER: 'Private' }),
    storm: near('storm', 'Storm sewer', 33.5, 'City of Houston', { 'Width / diameter': '24 in', Material: 'RCP' }),
    electric: near('electric', 'Electric transmission line', 130.8, 'Homeland Infrastructure Foundation-Level Data (HIFLD)', { Owner: 'CENTERPOINT ENERGY HOUSTON ELECTRIC, LLC' }, { label: '138 kV ac, overhead transmission line' }),
    gas: near('gas', 'Natural gas transmission pipeline', 4042, 'U.S. Energy Information Administration', { Operator: 'Houston Pipeline Co' }),
  }, silent: [] },
  companies: { asOf: '2026-06-30', companies: [{ name: 'AT&T', copper: 0, cable: 0, fiber: 12 }, { name: 'Xfinity', copper: 0, cable: 9, fiber: 0 }] },
  water: { phone: '832-395-3710', people: 2241804, connections: 465010, from: 'rivers or lakes' },
  homes: { years: '2020-2024', built: 1974, homes: 900, gas: 37, bottled: 1, electric: 62, oil: 0 },
  soil: [{ label: 'Soil', value: 'Clay to 6.5 ft (Vamont soil)' }, { label: 'Rock', value: 'None on record in the top 6.5 ft' }],
  flood: [{ label: 'Flood risk', value: 'Low risk (FEMA zone X)' }],
  tanks: [{ label: 'Buried fuel tanks', value: '4 sites within 1,000 ft. Closest: 330 Rusk St, 578 ft away (1 tank closed).' }],
};
const section = (r: AddressReport, id: ReportSection['id']) => r.sections.find((s) => s.id === id)!;
const row = (r: AddressReport, id: ReportSection['id'], label: string) => section(r, id)?.rows.find((x) => x.label === label);

describe('the report on an address', () => {
  const r = composeReport(full);
  it('opens with a short summary in plain words, closest first', () => {
    expect(r.address).toBe('901 Bagby St, Houston, TX 77002');
    expect(r.sections.map((s) => s.id)).toEqual(['summary', 'records', 'serves', 'property', 'ground', 'dig']);
    expect(row(r, 'summary', 'Location')!.value).toBe('Houston, Harris County, Texas. Closest intersection: Brazos St & McKinney St.');
    expect(row(r, 'summary', 'On public record')!.value).toBe('Within 500 ft: sewer service lateral (55 ft), storm sewer (110 ft), water main (114 ft) and electric transmission line (429 ft). Farther away: natural gas transmission pipeline (2.5 miles).');
    expect(row(r, 'summary', 'Served by')!.value).toBe('City of Houston (water and sewer), CenterPoint Energy (electric and gas), AT&T and Xfinity (phone, cable or fiber).');
    expect(row(r, 'summary', 'Ground')!.value).toBe('Clay to 6.5 ft (Vamont soil). Flood: low risk (FEMA zone X).');
    expect(row(r, 'summary', 'Before you dig')!.value).toMatch(/^Contact Texas 811 at 811 or [\d-]+ before any digging\. Notice needed: 2 /);
  });
  it('describes the closest record of each utility: what, how far, which way, size, material, year, source', () => {
    expect(row(r, 'records', 'Water')).toEqual({ label: 'Water', value: 'Water main, 114 ft to the northwest', note: '8 in, ductile iron, installed 1998. From City of Houston.', kind: 'water', what: 'Water main', line: true, record: 'water:1', distanceM: 34.7, way: 'northwest', at: [29.7603, -95.3699] });
    expect(row(r, 'records', 'Sewer')!.note).toBe('Size, material, depth and year are not on the record. From City of Houston.');
    expect(row(r, 'records', 'Storm drain')!.note).toBe('24 in, reinforced concrete. From City of Houston.');
    expect(row(r, 'records', 'Electric')!.note).toBe('138 kV ac, overhead transmission line. Owner: Centerpoint Energy Houston Electric, LLC. From Homeland Infrastructure Foundation-Level Data (HIFLD). National map: the position is approximate.');
    expect(row(r, 'records', 'Gas and pipelines')!.value).toBe('Natural gas transmission pipeline, 2.5 miles to the northwest');
    expect(row(r, 'records', 'Not on public record')!.value).toBe('No published record within 5 miles: phone, cable and fiber. That does not mean nothing is there. Companies rarely publish these lines; 811 has them marked.');
  });
  it('says when a pipe runs under the building itself, or at the spot where there is none', () => {
    const under = { ...full, closest: { silent: [], closest: { water: near('water', 'Water main', 0, 'City of Houston') } } }, e = composeReport(under);
    expect(row(e, 'records', 'Water')!.value).toBe('Water main, under or over the building');
    expect(row(e, 'summary', 'On public record')!.value).toBe('Within 500 ft: water main (under or over the building).');
    expect(row(composeReport({ ...under, property: { at, building: null } }), 'records', 'Water')!.value).toBe('Water main, at this spot');
  });
  it('names who serves the address, with a phone and a link where they are published', () => {
    expect(row(r, 'serves', 'Water')).toEqual({ label: 'Water', value: 'City of Houston', phone: '832-395-3710', url: 'https://echo.epa.gov/x', note: 'Serves about 2,242,000 people through 465,000 connections. Water comes from rivers or lakes.' });
    expect(row(r, 'serves', 'Electric')).toEqual({ label: 'Electric', value: 'CenterPoint Energy', phone: '713-207-2222', url: 'https://centerpointenergy.com/' });
    expect(row(r, 'serves', 'Sewer')).toEqual({ label: 'Sewer', value: 'City of Houston', note: 'Publishes the sewer service lateral on record 55 ft away. No service area map covers this spot.' });
    expect(row(r, 'serves', 'Phone, cable and fiber')).toEqual({ label: 'Phone, cable and fiber', value: 'AT&T (fiber) and Xfinity (cable)', note: 'These companies report wired service to addresses in this block, so expect their lines in the street, on poles or in the yard. FCC filing of June 30, 2026.' });
  });
  it('describes the property and its surroundings', () => {
    expect(row(r, 'property', 'Building')!.value).toBe('Government, 41,250 sq ft footprint, about 151 ft tall, seen in imagery from 2023');
    expect(row(r, 'property', 'Homes around it')).toMatchObject({ value: 'Built around 1974 (the middle year for the neighborhood)', note: 'Water service lines and solder put in before 1986 can contain lead.' });
    expect(row(r, 'property', 'Heating around it')).toMatchObject({ value: '62% of homes use electricity, 37% gas from street mains, 1% tank gas', note: 'Expect gas mains and service lines here even where none is on record.' });
  });
  it('credits the data providers of what it says, and only those', () => {
    expect(r.providers).toEqual(['Federal Communications Commission (through the National Broadband Map Archive, Virginia Tech)', 'U.S. Census Bureau', 'USDA Natural Resources Conservation Service', 'FEMA', 'U.S. Environmental Protection Agency', 'Homeland Infrastructure Foundation-Level Data (HIFLD)', 'Esri']);
    expect(composeReport({ at, today: '2026-12-28', property: null, owners: null, place: null, closest: null, companies: null, homes: null, water: null, soil: null, flood: [{ label: 'Flood risk', value: 'Low risk (FEMA zone X)' }], tanks: null }).providers).toEqual(['FEMA']);
  });
  it('gives the 811 rules of the state', () => {
    expect(section(r, 'dig').title).toBe('Before you dig in Texas');
    expect(section(r, 'dig').rows.map((x) => x.label)).toEqual(expect.arrayContaining(['Call or click', 'How early', 'Marks are good for', 'Dig by hand near marks', 'Private lines']));
  });
  it('is never empty, even when no source answers, and says what did not answer', () => {
    const e = composeReport({ at, today: '2026-12-28', label: '901 Bagby St, Houston, TX', property: null, owners: null, place: null, closest: null, companies: null, homes: null, water: null, soil: null, flood: null, tanks: null });
    expect(e.address).toBe('901 Bagby St, Houston, TX');
    expect(e.silent).toEqual(['pipe and line records', 'utility service areas', 'phone, cable and fiber companies', 'building record', 'soil survey', 'flood map', 'fuel tank list']);
    expect(row(e, 'summary', 'On public record')!.value).toBe('The record search did not finish. Open this address again in a minute.');
    expect(section(e, 'dig').title).toBe('Before you dig in Texas'); // the state in the address itself
    expect(e.sections.every((s) => s.rows.length > 0 && s.rows.every((x) => x.label && x.value))).toBe(true);
    const bare = composeReport({ at: [40, -100], today: '2026-12-28', property: null, owners: null, place: null, closest: null, companies: null, homes: null, water: null, soil: null, flood: null, tanks: null });
    expect(section(bare, 'dig').rows[0].value).toMatch(/811/); expect(bare.sections.length).toBeGreaterThan(1);
  });
  it('says plainly when nothing is on record within five miles, without claiming the ground is clear', () => {
    const e = composeReport({ ...full, closest: { closest: {}, silent: [] } });
    expect(row(e, 'summary', 'On public record')!.value).toBe('No company publishes a pipe or line within 5 miles of here. The companies below serve this address and likely have lines here: 811 has them marked.');
    expect(section(e, 'records').rows).toHaveLength(1);
    expect(JSON.stringify(e)).not.toMatch(/no (pipes|utilities|lines) (here|underground)|safe to dig|estimated/i);
  });
  it('leads with what is known when nothing published is close: how far the closest is, and who likely has lines here', () => {
    const maine = { ...full, closest: { silent: [], closest: { storm: near('storm', 'Storm inlet', 380, 'State of Maine', {}, { point: true }) } } };
    expect(row(composeReport(maine), 'summary', 'On public record')!.value).toBe('Closest: storm inlet (1,247 ft). The companies below serve this address and likely have lines here that they do not publish: 811 has them marked.');
    expect(row(composeReport({ ...maine, owners: null, companies: null }), 'summary', 'On public record')!.value).toBe('Closest: storm inlet (1,247 ft). Lines nobody publishes can still be here: 811 has them marked.');
  });
  it('names the city whose sewer line runs by, and where the sewage goes; a plant alone is called a plant', () => {
    const owners = (name: string): Parts['owners'] => [{ kind: 'sewer', source: '', asOf: '', owners: [{ name, note: 'area estimated by EPA' }] }];
    const e = composeReport({ ...full, owners: owners('69TH STREET PLANT') });
    expect(row(e, 'serves', 'Sewer')).toEqual({ label: 'Sewer', value: 'City of Houston', note: 'Publishes the sewer service lateral on record 55 ft away. The sewage goes to 69th Street Plant.' });
    expect(row(e, 'summary', 'Served by')!.value).toMatch(/^City of Houston \(sewer\)/);
    const plant = (name: string) => composeReport({ ...full, closest: { closest: {}, silent: [] }, owners: owners(name) });
    expect(row(plant('BAR HARBOR STP'), 'serves', 'Sewer')).toEqual({ label: 'Sewer', value: 'Bar Harbor sewage treatment plant', note: 'The plant that takes the sewage, not the owner of the pipes. Area estimated by EPA.' });
    expect(row(plant('BAR HARBOR STP'), 'summary', 'Served by')!.value).toMatch(/^Bar Harbor sewage treatment plant \(sewage\)/);
    expect(row(plant('BOISE, CITY OF- LANDER STREET'), 'serves', 'Sewer')!.value).toBe('City of Boise, Lander Street');
    expect(row(plant('NEW YORK (C) - TALLMAN ISLAND WPCP'), 'serves', 'Sewer')!.value).toBe('City of New York, Tallman Island water pollution control plant');
  });
  it('writes the names of water systems the usual way round', () => {
    const water = (name: string) => { const e = composeReport({ ...full, owners: [{ kind: 'water', source: '', asOf: '', owners: [{ name }] }] }); return [row(e, 'serves', 'Water')!.value, row(e, 'summary', 'Served by')!.value.split(' (')[0]]; };
    expect(water('MIAMI BEACH, CITY OF')).toEqual(['City of Miami Beach', 'City of Miami Beach']);
    expect(water('TOWN OF BAR HARBOR- WATER DIVISION')).toEqual(['Town of Bar Harbor, Water Division', 'Town of Bar Harbor, Water Division']);
    expect(water('MCPHERSON CO RWD 6')[0]).toBe('McPherson Co RWD 6');
  });
  it('never takes a state agency or the owner of a long-distance line for the company that serves the address', () => {
    const none = (kind: 'gas' | 'electric' | 'sewer') => ({ kind, owners: [], source: '', asOf: '' });
    const e = composeReport({ ...full, owners: [none('gas'), none('electric'), none('sewer')], closest: { silent: [], closest: {
      gas: near('gas', 'Pipeline', 20, 'Railroad Commission of Texas', { Operator: 'SUNOCO' }), electric: near('electric', 'Electric transmission line', 20, 'Harris County, Texas'), sewer: near('sewer', 'Sewer main', 20, 'State of Maine') } } });
    expect(row(e, 'serves', 'Gas')!.value).toBe('No gas company on record here.'); expect(row(e, 'serves', 'Electric')!.value).toBe('No serving company on record here.');
    expect(row(e, 'serves', 'Sewer')!.value).toMatch(/^Outside every mapped sewer system/);
  });
  it('says when part of the record search did not answer', () => {
    const e = composeReport({ ...full, closest: { closest: full.closest!.closest, silent: ['gas'] } });
    expect(section(e, 'records').note).toBe('Some gas and pipeline records did not answer, so something closer may be missing.');
  });
  it('puts the company whose line is closest first where service maps overlap, and names the others beside it', () => {
    const e = composeReport({ ...full, owners: [{ kind: 'electric', source: '', asOf: '', owners: [{ name: 'ENTERGY TEXAS INC.', phone: '(800) 368-3749' }, { name: 'SAN BERNARD ELECTRIC COOP, INC', phone: '(800) 364-3171' }, { name: 'CENTERPOINT ENERGY', phone: '(800) 259-5544' }] }] });
    expect(section(e, 'serves').rows.filter((x) => x.label === 'Electric')).toEqual([{ label: 'Electric', value: 'Centerpoint Energy', phone: '(800) 259-5544', note: 'Service maps overlap here. It could also be Entergy Texas Inc. at (800) 368-3749 or San Bernard Electric Coop, Inc at (800) 364-3171.' }]);
    expect(row(e, 'summary', 'Served by')!.value).toMatch(/^Centerpoint Energy \(electric\)/);
  });
  it('writes the address the way people do', () => {
    const say = (address: string) => composeReport({ ...full, property: { at, building: null, address } }).address;
    expect(say('901 BAGBY ST, HOUSTON, Texas 77002')).toBe('901 Bagby St, Houston, Texas 77002');
    expect(say('2701 W Rose Hill St, Apartment 14, Boise, ID, 83705, USA')).toBe('2701 W Rose Hill St, Boise, ID 83705');
    expect(say('67456, Lindsborg, KS, USA')).toBe('Near Lindsborg, KS 67456 (no street address here)');
  });
  it('says what a pipeline carries and writes sizes one way', () => {
    const e = composeReport({ ...full, closest: { silent: [], closest: { gas: near('gas', 'Pipeline', 900, 'Railroad Commission of Texas', { Operator: 'SUNOCO PIPELINE L.P.', Commodity: 'Crude Oil', Diameter: '6.63 in' }), sewer: near('sewer', 'Sewer service lateral', 10, 'City of Houston', { Diameter: '4"' }) } } });
    expect(row(e, 'records', 'Gas and pipelines')!.note).toBe('Carries crude oil, 6.63 in. Owner: Sunoco Pipeline L.P. From Railroad Commission of Texas.');
    expect(row(e, 'records', 'Sewer')!.note).toBe('4 in. From City of Houston.');
  });
  it('names the 811 center of the county where a state has several', () => {
    const idaho = (county: string) => composeReport({ ...full, place: { county, state: 'Idaho', code: 'ID' } });
    expect(section(idaho('Ada County'), 'dig').rows.filter((x) => x.label === 'Call or click').map((x) => x.value)).toEqual(['Digline']);
    expect(section(idaho('Shoshone County'), 'dig').rows.filter((x) => x.label === 'Call or click').map((x) => x.value)).toEqual(['North Idaho 811']);
    const illinois = (city: string) => section(composeReport({ ...full, place: { city, county: 'Cook County', state: 'Illinois', code: 'IL' } }), 'dig').rows.filter((x) => x.label === 'Call or click').map((x) => x.value);
    expect(illinois('Chicago')).toEqual(['811 Chicago']); expect(illinois('Evanston')).toEqual(['JULIE']);
    const call = (code: string, state: string, county: string, city?: string) => { const e = composeReport({ ...full, label: undefined, property: null, place: { county, city, state, code } }); return [...section(e, 'dig').rows.filter((x) => x.label === 'Call or click').map((x) => x.value), row(e, 'summary', 'Before you dig')!.value.split(' at ')[0]]; };
    expect(call('NY', 'New York', 'Queens County', 'New York')).toEqual(['New York 811', 'Contact New York 811']);
    expect(call('NY', 'New York', 'Suffolk County')).toEqual(['New York 811', 'Contact New York 811']);
    expect(call('NY', 'New York', 'Rensselaer County', 'Nassau')).toEqual(['UDig NY', 'Contact UDig NY']); // a village upstate, not the county
    expect(call('CA', 'California', 'San Diego County')[0]).toMatch(/^DigAlert/); expect(call('CA', 'California', 'Kern County')[0]).toBe('USA North 811');
    expect(section(composeReport({ ...full, property: null, label: '1 Main St, Fresno, CA 93721', place: null }), 'dig').rows.filter((x) => x.label === 'Call or click')).toHaveLength(2); // county not known: both
  });
  it('never says a place has no water system next to a main on record', () => {
    const none = (kind: 'water' | 'sewer' | 'electric' | 'gas') => ({ kind, owners: [], source: '', asOf: '' });
    const e = composeReport({ ...full, water: null, owners: [none('water'), none('sewer'), { kind: 'electric', source: '', asOf: '', owners: [{ name: 'WAPA-- WESTERN AREA POWER ADMINISTRATION' }, { name: 'NAVAJO TRIBAL UTILITY AUTHORITY', phone: '(800) 528-5011' }] }], closest: { silent: [], closest: {
      water: near('water', 'Water main', 19, 'Navajo Tribal Utility Authority'), electric: near('electric', 'Overhead electric line', 8, 'Navajo Tribal Utility Authority'), sewer: near('sewer', 'Sewer main', 3000, 'City of Chinle') } } });
    expect(row(e, 'serves', 'Water')).toEqual({ label: 'Water', value: 'Navajo Tribal Utility Authority', note: 'Publishes the water main on record 62 ft away. No service area map covers this spot.' });
    expect(row(e, 'serves', 'Sewer')!.value).toBe('Outside every mapped sewer system. The building may use a septic system, which 811 does not mark.');
    expect(row(e, 'serves', 'Electric')!.value).toBe('Navajo Tribal Utility Authority');
    expect(row(e, 'summary', 'Served by')!.value).toMatch(/^Navajo Tribal Utility Authority \(water and electric\)/);
  });
  it('accounts for every home in the heating line', () => {
    expect(row(composeReport({ ...full, homes: { years: '', homes: 400, gas: 0, bottled: 0, electric: 10, oil: 0 } }), 'property', 'Heating around it')!.value).toBe('10% of homes use electricity, 90% wood or another fuel');
  });
  it('shows a material code it does not know as a code, and building uses in normal writing', () => {
    const e = composeReport({ ...full, property: { at, building: { id: '1', ring: [], use: 'Multi - Family Dwelling', contains: true } }, closest: { silent: [], closest: { water: near('water', 'Water main', 10, 'City of Atlanta', { DIAMETER: '8', MATERIAL: 'CAS' }) } } });
    expect(row(e, 'records', 'Water')!.note).toBe('8 in, material code CAS. From City of Atlanta.');
    expect(row(e, 'property', 'Building')!.value).toBe('Multi-family dwelling');
  });
  it('writes phone and cable companies in capitals the usual way, but keeps initials', () => {
    const e = composeReport({ ...full, companies: { asOf: '2026-06-30', companies: ['ZAYO GROUP LLC', 'EPB', 'AT&T', 'SRT COMMUNICATIONS'].map((name) => ({ name, copper: 0, cable: 0, fiber: 1 })) } });
    expect(row(e, 'serves', 'Phone, cable and fiber')!.value).toBe('Zayo Group LLC (fiber), EPB (fiber), AT&T (fiber) and SRT Communications (fiber)');
  });
});
