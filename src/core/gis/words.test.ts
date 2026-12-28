import { describe, expect, it } from 'vitest';
import { far, heading, list, titled } from './words';

describe('plain words out of records', () => {
  it('writes distances in feet, and in miles from half a mile', () => {
    expect([0.4, 34.7, 380, 805, 1609.344, 4042].map(far)).toEqual(['1 ft', '114 ft', '1,247 ft', '0.5 miles', '1 mile', '2.5 miles']);
  });
  it('names the direction', () => {
    expect(heading([30, -95], [30.001, -95])).toBe('north'); expect(heading([30, -95], [30, -94.999])).toBe('east'); expect(heading([30, -95], [29.999, -95.0012])).toBe('southwest');
  });
  it('joins a list the way people do', () => { expect([list([]), list(['a']), list(['a', 'b']), list(['a', 'b', 'c'], 'or')]).toEqual(['', 'a', 'a and b', 'a, b or c']); });
  it('writes names in capitals the way their owners do', () => {
    expect(['CITY OF HOUSTON', 'MCPHERSON CO RWD 6', 'DS&O ELECTRIC COOPERATIVE, INC.', 'ENTERGY TEXAS INC.', '74-15 175TH ST', 'Veolia Water Idaho', 'HARRIS COUNTY MUD 5', 'BAR HARBOR STP', 'LEWISTOWN WWT FACILITY', '12 ST JOHNS RD'].map(titled))
      .toEqual(['City of Houston', 'McPherson Co RWD 6', 'DS&O Electric Cooperative, Inc.', 'Entergy Texas Inc.', '74-15 175th St', 'Veolia Water Idaho', 'Harris County MUD 5', 'Bar Harbor STP', 'Lewistown WWT Facility', '12 St Johns Rd']);
  });
});
