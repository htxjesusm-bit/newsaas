import { describe, expect, it } from 'vitest';
import { parseAddressLabel } from './address';

describe('parseAddressLabel', () => {
  it('splits Esri and Mapbox style labels', () => {
    expect(parseAddressLabel('1600 Smith St, Houston, TX, 77002')).toEqual({ street: '1600 Smith St', cityState: 'Houston, TX', zip: '77002' });
    expect(parseAddressLabel('1600 Smith Street, Houston, Texas 77002, United States')).toEqual({ street: '1600 Smith Street', cityState: 'Houston, TX', zip: '77002' });
    expect(parseAddressLabel('Unit 4, 12 Main St, Katy, TX, 77449, USA')).toEqual({ street: 'Unit 4, 12 Main St', cityState: 'Katy, TX', zip: '77449' });
  });
  it('reads a city, with or without a county note', () => {
    expect(parseAddressLabel('Katy, TX')).toEqual({ street: '', cityState: 'Katy, TX', zip: '' });
    expect(parseAddressLabel('Houston, MS, USA (Chickasaw County)')).toEqual({ street: '', cityState: 'Houston, MS', zip: '' });
    expect(parseAddressLabel('Washington, District of Columbia, United States')?.cityState).toBe('Washington, DC');
  });
  it('never guesses', () => {
    expect(parseAddressLabel('Somewhere')).toBeNull();
    expect(parseAddressLabel('12 Main St, Paris, France')).toBeNull();
  });
});
