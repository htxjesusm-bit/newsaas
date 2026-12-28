import { describe, expect, it } from 'vitest';
import { nearRow, panelRows, type NearRecord } from './nearRow';
import type { ReportRow } from './addressReport';
import type { Nearest, ServiceId } from './nearest';
import type { GisFeature, LatLng } from './types';

const at: LatLng = [29.76006, -95.36938];
const path: LatLng[] = [[29.7603, -95.3699], [29.77, -95.3699]];
const record = (o: Partial<NearRecord>): NearRecord => ({ kind: 'water', id: 'w:1', layer: 'water', noun: 'Water main', details: {}, geometry: { kind: 'line', path }, distanceM: 34.7, at: path[0], provider: 'City of Houston', ...o });

describe('a record beside an address, in a few words', () => {
  it('says what it is, how far, which way, its size, material, depth, year and source', () => {
    expect(nearRow(record({ details: { Diameter: '8 in', Material: 'DI', 'In service': '1998-06-01', 'Depth of cover (ft)': '6' } }), at, true)).toEqual({
      label: 'Water', value: 'Water main, 114 ft to the northwest', what: 'Water main', way: 'northwest', line: true, note: '8 in, ductile iron, 6 ft deep, installed 1998. From City of Houston.', kind: 'water', record: 'w:1', distanceM: 34.7, at: path[0],
    });
  });
  it('gives the depth at both ends where the record has them, and of a manhole to its bottom', () => {
    expect(nearRow(record({ kind: 'sewer', layer: 'sewer', noun: 'Sewer main', details: { UPDEPTH: '5', DNDEPTH: '7.5' } }), at, true).note).toBe('5 to 7.5 ft deep. From City of Houston.');
    expect(nearRow(record({ kind: 'sewer', layer: 'sewer', noun: 'Sewer manhole', geometry: { kind: 'point', at: path[0] }, details: { MHDEPTH: '12.5' } }), at, true)).toMatchObject({ note: '12.5 ft deep. From City of Houston.', what: 'Sewer manhole' });
  });
  it('never gives a typical depth as one on record', () => {
    expect(nearRow(record({}), at, true).note).toBe('Size, material, depth and year are not on the record. From City of Houston.');
  });
  it('says when a pipe runs under the building, or where there is none, at the spot', () => {
    expect(nearRow(record({ distanceM: 0 }), at, true).value).toBe('Water main, under or over the building'); expect(nearRow(record({ distanceM: 0 }), at, false).value).toBe('Water main, at this spot');
  });
});

describe('the rows of the map panel', () => {
  const near = (service: ServiceId, id: string, distanceM: number, o: Partial<GisFeature> & { noun?: string; point?: boolean } = {}): Nearest => ({ service, distanceM, from: at, to: path[0], feature: {
    id, layer: 'water', name: id, label: o.noun ?? 'Water main', details: {}, geometry: o.point ? { kind: 'point', at: path[0] } : { kind: 'line', path }, reference: { noun: o.noun ?? 'Water main', provider: 'City of Houston on gis.example.com', owner: 'City of Houston' }, ...o } as unknown as GisFeature });
  const row = (o: Partial<ReportRow>): ReportRow => ({ label: 'Water', value: 'Water main, 114 ft to the northwest', what: 'Water main', way: 'northwest', line: true, kind: 'water', record: 'w:1', distanceM: 34.7, at: path[0], ...o });
  it('keeps the row of the report and opens the same record on the map', () => {
    const r = panelRows([row({})], { water: near('water', 'ref:w:1', 34.7) }, at, true);
    expect(r.rows).toEqual([{ ...row({}), id: 'ref:w:1' }]); expect(r.also).toEqual([]);
  });
  it('takes a closer line the map holds, such as the company\'s own, but never a hydrant in place of a main', () => {
    const own = near('water', 'own', 6, { reference: undefined, label: 'Water main (as built)' });
    expect(panelRows([row({})], { water: own }, at, true).rows[0]).toMatchObject({ id: 'own', value: 'Water main, 20 ft to the northwest', note: 'Size, material, depth and year are not on the record. From your company’s records.' });
    expect(panelRows([row({})], { water: near('water', 'ref:h', 3, { noun: 'Fire hydrant', point: true }) }, at, true).rows[0]).toEqual(row({}));
    expect(panelRows([row({ line: undefined, what: 'Fire hydrant' })], { water: near('water', 'ref:m', 90) }, at, true).rows[0].id).toBe('ref:m');
  });
  it('shows what the map holds while the report is being written, and lists poles, vaults and the rest apart', () => {
    const r = panelRows([], { water: near('water', 'ref:w:1', 34.7), telecom: near('telecom', 'ref:t', 40, { layer: 'telecom', noun: 'Telephone line' }), fiber: near('fiber', 'ref:f', 12, { layer: 'telecom', noun: 'Fiber route' }), pole: near('pole', 'ref:p', 9, { layer: 'pole', noun: 'Utility pole', point: true }) }, at, true);
    expect(r.rows.map((x) => [x.kind, x.id, x.value])).toEqual([['water', 'ref:w:1', 'Water main, 114 ft to the northwest'], ['telecom', 'ref:f', 'Fiber route, 39 ft to the northwest']]);
    expect(r.also.map((n) => n.feature.id)).toEqual(['ref:p', 'ref:t']);
  });
  it('keeps the rows without a record at the end', () => {
    const none: ReportRow = { label: 'Not on public record', value: 'No published record within 5 miles: gas.' };
    expect(panelRows([none], { water: near('water', 'ref:w:1', 34.7) }, at, true).rows.map((x) => x.label)).toEqual(['Water', 'Not on public record']);
  });
});
