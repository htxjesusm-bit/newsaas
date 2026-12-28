import { describe, expect, it } from 'vitest';
import { placeFrom } from './place.js';

// Answers as the live services gave them on 2026-12-28.
const census = (g: Record<string, { GEOID: string; NAME: string; STUSAB?: string }[]>) => ({ result: { geographies: g } });
const houston = census({ States: [{ GEOID: '48', NAME: 'Texas', STUSAB: 'TX' }], 'County Subdivisions': [{ GEOID: '4820191835', NAME: 'Houston CCD' }], 'Incorporated Places': [{ GEOID: '4835000', NAME: 'Houston city' }], Counties: [{ GEOID: '48201', NAME: 'Harris County' }], 'Census Blocks': [{ GEOID: '482019807001080', NAME: 'Block 1080' }] });
const kansas = census({ States: [{ GEOID: '20', NAME: 'Kansas', STUSAB: 'KS' }], 'County Subdivisions': [{ GEOID: '2011350350', NAME: 'New Gottland township' }], Counties: [{ GEOID: '20113', NAME: 'McPherson County' }], 'Census Blocks': [{ GEOID: '201137881001133', NAME: 'Block 1133' }] });
const texas = census({ States: [{ GEOID: '48', NAME: 'Texas', STUSAB: 'TX' }], 'County Subdivisions': [{ GEOID: '4820190000', NAME: 'Katy CCD' }], Counties: [{ GEOID: '48201', NAME: 'Harris County' }], 'Census Blocks': [{ GEOID: '482015421021000', NAME: 'Block 1000' }] });

describe('where an address is', () => {
  it('names city, county, state, census block and the closest intersection', () => {
    expect(placeFrom(houston, { address: { Address: 'Brazos St & McKinney St' } })).toEqual({ block: '482019807001080', city: 'Houston', county: 'Harris County', state: 'Texas', code: 'TX', crossing: 'Brazos St & McKinney St' });
  });
  it('names the township outside every city, and no made-up census area', () => {
    expect(placeFrom(kansas, null)).toMatchObject({ city: 'New Gottland Township', outside: true, county: 'McPherson County', code: 'KS' });
    expect(placeFrom(texas, null)).toMatchObject({ city: undefined, outside: true, county: 'Harris County' });
  });
  it('names a New England town without the census word', () => {
    expect(placeFrom(census({ States: [{ GEOID: '23', NAME: 'Maine', STUSAB: 'ME' }], 'County Subdivisions': [{ GEOID: '2300902795', NAME: 'Bar Harbor town' }], Counties: [{ GEOID: '23009', NAME: 'Hancock County' }] }), null).city).toBe('Bar Harbor');
  });
  it('still names the place from the address when the census service is silent', () => {
    expect(placeFrom(null, null, { Address: '7420 175th St', City: 'Fresh Meadows', Subregion: 'Queens County', Region: 'New York', RegionAbbr: 'NY' })).toEqual({ city: 'Fresh Meadows', county: 'Queens County', state: 'New York', code: 'NY' });
    expect(placeFrom(null, null, null)).toEqual({});
  });
  it('takes only a real intersection', () => {
    expect(placeFrom(null, { address: { Address: 'Brazos St' } }).crossing).toBeUndefined();
    expect(placeFrom(null, { error: { message: 'Unable to find address' } }).crossing).toBeUndefined();
  });
});
