import { describe, expect, it } from 'vitest';
import { analyzeConflicts, DEFAULT_SETTINGS, isPlannedWork } from './conflicts';
import { checkQuality, explainConfidence, highestSupported, isLowConfidence } from './quality';
import { buildProfile, depthAt } from './profile';
import { crossings, stationOf } from './geo';
import { geometryProblem } from './geo';
import { EMPTY_FILTERS, matchFeature } from './filters';
import { parseCSV, parseGeoJSON, parseShapefile, parseWKT } from './importers';
import { converter, inspectCoordinates, planImport, toFeatures } from './importPlan';
import type { Evidence, GisFeature, LatLng } from './types';

// Test geometry only (unit-test fixtures, never shipped): a local grid in meters around a reference point.
const O: LatLng = [29.76, -95.37];
const at = (east: number, north: number): LatLng => [O[0] + north / 111_320, O[1] + east / (111_320 * Math.cos((O[0] * Math.PI) / 180))];
let n = 0;
const feat = (p: Partial<GisFeature> & Pick<GisFeature, 'layer' | 'geometry'>): GisFeature => ({
  id: `f${++n}`, companyId: 'c1', name: `T-${n}`, label: 'test', confidence: 'recorded', source: 'unit test', status: '', details: {}, connectedTo: [], documents: [], history: [], ...p,
});
const ev = (kind: Evidence['kind'], extra: Partial<Evidence> = {}): Evidence => ({ id: kind, kind, at: '2026-12-01T00:00:00Z', by: 'tester', method: 'test', ...extra });

describe('quality levels (ASCE 38-22)', () => {
  it('never meets a level without the evidence it requires', () => {
    expect(checkQuality('QL-D', []).met).toBe(false);
    expect(checkQuality('QL-D', [ev('documented')]).met).toBe(true);
    expect(checkQuality('QL-C', [ev('documented')]).missing).toContain('surveyed or observed surface features');
    expect(checkQuality('QL-C', [ev('documented'), ev('observed')]).met).toBe(true);
    expect(checkQuality('QL-B', [ev('documented'), ev('observed')]).met).toBe(false);
    expect(checkQuality('QL-B', [ev('geophysical')]).met).toBe(true);
    expect(checkQuality('QL-A', [ev('exposed')]).met).toBe(false);
    expect(checkQuality('QL-A', [ev('exposed', { depthM: 1.1, accuracyM: 0.05 })]).met).toBe(true);
  });
  it('suggests the highest supported level but does not assign it', () => {
    expect(highestSupported([])).toBeNull();
    expect(highestSupported([ev('documented'), ev('geophysical')])).toBe('QL-B');
    const f = feat({ layer: 'gas', geometry: { kind: 'point', at: O }, evidence: [ev('geophysical')] });
    expect(f.quality).toBeUndefined();
    expect(explainConfidence(f).join(' ')).toContain('No ASCE 38-22 quality level assigned');
  });
  it('flags an assigned level the evidence no longer supports', () => {
    const f = feat({ layer: 'gas', geometry: { kind: 'point', at: O }, quality: { level: 'QL-A', at: '', by: 'x', basis: 'pothole' }, evidence: [ev('exposed')] });
    expect(explainConfidence(f).join(' ')).toMatch(/no longer meets QL-A/);
    expect(isLowConfidence(f)).toBe(true);
  });
});

describe('conflict screening', () => {
  const bore = feat({ layer: 'bore_path', confidence: 'proposed', geometry: { kind: 'line', path: [at(0, 0), at(100, 0)] } });
  it('treats only unbuilt work as planned excavation', () => {
    expect(isPlannedWork(bore)).toBe(true);
    expect(isPlannedWork({ ...bore, constructionStatus: 'completed' })).toBe(false);
    expect(isPlannedWork({ ...bore, constructionStatus: 'in_progress' })).toBe(true);
  });
  it('flags crossings, applies thresholds and explains why', () => {
    const gas = feat({ layer: 'gas', geometry: { kind: 'line', path: [at(50, -20), at(50, 20)] } });
    const water = feat({ layer: 'water', confidence: 'field_verified', quality: { level: 'QL-B', at: '', by: 'x', basis: 'EM' }, evidence: [ev('geophysical')], geometry: { kind: 'line', path: [at(0, 5), at(100, 5)] } });
    const far = feat({ layer: 'electric', geometry: { kind: 'line', path: [at(0, 40), at(100, 40)] } });
    const out = analyzeConflicts([bore, gas, water, far]);
    const cross = out.find((c) => c.other?.id === gas.id && c.kind === 'crossing')!;
    expect(cross.severity).toBe('high');
    expect(cross.reasons.join(' ')).toMatch(/intersect/);
    expect(cross.investigate.join(' ')).toMatch(/Pothole/);
    const near = out.find((c) => c.other?.id === water.id)!;
    expect(near.kind).toBe('proximity');
    expect(near.severity).toBe('low'); // 5 m > medium band, verified QL-B record so not raised
    expect(out.some((c) => c.other?.id === far.id)).toBe(false);
    // Thresholds are configurable.
    expect(analyzeConflicts([bore, water], { ...DEFAULT_SETTINGS, lowM: 4 }).some((c) => c.other?.id === water.id)).toBe(false);
  });
  it('raises severity for low-confidence records and reports missing depth', () => {
    const tel = feat({ layer: 'telecom', confidence: 'unknown', geometry: { kind: 'line', path: [at(0, 2.5), at(100, 2.5)] } });
    const out = analyzeConflicts([bore, tel]);
    expect(out.find((c) => c.kind === 'proximity')!.severity).toBe('high');
    expect(out.some((c) => c.kind === 'incomplete')).toBe(true);
  });
  it('reports areas with no records as unverified, not clear', () => {
    const out = analyzeConflicts([bore]);
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe('unverified_area');
    expect(out[0].reasons[0]).toMatch(/does not mean the area is clear/);
  });
  it('flags utilities inside excavation areas and conflicting duplicate records', () => {
    const area = feat({ layer: 'excavation', confidence: 'proposed', geometry: { kind: 'polygon', ring: [at(0, 0), at(10, 0), at(10, 10), at(0, 10)] } });
    const valve = feat({ layer: 'water', geometry: { kind: 'point', at: at(5, 5) } });
    const a = feat({ layer: 'handhole', name: 'HH-1', geometry: { kind: 'point', at: at(200, 200) } });
    const b = feat({ layer: 'handhole', name: 'HH-1', geometry: { kind: 'point', at: at(210, 200) } });
    const out = analyzeConflicts([area, valve, a, b]);
    expect(out.find((c) => c.kind === 'inside_area')!.severity).toBe('high');
    expect(out.some((c) => c.kind === 'conflicting_records')).toBe(true);
  });
});

describe('profiles', () => {
  it('reads depth only between recorded stations', () => {
    const pts = [{ stationM: 10, depthM: 1, source: 'measured' as const }, { stationM: 30, depthM: 3, source: 'measured' as const }];
    expect(depthAt(pts, 20)).toBeCloseTo(2);
    expect(depthAt(pts, 5)).toBeUndefined();
    expect(depthAt(pts, 40)).toBeUndefined();
  });
  it('computes vertical separation only when both depths are on file', () => {
    const bore = feat({ layer: 'bore_path', geometry: { kind: 'line', path: [at(0, 0), at(100, 0)] }, depthProfile: [{ stationM: 0, depthM: 1, source: 'design' }, { stationM: 100, depthM: 3, source: 'design' }] });
    const gas = feat({ layer: 'gas', depthM: 1.2, depthSource: 'measured', geometry: { kind: 'line', path: [at(50, -10), at(50, 10)] } });
    const water = feat({ layer: 'water', geometry: { kind: 'line', path: [at(25, -10), at(25, 10)] } });
    const p = buildProfile(bore, [bore, gas, water])!;
    expect(p.crossings).toHaveLength(2);
    const g = p.crossings.find((c) => c.feature.id === gas.id)!;
    expect(g.stationM).toBeCloseTo(50, 0);
    expect(g.separationM).toBeCloseTo(0.8, 1);
    const w = p.crossings.find((c) => c.feature.id === water.id)!;
    expect(w.depthM).toBeUndefined();
    expect(w.separationM).toBeUndefined();
  });
  it('locates crossings and stations', () => {
    expect(crossings([at(0, 0), at(10, 0)], [at(5, -5), at(5, 5)])).toHaveLength(1);
    expect(stationOf([at(0, 0), at(100, 0)], at(40, 3)).stationM).toBeCloseTo(40, 0);
  });
});

describe('filters', () => {
  it('filters by category, status, quality and low confidence', () => {
    const a = feat({ layer: 'fiber_route', constructionStatus: 'completed', geometry: { kind: 'line', path: [O, at(1, 1)] } });
    const b = feat({ layer: 'gas', confidence: 'unknown', geometry: { kind: 'line', path: [O, at(1, 1)] } });
    expect(matchFeature(a, { ...EMPTY_FILTERS, categories: ['utility'] })).toBe(false);
    expect(matchFeature(b, { ...EMPTY_FILTERS, categories: ['utility'] })).toBe(true);
    expect(matchFeature(a, { ...EMPTY_FILTERS, statuses: ['completed'] })).toBe(true);
    expect(matchFeature(b, { ...EMPTY_FILTERS, quality: ['none'] })).toBe(true);
    expect(matchFeature(a, { ...EMPTY_FILTERS, lowConfidenceOnly: true })).toBe(true);
    expect(matchFeature({ ...a, confidence: 'field_verified' }, { ...EMPTY_FILTERS, lowConfidenceOnly: true })).toBe(false);
  });
});

describe('imports', () => {
  it('parses GeoJSON, splitting multi-part features and keeping features without geometry', () => {
    const r = parseGeoJSON(JSON.stringify({ type: 'FeatureCollection', features: [
      { type: 'Feature', properties: { name: 'A' }, geometry: { type: 'MultiLineString', coordinates: [[[-95, 29], [-95.1, 29.1]], [[-95.2, 29], [-95.3, 29]]] } },
      { type: 'Feature', properties: { name: 'B' }, geometry: null },
    ] }));
    expect(r.records).toHaveLength(3);
    expect(r.records[2].issue).toMatch(/no geometry/);
  });
  it('parses CSV with lat/lon and WKT, and reports bad rows', () => {
    const r = parseCSV('name,lat,lon,owner\nP-1,29.7,-95.3,CenterPoint\nP-2,,-95.3,x\n"P,3",29.8,-95.4,"A ""quoted"" owner"\n');
    expect(r.records).toHaveLength(3);
    expect(r.records[1].issue).toMatch(/Missing/);
    expect(r.records[2].props.name).toBe('P,3');
    expect(r.records[2].props.owner).toBe('A "quoted" owner');
    expect(parseWKT('LINESTRING (-95 29, -95.1 29.1)')!.coords).toHaveLength(2);
  });
  it('parses a binary shapefile with attributes', () => {
    // One PolyLine record with 2 points, plus a .dbf with one character field.
    const shp = new ArrayBuffer(100 + 8 + 44 + 4 + 32);
    const v = new DataView(shp);
    v.setInt32(0, 9994, false); v.setInt32(24, shp.byteLength / 2, false); v.setInt32(28, 1000, true); v.setInt32(32, 3, true);
    v.setInt32(100, 1, false); v.setInt32(104, (44 + 4 + 32) / 2, false);
    v.setInt32(108, 3, true); v.setInt32(108 + 36, 1, true); v.setInt32(108 + 40, 2, true); v.setInt32(108 + 44, 0, true);
    [[-95.3, 29.7], [-95.31, 29.71]].forEach(([x, y], i) => { v.setFloat64(108 + 48 + i * 16, x, true); v.setFloat64(108 + 56 + i * 16, y, true); });
    const dbf = new ArrayBuffer(32 + 32 + 1 + 1 + 10);
    const d = new DataView(dbf); const enc = new TextEncoder();
    d.setUint8(0, 3); d.setUint32(4, 1, true); d.setUint16(8, 65, true); d.setUint16(10, 11, true);
    new Uint8Array(dbf, 32, 4).set(enc.encode('NAME')); d.setUint8(32 + 11, 67); d.setUint8(32 + 16, 10); d.setUint8(64, 0x0d);
    d.setUint8(65, 0x20); new Uint8Array(dbf, 66, 10).set(enc.encode('FC-100    '));
    const r = parseShapefile({ 'a.shp': shp, 'a.dbf': dbf, 'a.prj': 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]]' });
    expect(r.records).toHaveLength(1);
    expect(r.records[0].geom!.kind).toBe('line');
    expect(r.records[0].props.NAME).toBe('FC-100');
  });
  it('reprojects State Plane coordinates', () => {
    const c = converter('EPSG:2278')!;
    const [lng, lat] = c([3_100_000, 13_840_000]);
    expect(lat).toBeGreaterThan(29); expect(lat).toBeLessThan(30.5);
    expect(lng).toBeGreaterThan(-96); expect(lng).toBeLessThan(-95);
    expect(converter(undefined)).toBeNull();
  });
  it('validates rows: projected coordinates, wrong geometry, duplicates; never overwrites', () => {
    const existing = [feat({ layer: 'handhole', name: 'HH-9', geometry: { kind: 'point', at: [29.7, -95.3] } })];
    const recs = [
      { index: 1, props: { name: 'HH-1' }, geom: { kind: 'point' as const, coords: [[-95.31, 29.71]] as [number, number][] } },
      { index: 2, props: { name: 'HH-9' }, geom: { kind: 'point' as const, coords: [[-95.32, 29.72]] as [number, number][] } },
      { index: 3, props: { name: 'HH-1' }, geom: { kind: 'point' as const, coords: [[-95.33, 29.73]] as [number, number][] } },
      { index: 4, props: { name: 'L-1' }, geom: { kind: 'line' as const, coords: [[-95.3, 29.7], [-95.4, 29.8]] as [number, number][] } },
      { index: 5, props: {} as Record<string, string>, geom: { kind: 'point' as const, coords: [[3_100_000, 13_840_000]] as [number, number][] } },
    ];
    expect(inspectCoordinates(recs).projected).toBe(true);
    const rows = planImport(recs, { layer: 'handhole', nameField: 'name', crs: 'EPSG:4326', existing });
    expect(rows.map((r) => r.status)).toEqual(['ready', 'duplicate', 'duplicate', 'error', 'error']);
    const made = toFeatures(rows, 'handhole', { importId: 'imp1', source: 'test file', confidence: 'recorded', documentedBy: 't', at: '2026-12-13', evidenceMethod: 'Imported file' }, new Set());
    expect(made).toHaveLength(1);
    expect(made[0].evidence![0].kind).toBe('documented');
    expect(made[0].quality).toBeUndefined();
    expect(inspectCoordinates([{ index: 1, props: {}, geom: { kind: 'point', coords: [[29.7, -95.3]] } }]).looksSwapped).toBe(true);
  });
});

import { approvalEffect } from './review';
import type { FieldCapture } from './types';

describe('capture approval', () => {
  const cap = (p: Partial<FieldCapture>): FieldCapture => ({ id: 'cap1', companyId: 'c1', type: 'note', at: '2026-12-10T10:00:00Z', by: 'Crew A', note: '', review: 'pending', ...p });
  it('creates a field-observed asset from an asset capture, without a quality level', () => {
    const e = approvalEffect(cap({ type: 'asset', assetLayer: 'handhole', position: O, accuracyM: 3, positionSource: 'device_gps' }), undefined, 'PM', '2026-12-11');
    expect(e.create!.layer).toBe('handhole');
    expect(e.create!.evidence![0]).toMatchObject({ kind: 'observed', accuracyM: 3, captureId: 'cap1' });
    expect(e.create!.quality).toBeUndefined();
  });
  it('records a discovery as an exposed third-party utility needing owner confirmation', () => {
    const e = approvalEffect(cap({ type: 'discovery', assetLayer: 'gas', position: O, depthM: 0.9 }), undefined, 'PM', '2026-12-11');
    expect(e.create!.thirdParty).toBe(true);
    expect(e.create!.needsVerification).toBe(true);
    expect(e.create!.evidence![0].kind).toBe('exposed');
  });
  it('sets construction status only to what the crew reported', () => {
    const f = feat({ layer: 'bore_path', constructionStatus: 'in_progress', geometry: { kind: 'line', path: [O, at(50, 0)] } });
    const none = approvalEffect(cap({ type: 'progress', featureId: f.id, path: [O, at(10, 0)] }), f, 'PM', '2026-12-11');
    expect(none.patch!.constructionStatus).toBeUndefined();
    expect(none.patch!.actual).toHaveLength(2);
    const done = approvalEffect(cap({ type: 'progress', featureId: f.id, reportedStatus: 'completed' }), f, 'PM', '2026-12-11');
    expect(done.patch!.constructionStatus).toBe('completed');
  });
  it('turns a depth at exposure into exposed evidence and a locator depth into geophysical evidence', () => {
    const f = feat({ layer: 'gas', geometry: { kind: 'point', at: O } });
    expect(approvalEffect(cap({ type: 'depth', featureId: f.id, depthM: 1.2, depthMethod: 'exposed' }), f, 'PM', '').patch!.evidence![0].kind).toBe('exposed');
    expect(approvalEffect(cap({ type: 'depth', featureId: f.id, depthM: 1.2, depthMethod: 'locator' }), f, 'PM', '').patch!.evidence![0].kind).toBe('geophysical');
  });
});

describe('geometryProblem (what the map can draw)', () => {
  it('accepts valid points, lines and areas', () => {
    expect(geometryProblem({ kind: 'point', at: [29.76, -95.37] })).toBeNull();
    expect(geometryProblem({ kind: 'line', path: [[29.76, -95.37], [29.761, -95.371]] })).toBeNull();
    expect(geometryProblem({ kind: 'polygon', ring: [[29.76, -95.37], [29.761, -95.37], [29.761, -95.371]] })).toBeNull();
  });
  it('rejects swapped, projected, missing and degenerate coordinates', () => {
    expect(geometryProblem({ kind: 'line', path: [[-95.37, 29.76], [-95.371, 29.761]] })).toMatch(/swapped/);
    expect(geometryProblem({ kind: 'line', path: [[13_840_000, 3_100_000], [13_840_100, 3_100_050]] })).toMatch(/not WGS 84/);
    expect(geometryProblem({ kind: 'line', path: [[29.76, -95.37]] })).toMatch(/at least 2/);
    expect(geometryProblem({ kind: 'line', path: [[29.76, -95.37], [29.76, -95.37]] })).toMatch(/identical/);
    expect(geometryProblem({ kind: 'point', at: [NaN, 1] as never })).toMatch(/non-numeric/);
    expect(geometryProblem(undefined)).toMatch(/No geometry/);
  });
});

describe('MultiLineString import', () => {
  it('imports every part as its own record and still finds them on re-import', () => {
    const fc = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'M1' }, geometry: { type: 'MultiLineString', coordinates: [[[-95.37, 29.76], [-95.369, 29.76]], [[-95.369, 29.76], [-95.369, 29.761]]] } }] };
    const parsed = parseGeoJSON(JSON.stringify(fc));
    const rows = planImport(parsed.records, { layer: 'fiber_route', nameField: 'name', crs: 'EPSG:4326', swapXY: false, existing: [] });
    expect(rows.map((r) => [r.name, r.status])).toEqual([['M1 (part 1 of 2)', 'warning'], ['M1 (part 2 of 2)', 'warning']]);
    const meta = { importId: 'i1', at: '2026-12-13T00:00:00Z', source: 'test', confidence: 'recorded' as const, documentedBy: 'Tester', evidenceMethod: 'test' };
    const feats = toFeatures(rows, 'fiber_route', meta as never, new Set()).map((f, i) => ({ ...f, id: `f${i}`, companyId: 'c', history: [] })) as GisFeature[];
    expect(feats).toHaveLength(2);
    const again = planImport(parsed.records, { layer: 'fiber_route', nameField: 'name', crs: 'EPSG:4326', swapXY: false, existing: feats });
    expect(again.every((r) => r.status === 'duplicate')).toBe(true);
  });
});
