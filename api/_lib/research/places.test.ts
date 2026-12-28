import { describe, expect, it, vi } from 'vitest';
import { addressIn, coordsIn, geocode, isSpot, onePlace, spotIn } from './places';

/** Shapes and scores as the geocoder answered on 2026-12-27. */
const found = (rows: [string, number, number, number, string?][]) => geocode('x', async () => ({ candidates: rows.map(([address, score, y, x, t = 'StreetAddress']) => ({ address, score, location: { x, y }, attributes: { Addr_type: t } })) }));

describe('an address in a question', () => {
  it('is found with its city, and measurements are not addresses', () => {
    expect(addressIn('Water mains near 2625 Farm to Market Road?')).toBe('2625 Farm to Market Road');
    expect(addressIn('What is near 901 Bagby St, Houston, TX?')).toBe('901 Bagby St, Houston, TX');
    expect(addressIn('sewer at 2625 FM 1960 Rd W, Houston, TX.')).toBe('2625 FM 1960 Rd W, Houston, TX');
    expect(addressIn('pipes by 100 Main St')).toBe('100 Main St');
    for (const q of ['find 12 inch water mains on this street', 'anything within 50 feet of the road?', 'show the 8 records on this road', 'What is near this bore?']) expect(addressIn(q)).toBeUndefined();
  });
  it('is searched near the map when the city is missing', async () => {
    const get = vi.fn(async (_url: string) => ({ candidates: [] }));
    await geocode('901 Bagby St', get, [29.76, -95.37]);
    expect(new URL(get.mock.calls[0][0]).searchParams.get('location')).toBe('-95.370,29.760');
  });
  it('is never swapped for another street', async () => {
    expect(onePlace('2625 Farm to Market Road', await found([['2625 Market St, Baytown, Texas, 77520', 92.11, 29.727, -94.999], ['2625 Farm to Market 92, Silsbee, Texas, 77656', 86.7, 30.3, -94.2]]))).toBeUndefined();
  });
  it('needs the user when several roads fit equally', async () => {
    expect(onePlace('2625 Farm to Market Road, Houston, TX', await found([['2625 Farm-to-Market Road 525, Houston, Texas, 77032', 95.59, 29.93, -95.33], ['2625 Farm-to-Market Road 1960, Houston, Texas, 77068', 95.05, 30.01, -95.48]]))).toBeUndefined();
  });
  it('is used at once when it is exact', async () => {
    expect(onePlace('901 Bagby St', await found([['901 Bagby St, Houston, Texas, 77002', 100, 29.76, -95.369, 'PointAddress']]))?.title).toContain('901 Bagby St');
    expect(onePlace('2625 FM 1960 Rd W, Houston, TX', await found([['2625 FM 1960 Rd W, Houston, Texas, 77014', 100, 29.98, -95.5, 'PointAddress'], ['2625 FM 1960 Rd, Houston, Texas, 77073', 100, 30.02, -95.4]]))?.title).toContain('Rd W');
    expect(onePlace('Harris County, TX', await found([['Harris County, Texas', 100, 29.8, -95.4, 'SubAdmin']]))?.title).toBe('Harris County, Texas');
  });
});

describe('the spot a question is about', () => {
  it('ends an address at its state or ZIP code, so the rest of the sentence does not confuse the search', () => {
    expect(addressIn('What is near 901 Bagby St, Houston, TX 77002 and how deep is the sewer?')).toBe('901 Bagby St, Houston, TX 77002');
    expect(addressIn('901 bagby st houston tx 77002 what is there')).toBe('901 bagby st houston tx 77002');
    expect(addressIn('digging at 5400 NE 5th St, Portland, OR tomorrow')).toBe('5400 NE 5th St, Portland, OR');
    expect(addressIn('5400 5th St NE, Washington, DC please')).toBe('5400 5th St NE, Washington, DC');
  });
  it('reads coordinates typed in a sentence, and nothing else as coordinates', () => {
    expect(coordsIn('Find sewer and stormwater near 39.7392, -104.9903')).toEqual([39.7392, -104.9903]);
    expect(coordsIn('29.76045 -95.36981')).toEqual([29.76045, -95.36981]);
    for (const q of ['a 12.5 -8.25 in pipe', 'between 100 and 200', 'version 1.234, 5.678', '91.2345, -200.1234']) expect(coordsIn(q)).toBeUndefined();
  });
  it('tells one address or corner from a whole city, ZIP code or road', async () => {
    const at = async (type: string) => (await geocode('x', async () => ({ candidates: [{ address: 'x', score: 100, location: { x: -95, y: 30 }, attributes: { Addr_type: type } }] })))[0];
    for (const t of ['PointAddress', 'StreetAddress', 'StreetInt', 'POI', 'Subaddress']) expect(isSpot(await at(t))).toBe(true);
    for (const t of ['Locality', 'Postal', 'StreetName', 'SubAdmin']) expect(isSpot(await at(t))).toBe(false);
  });
});

/** What the geocoder really answered on 2026-12-28: title, score, position, kind of match. */
const REAL: Record<string, [string, number, number, number, string, string?][]> = {
  '350 5th Ave New York': [['350 5th Ave, New York, New York, 10118', 100, 40.748377, -73.984854, 'PointAddress'], ['350 5th Ave, Brooklyn, New York, 11215', 100, 40.671991, -73.984227, 'PointAddress']],
  '1000 5th Ave NYC': [['1000 5th Ave, New York, New York, 10028', 100, 40.778382, -73.963156, 'PointAddress'], ['1000 5th Ave, New York, New York, 10028', 100, 40.751733, -73.986239, 'PointAddress']],
  '2625 Farm to Market Road 1960 W Houston': [['2625 FM 1960 Rd W, Houston, Texas, 77014', 98, 30.004161, -95.467991, 'PointAddress'], ['2625 Farm-to-Market Road 1960, Houston, Texas, 77073', 97, 30.022439, -95.388208, 'StreetAddress'], ['2625 Farm-to-Market Road 1960, Humble, Texas, 77338', 97, 29.999341, -95.235326, 'StreetAddress']],
  '1300 E Old Hwy 40, Salina, KS': [['1300 Old US Highway 40, Salina, Kansas, 67401', 99, 38.857777, -97.584757, 'StreetAddress'], ['1300 Old US Highway 40, Salina, Kansas, 67401', 99, 38.846476, -97.627369, 'StreetAddress'], ['1300 W Old Highway 40, Salina, Kansas, 67401', 99, 38.841704, -97.624949, 'StreetAddress']],
  '18 175 st fresh meadows': [['175th St, Fresh Meadows, New York, 11366', 96, 40.727352, -73.794688, 'StreetName'], ['175th St, Fresh Meadows, New York, 11365', 96, 40.736266, -73.794094, 'StreetName'], ['175th Pl, Fresh Meadows, New York, 11365', 90, 40.743572, -73.793638, 'StreetName']],
  'Broadway & W 42nd St, New York': [['Broadway & W 42nd St, New York, New York, 10036', 100, 40.755813, -73.986412, 'StreetInt']],
  'Main St and 1st St, Houston TX': [['N Main St & 1st St, Grapeland, Texas, 75844', 99, 31.494415, -95.481694, 'StreetInt', 'Houston County'], ['Saint Pl & Saint St, Houston, Texas, 77027', 96, 29.738623, -95.435238, 'StreetInt']],
  '5400 westheimer houston': [['5400 Westheimer Ct, Houston, Texas, 77056', 98, 29.740446, -95.47314, 'PointAddress']],
  '15 Bourbon New Orleans': [['15 Bourbon St, New Orleans, Louisiana, 70130', 97, 29.953961, -90.069922, 'StreetAddressExt'], ['Bourbon St, New Orleans, Louisiana, 70112', 91, 29.95379, -90.06999, 'StreetName']],
  '700 broadway denver co': [['700 S Broadway, Denver, Colorado, 80209', 99, 39.703586, -104.98711, 'PointAddress'], ['700 N Broadway, Denver, Colorado, 80203', 99, 39.728168, -104.986774, 'PointAddress']],
  'N6054 County Rd K, Fond du Lac, WI': [['N6054 County Road K, Fond du Lac, Wisconsin, 54937', 100, 43.755089, -88.393471, 'StreetAddress'], ['N6054 County Road W, Fond du Lac, Wisconsin, 54937', 100, 43.768308, -88.261062, 'StreetAddress'], ['N6054 County Road E, Brandon, Wisconsin, 53919', 99, 43.759634, -88.865658, 'StreetAddress']],
  '100 Universal City Plaza': [['100 Universal City Plz, Universal City, California, 91608', 100, 34.13901, -118.361712, 'PointAddress']],
  '4500 S Lake Park, Chicago': [['4500 S Lake Park Ave, Chicago, Illinois, 60653', 98, 41.813103, -87.59637, 'PointAddress'], ['4500 Lake St, Chicago, Illinois, 60624', 96, 41.886272, -87.738145, 'StreetAddress']],
  '45-10 Court Square, Queens NY': [['45-10 Court Sq, Long Island City, New York, 11101', 100, 40.7474, -73.9447, 'PointAddress', 'Queens County']],
  '88 Kaʻiulani Ave, Honolulu, HI': [['88 Kaiulani Ave, Honolulu, Hawaii, 96815', 99, 21.276623, -157.826064, 'StreetAddressExt'], ['Iolani Ave, Honolulu, Hawaii, 96813', 85, 21.310869, -157.851186, 'StreetName']],
  '500 W Madison, Chicago IL': [['500 West Madison', 100, 41.882388, -87.640634, 'POI']],
  '12 Main St, Bar Harbor ME': [['12 Main St, Seal Harbor, Maine, 04675', 98, 44.297927, -68.240196, 'PointAddress']],
  '1234 Vermont Ave, Hollywood, CA': [['1234 N Vermont Ave, Los Angeles, California, 90029', 100, 34.094404, -118.291681, 'StreetAddress'], ['1234 N Vermont Ave, Los Angeles, California, 90029', 93, 34.094306, -118.291523, 'PointAddress']],
  '100 Main St, Springfield, IL': [['100 Main St, Sherman, Illinois, 62684', 98, 39.893911, -89.599215, 'PointAddress'], ['Main St, Springfield, Illinois, 62711', 95, 39.703677, -89.704708, 'StreetName'], ['Main St, Springfield, Illinois, 62702', 95, 39.832731, -89.639043, 'StreetName'], ['Main St, Chatham, Illinois, 62629', 95, 39.699489, -89.704817, 'StreetName']],
  '45 Beekman St, Manhattan, NY': [['45 Beekman St, New York, New York, 10038', 100, 40.710015, -74.005552, 'PointAddress']],
  '200 Main St, West Hartford, CT': [['200 N Main St, West Hartford, Connecticut, 06107', 100, 41.775419, -72.744931, 'PointAddress'], ['200 S Main St, West Hartford, Connecticut, 06107', 100, 41.748913, -72.74579, 'StreetAddress'], ['200 Main St, Hartford, Connecticut, 06106', 99, 41.758558, -72.675226, 'StreetAddress']],
  '15 School St, East Boston, MA': [['15 School St, Boston, Massachusetts, 02108', 99, 42.357635, -71.058728, 'PointAddress'], ['15 School St, Charlestown, Massachusetts, 02129', 99, 42.376901, -71.065215, 'PointAddress']],
  '700 Broadway, Denver': [['700 S Broadway, Denver, Colorado, 80209', 99, 39.703586, -104.98711, 'PointAddress'], ['700 N Broadway, Denver, Colorado, 80203', 99, 39.728168, -104.986774, 'PointAddress'], ['700 Broadway Ave, New Johnsonville, Tennessee, 37134', 98, 36.022492, -87.962645, 'PointAddress'], ['700 E Broadway St, Denver City, Texas, 79323', 95, 32.963988, -102.823051, 'PointAddress']],
  '1 Main St, Mt Pleasant, SC': [['1 N Main St, Greenville, South Carolina, 29601', 88, 34.851085, -82.399492, 'PointAddress'], ['Mount Pleasant, South Carolina', 85, 32.790513, -79.876515, 'Locality']],
  '16 Elm St, Ft Worth TX': [['16 Elm St, Fort Worth, Texas, 76102', 98, 32.75, -97.33, 'PointAddress']],
  '4200 Lindell Blvd, St. Louis, MO': [['4200 Lindell Blvd, Saint Louis, Missouri, 63108', 99, 38.64, -90.25, 'PointAddress']],
  '45 degrees': [['45 Degrees', 100, 45.055535, -92.80548, 'POI']],
  'water and sewer on Main St': [['Water & Sewer Office', 95, 38.464405, -81.074802, 'POI']],
};
describe('addresses the way people type them', () => {
  const find = async (q: string) => geocode(q, async () => ({ candidates: (REAL[q] ?? []).map(([address, score, y, x, type, county]) => ({ address, score, location: { x, y }, attributes: { Addr_type: type, Subregion: county ?? '', Region: address.split(', ').at(-2) ?? '' } })) }));
  const spot = async (q: string) => (await spotIn(q, find)).spot?.label;
  it('finds the one place meant', async () => {
    expect(await spot('350 5th Ave New York')).toBe('350 5th Ave, New York, New York, 10118'); // not the one in Brooklyn, which nobody typed
    expect(await spot('1000 5th Ave NYC')).toBe('1000 5th Ave, New York, New York, 10028');
    expect(await spot('What is at 2625 Farm to Market Road 1960 W Houston')).toBe('2625 FM 1960 Rd W, Houston, Texas, 77014');
    expect((await spotIn('What is buried near 1300 E Old Hwy 40, Salina, KS?', find)).spot).toEqual({ at: [38.857777, -97.584757], label: '1300 Old US Highway 40, Salina, Kansas, 67401', near: 40 }); // the user said east
    for (const q of ['Broadway & W 42nd St, New York', '5400 westheimer houston', '15 Bourbon New Orleans', 'N6054 County Rd K, Fond du Lac, WI', '100 Universal City Plaza', '4500 S Lake Park, Chicago', '45-10 Court Square, Queens NY']) expect(await spot(q)).toBe(REAL[q][0][0]);
    expect(await spot('what utilities are at 5400 westheimer houston')).toBe('5400 Westheimer Ct, Houston, Texas, 77056');
    expect((await spotIn('39.7392, -104.9903', find)).spot).toEqual({ at: [39.7392, -104.9903], near: 12 });
  });
  it('knows a town by its other names, but does not move the address to the town next door', async () => {
    for (const q of ['88 Kaʻiulani Ave, Honolulu, HI', '500 W Madison, Chicago IL', '1234 Vermont Ave, Hollywood, CA', '45 Beekman St, Manhattan, NY', '16 Elm St, Ft Worth TX', '4200 Lindell Blvd, St. Louis, MO']) expect(await spot(q)).toBe(REAL[q][0][0]);
    const offered = async (q: string) => { const r = await spotIn(q, find); expect(r.spot).toBeUndefined(); return r.choices.map((c) => c.label); };
    expect(await offered('12 Main St, Bar Harbor ME')).toEqual(['12 Main St, Seal Harbor, Maine, 04675']);
    expect(await offered('100 Main St, Springfield, IL')).toEqual(['Main St, Springfield, Illinois, 62711', 'Main St, Springfield, Illinois, 62702']);
    expect(await offered('200 Main St, West Hartford, CT')).toEqual(['200 N Main St, West Hartford, Connecticut, 06107', '200 S Main St, West Hartford, Connecticut, 06107']);
    expect(await offered('15 School St, East Boston, MA')).toEqual(['15 School St, Boston, Massachusetts, 02108', '15 School St, Charlestown, Massachusetts, 02129']);
    expect(await offered('700 Broadway, Denver')).toEqual(['700 S Broadway, Denver, Colorado, 80209', '700 N Broadway, Denver, Colorado, 80203']);
    expect(await offered('1 Main St, Mt Pleasant, SC')).toEqual([]);
  });
  it('never takes another city, another kind of place or a measurement for the address', async () => {
    for (const q of ['Main St and 1st St, Houston TX', 'turn BP-12 at 45 degrees', 'water and sewer on Main St', 'Show construction completed this week.', 'find 12 inch water mains here', 'which of the 8 records near this bore are gas and electric?']) expect(await spot(q)).toBeUndefined();
  });
  it('offers the choices when a street has more than one such address, as questions ready to ask', async () => {
    expect((await spotIn('gas lines near 700 broadway denver co', find)).choices).toEqual([
      { label: '700 S Broadway, Denver, Colorado, 80209', question: 'gas lines near 700 S Broadway, Denver, Colorado, 80209' }, { label: '700 N Broadway, Denver, Colorado, 80203', question: 'gas lines near 700 N Broadway, Denver, Colorado, 80203' }]);
    expect((await spotIn('18 175 st fresh meadows', find)).choices.map((c) => c.label)).toEqual(['175th St, Fresh Meadows, New York, 11366', '175th St, Fresh Meadows, New York, 11365']); // not 175th Place
    expect((await spotIn('Main St and 1st St, Houston TX', find)).choices).toEqual([]); // nothing in Houston to offer
    expect((await spotIn('350 5th Ave New York', find)).choices).toEqual([]);
  });
});
