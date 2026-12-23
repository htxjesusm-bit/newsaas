import { describe, expect, it } from 'vitest';
import { septicNoun, isSeptic, SEPTIC_LINE, SEPTIC_RECORD, SEPTIC_TANK } from './septic.js';
import { classifyLayer } from './gisFetch.js';
import { refineClass } from './usApproval.js';
import { kindOf } from './usCoverage.js';

describe('septic systems', () => {
  it('knows the names agencies use', () => {
    for (const t of ['Septic Systems', 'SEPTIC_SYSTEMS', 'Septic Permits', 'POWTS', 'SSTS Permits', 'DOH Septic System', 'OnsiteWastewaterSystems', 'Cesspools', 'OSS Permits']) expect(septicNoun(t, 'Health', 'point'), t).toBe(SEPTIC_RECORD);
    expect(septicNoun('Septic Tanks', 'Health', 'point')).toBe(SEPTIC_TANK);
    expect(septicNoun('Permits', 'Onsite_Septic_System_View', 'point')).toBe(SEPTIC_RECORD);
    expect(septicNoun('Lines', 'POWTS_Lines', 'line')).toBe(SEPTIC_LINE);
  });
  it('leaves out studies, haulers and systems that are gone', () => {
    for (const t of ['Septic Pump Out 2023', 'Septic Suitability', 'Failing Septic Systems', 'Septic to Sewer Projects', 'Abandoned Septic Tanks', 'Septage Haulers', 'Septic Density', 'Septic and Well Survey']) expect(septicNoun(t, 'Health', 'point'), t).toBeNull();
    expect(septicNoun('Sewer Lines', 'SepticandWellMap', 'line')).toBeNull();
    expect(septicNoun('Drain Line', 'Sewer System', 'line')).toBeNull();
  });
  it('is never counted or drawn as a public sewer', () => {
    expect(classifyLayer('Septic Permits', 'Permits', 'point')).toEqual({ layer: 'sewer', noun: SEPTIC_RECORD });
    expect(refineClass({ title: 'Septic Permits', service: 'Permits', layer: 'sewer', noun: SEPTIC_RECORD, geometry: 'point' })).toEqual({ layer: 'sewer', noun: SEPTIC_RECORD });
    expect(kindOf('sewer', SEPTIC_RECORD, false)).toBe(-1);
    expect(kindOf('sewer', SEPTIC_LINE, true)).toBe(-1);
    expect(isSeptic('Sewer main')).toBe(false);
  });
});
