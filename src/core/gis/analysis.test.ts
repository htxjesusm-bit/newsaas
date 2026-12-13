import proj4 from 'proj4';
import { describe, expect, it } from 'vitest';
import ref from './__fixtures__/qgis-reference.json';
import { separation, toCSV, toGeoJSON, withinDistance } from './analysis';
import { CRS_PRESETS, converter } from './importPlan';
import { pathLengthM, polygonAreaM2 } from './geo';
import type { Geometry, GisFeature } from './types';

// Reference answers computed by QGIS (scripts/qgis/validate.py) for fictional test geometry.
const query = ref.query as Geometry;
const feat = (id: string, geometry: Geometry, extra: Partial<GisFeature> = {}): GisFeature => ({
  id, companyId: 'c1', layer: 'water', name: id, label: 'Test', confidence: 'recorded', source: 'Test geometry (fictional)', status: '', geometry,
  details: { Material: 'PVC' }, connectedTo: [], documents: [], history: [], ...extra,
});
const targets = ref.targets.map((t) => feat(t.id, t.geometry as Geometry));

describe('spatial analysis agrees with QGIS', () => {
  it('distances to the proposed bore match QGIS within 1 cm', () => {
    for (const t of targets) {
      const ours = separation(query, t.geometry).distanceM;
      const theirs = (ref.distances_m as Record<string, number>)[t.id];
      expect(Math.abs(ours - theirs), `${t.id}: ours ${ours.toFixed(4)} m, QGIS ${theirs.toFixed(4)} m`).toBeLessThan(0.01);
    }
  });
  it('intersections and every within-distance selection match QGIS processing exactly', () => {
    expect(withinDistance(query, targets, 0).map((h) => h.feature.id).sort()).toEqual(ref.intersects);
    for (const d of ref.thresholds_m) {
      expect(withinDistance(query, targets, d).map((h) => h.feature.id).sort(), `within ${d} m`).toEqual((ref.within as Record<string, string[]>)[String(d)]);
    }
  });
  it('names how a record relates (crossing, inside an area, nearest first)', () => {
    const hits = withinDistance(query, targets, 20);
    expect(hits[0].distanceM).toBe(0);
    expect(hits.find((h) => h.feature.id === 'crossing_main')?.relation).toBe('crosses');
    expect(hits.find((h) => h.feature.id === 'easement_containing_end')?.relation).toBe('crosses');
    const inArea = withinDistance({ kind: 'polygon', ring: (ref.targets.find((t) => t.id === "lot_5m_away")!.geometry as unknown as { ring: [number, number][] }).ring }, [feat('pt', { kind: 'point', at: [29.7604 + 15 / 110_800, -95.3698 - 100 / 96_700] })], 0);
    expect(inArea[0]?.relation).toBe('inside');
    expect(hits.map((h) => h.distanceM)).toEqual([...hits.map((h) => h.distanceM)].sort((a, b) => a - b));
  });
});

describe('measuring agrees with QGIS ellipsoidal measuring (WGS 84)', () => {
  it('lengths within 1 mm, areas within 0.01 %', () => {
    for (const [k, v] of Object.entries(ref.lines)) expect(Math.abs(pathLengthM(v as [number, number][]) - (ref.lengths_m as Record<string, number>)[k]), k).toBeLessThan(0.001);
    for (const [k, v] of Object.entries(ref.areas)) { const q = (ref.areas_m2 as Record<string, number>)[k]; expect(Math.abs(polygonAreaM2(v as [number, number][]) - q) / q, k).toBeLessThan(1e-4); }
  });
});

describe('coordinate systems agree with QGIS (PROJ)', () => {
  it('every built-in import preset converts to within 2 cm of QGIS', () => {
    for (const [code, xy] of Object.entries(ref.crs)) {
      const preset = CRS_PRESETS.find((p) => p.id === code);
      if (!preset) continue;
      const toWgs = converter(code)!;
      ref.crs_points_latlng.forEach(([lat, lng], i) => {
        const [x, y] = proj4('EPSG:4326', preset.def, [lng, lat]);
        const feetPerM = /us-ft/.test(preset.def) ? 3.280833333 : 1;
        expect(Math.hypot(x - xy[i][0], y - xy[i][1]) / feetPerM, `${code} point ${i}`).toBeLessThan(0.02);
        const back = toWgs([xy[i][0], xy[i][1]]);
        expect(Math.abs(back[0] - lng) + Math.abs(back[1] - lat), `${code} inverse ${i}`).toBeLessThan(1e-7);
      });
    }
  });
});

describe('export keeps source and quality information', () => {
  const pub = feat('ref-1', { kind: 'point', at: [29.76, -95.37] }, { reference: { sourceId: 's', layerId: 'l', sourceName: 'Houston Water Hydrants', provider: 'City of Houston', class: 'official_record', noun: 'Hydrant', license: 'Public', accuracy: 'Not documented', limitations: '', updated: '2025-02-06', retrievedAt: '2026-12-13T10:00:00Z', homepage: 'https://example.gov/layer' } });
  it('GeoJSON carries origin, dataset, retrieval date, CRS and original attributes, and no invented quality level', () => {
    const gj = toGeoJSON([pub, feat('own', query, { confidence: 'field_verified' })], (f) => ({ distance_m: f.id === 'own' ? 0 : 3.2 }));
    const [a, b] = gj.features.map((x) => x.properties!);
    expect(a).toMatchObject({ classification: 'Public record (official)', dataset: 'Houston Water Hydrants', source: 'City of Houston', retrieved: '2026-12-13T10:00:00Z', source_updated: '2025-02-06', crs: 'EPSG:4326 (WGS 84)', asce_38_quality_level: null, verification: 'Not field verified', distance_m: 3.2, attributes: { Material: 'PVC' } });
    expect(b).toMatchObject({ classification: 'Field verified', verification: 'Field verified' });
    expect(gj.features[0].geometry).toEqual({ type: 'Point', coordinates: [-95.37, 29.76] });
  });
  it('CSV quotes values and neutralizes spreadsheet formulas', () => {
    const csv = toCSV([feat('x', { kind: 'point', at: [1, 2] }, { name: '=HYPERLINK("bad")', details: { Note: 'a, "b"' } })]);
    expect(csv.split('\r\n')[0]).toContain('wkt');
    expect(csv).toContain(`"'=HYPERLINK(""bad"")"`);
    expect(csv).toContain('POINT (2 1)');
  });
});
