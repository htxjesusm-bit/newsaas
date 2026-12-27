import { describe, expect, it, vi } from 'vitest';
import { addressIn, geocode, onePlace } from './places';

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
