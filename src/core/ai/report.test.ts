import { describe, expect, it } from 'vitest';
import type { ResearchResult } from './research';
import { addressOf, buildSections, fieldsOf, installedOf, materialOf, nameOf, plainWords, reportCsv, sizeOf, sourceOf, countSources } from './report';

/** Field names and values as Houston's layers returned them on 2026-12-27. */
let n = 0;
const rec = (title: string, attributes: Record<string, string>, more: Partial<ResearchResult> = {}): ResearchResult => ({
  id: `r${++n}`, kind: 'utility', title, dates: [], retrievedAt: '2026-12-27T00:00:00Z', verification: 'Records-based', trust: 'source_reported', confidence: '', missing: ['depth'],
  sourceName: 'Houston Water distribution system: Water mains', sourceUrl: 'https://x/0', organization: 'City of Houston', attributes, ...more,
});
const main = rec('Water main: Water main 3542670', { 'Utility type': 'water', Diameter: '24 in', Material: 'CI', 'City ID': '3542670', Placement: 'underground' }, { distanceM: 24 });
const lateral = rec('Water service line (lateral): Water service line (lateral) 71609', { 'Utility type': 'water', DIAMETER: '6', ADDRESS: '801 SMITH ST', SUBTYPECD: '5' }, { distanceM: 34 });
const sewer = rec('Sewer service lateral: Sewer service lateral 25504', { 'Utility type': 'sewer', PIPE_DIAM: '4"', MATERIAL: 'Polyvinyl Chloride - PVC' }, { distanceM: 29, organization: 'C19268', sourceName: 'C19268: ICM_Conduits_Reference_Layer', sourceUrl: 'https://x/1', missing: ['depth', 'install date'] });

describe('a research report', () => {
  it('reads size, material, name and address, and never invents a unit', () => {
    expect(sizeOf(main)).toEqual({ text: '24 in', inches: 24 });
    expect(sizeOf(sewer)).toEqual({ text: '4 in', inches: 4 });
    expect(sizeOf(lateral)).toEqual({ text: '6', noUnit: true });
    expect(sizeOf(rec('x: y', { Diameter: '0' }))).toBeUndefined();
    expect(sizeOf(rec('x: y', { Diameter: '12x18' }))).toEqual({ text: '12x18' });
    expect([materialOf(main), materialOf(sewer), materialOf(rec('x: y', { Material: 'UNK' })), materialOf(rec('x: y', { Material: 'QZ' }))]).toEqual(['Cast iron (CI)', 'PVC', undefined, 'QZ']);
    expect([nameOf(main), nameOf(lateral), nameOf(rec('Gravity sewer main: Sewer main 3541521', {}))]).toEqual([{ noun: 'Water main', name: '3542670' }, { noun: 'Water service line (lateral)', name: '71609' }, { noun: 'Gravity sewer main', name: '3541521' }]);
    expect(nameOf(rec('Water main: Test main 1', {})).name).toBe('Test main 1');
    expect(nameOf(rec('water: Feeder A', {}))).toEqual({ noun: 'Water line', name: 'Feeder A' });
    expect([addressOf(lateral), addressOf(rec('x: y', { ADDRESS: '1600 PENNSYLVANIA AVE NW' })), addressOf(rec('x: y', { Address: '12 E 42ND ST' }))]).toEqual(['801 Smith St', '1600 Pennsylvania Ave NW', '12 E 42nd St']);
    expect(installedOf(rec('x: y', {}, { dates: [{ label: 'In service', value: '1998-06-01' }] }))).toBe('1998-06-01');
  });
  it('groups by utility and kind, cited first, nearest first, and leaves the searched place out', () => {
    const place = rec('901 Bagby St', {}, { kind: 'place' });
    const far = rec('Water main: Water main 9', { 'Utility type': 'water', Diameter: '8 in' }, { distanceM: 90 });
    const s = buildSections([place, far, sewer, lateral, main], [sewer.id]);
    expect(s.map((x) => [x.title, x.count, x.summary])).toEqual([['Sewer', 1, '1 record · 4 in · closest 95 ft'], ['Water', 3, '3 records · 8 to 24 in · closest 79 ft']]);
    expect(s[1].sets.map((x) => [x.title, x.records.map((r) => r.id)])).toEqual([['Water mains', [main.id, far.id]], ['Water service lines (lateral)', [lateral.id]]]);
  });
  it('puts the closest utility first, also when another one has more records, and a crossing before any distance', () => {
    const lights = [39, 45, 48].map((distanceM) => rec('Street light: 1', { 'Utility type': 'electric' }, { distanceM })), farLine = rec('Electric transmission line: 2', { 'Utility type': 'electric' }, { distanceM: 98 });
    const s = buildSections([...lights, farLine, main, sewer], []);
    expect(s.map((x) => x.title)).toEqual(['Water', 'Sewer', 'Electric']);
    expect(s[2].sets.map((x) => x.title)).toEqual(['Street lights', 'Electric transmission lines']);
    expect(buildSections([main, farLine, rec('Gas main: 7', { 'Utility type': 'gas' }, { distanceM: 60, crosses: true })], [])[0].title).toBe('Gas and pipelines');
  });
  it('names the closest pipe in plain words, and a crossing before any distance', () => {
    const [water] = buildSections([lateral, main], []);
    expect(water.closest).toEqual({ id: main.id, distance: '79 ft', crosses: false, what: '24 in cast iron water main' });
    const cross = rec('Gas main: 7', { 'Utility type': 'gas' }, { distanceM: 0, crosses: true });
    expect(buildSections([cross], [])[0].closest).toMatchObject({ distance: 'Crosses your route', what: 'Gas main' });
    expect(plainWords('Water mains')).toContain('main water pipes');
    expect(plainWords('Water service lines (lateral)')).toContain('to a building');
    expect(plainWords('Gravity sewer mains')).toContain('downhill');
    expect(plainWords('Conduits (use not stated)')).toContain('does not say what is inside');
    expect(plainWords('Mystery things')).toBeUndefined();
  });
  it('loses no record, whatever the layer', () => {
    const all = ['pole', 'pipeline', 'handhole', 'vault', 'utility', 'something_new', 'storm'].map((l) => rec(`Thing: ${l}`, { 'Utility type': l }));
    expect(buildSections(all, []).reduce((c, s) => c + s.sets.reduce((d, x) => d + x.records.length, 0), 0)).toBe(all.length);
  });
  it('separates readable fields from the source’s own', () => {
    expect(fieldsOf(main)).toEqual({ main: [['Placement', 'Underground']], raw: [] });
    expect(fieldsOf(lateral).raw.map(([k]) => k)).toEqual(['DIAMETER', 'ADDRESS', 'SUBTYPECD']);
  });
  it('says who published', () => {
    expect(sourceOf(sewer)).toEqual({ name: 'ICM Conduits Reference Layer', org: 'Publisher not named' });
    expect(countSources([main, lateral, sewer])).toBe(2);
  });
  it('makes a spreadsheet that cannot run formulas', () => {
    const csv = reportCsv([main, rec('Water main: =HYPERLINK("bad")', { 'Utility type': 'water' })], []).split('\r\n');
    expect(csv).toHaveLength(3);
    expect(csv[1]).toContain('Water,Water main,3542670,24 in,Cast iron (CI)');
    expect(csv[2]).toContain(`"'=HYPERLINK(""bad"")"`);
  });
});
