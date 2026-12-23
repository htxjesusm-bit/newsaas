import { describe, expect, it } from 'vitest';
import { systemOf } from './mixedSystems';

describe('the system a publisher’s own word means', () => {
  it('knows the words publishers use for storm drains', () => {
    for (const w of ['Storm', 'Storm Sewer', 'STORM SEWER', 'Storm Drain', 'Stormwater', 'Storm Runoff', 'Storm Only', 'STM', 'SD', 'SW', 'Drainage', 'Surface Water', 'MS4', 'Private Storm']) expect(systemOf(w), w).toBe('storm');
  });
  it('knows the words publishers use for sewage', () => {
    for (const w of ['Sanitary', 'Sanitary Sewer', 'Sanitary Interceptor (>= 12")', 'Sewage', 'Waste Water', 'Wastewater', 'SAN', 'SS', 'SS-LINE', 'Sewer', 'Private Sanitary']) expect(systemOf(w), w).toBe('sewer');
  });
  it('leaves combined sewers, other utilities and unrelated words alone', () => {
    for (const w of ['Combined', 'Combined Sewer', 'Combined Waste Water', 'Sanitary Combined', 'Storm Combined', 'Storm-San Sys', 'Storm-Comb Sys', 'CSO', 'CSO Overflow', 'Storm Overflow', 'Both', '', ' ', 'STD', 'Water', 'Gas', 'Unknown', 'SDR-35', 'SWALE', 'Stone', 'Sandstone', 'Private', 'Private Combination']) expect(systemOf(w), w).toBe('');
  });
});
