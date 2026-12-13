import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseGeoPackage } from './importers';
import { planImport } from './importPlan';

// Written by Python's sqlite3 with 1 KB pages (interior pages, overflow), fictional records in EPSG:2278 (US feet).
const file = readFileSync(join(__dirname, '../../../e2e/fixtures/test-network.gpkg'));
const buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);

describe('GeoPackage import', () => {
  it('reads every feature table with attributes, multi-page tables and overflowing text', () => {
    const r = parseGeoPackage(buf);
    expect(r.format).toBe('GeoPackage');
    expect(r.crs).toBe('EPSG:2278');
    const mains = r.records.filter((x) => x.props.source_layer === 'water_mains');
    const hyd = r.records.filter((x) => x.props.source_layer === 'hydrants');
    expect(mains).toHaveLength(300);
    expect(hyd).toHaveLength(4);
    expect(mains[0].props).toMatchObject({ fid: '1', name: 'TEST-WM-1', feature_type: 'water main', diameter_in: '8' });
    expect(mains[7].props.notes.length).toBeGreaterThan(6000);
    expect(mains[0].geom?.kind).toBe('line');
    expect(hyd.find((x) => x.props.name === 'TEST-FH-NOGEOM')?.issue).toMatch(/no geometry/);
    expect(r.warnings.join(' ')).toMatch(/survey_tiles \(tiles/);
  });

  it('converts State Plane feet to WGS 84 at the right place (Z and big-endian WKB included)', () => {
    const r = parseGeoPackage(buf);
    const rows = planImport(r.records, { crs: r.crs, layer: 'water', nameField: 'name', existing: [] });
    const first = rows.find((x) => x.name === 'TEST-WM-1')!;
    const g = first.geometry!;
    expect(g.kind).toBe('line');
    const [lat, lng] = (g as { path: [number, number][] }).path[0];
    expect(lat).toBeCloseTo(29.75, 5);
    expect(lng).toBeCloseTo(-95.37, 5);
    const h = rows.find((x) => x.sourceIndex === 301)!;
    expect((h.geometry as { at: [number, number] }).at[0]).toBeCloseTo(29.75, 5);
  });

  it('rejects files that are not GeoPackages', () => {
    expect(() => parseGeoPackage(new TextEncoder().encode('{"type":"FeatureCollection"}').buffer)).toThrow(/not a GeoPackage/);
  });
});

describe('per-row asset types', () => {
  it('accepts utility points (hydrants) when the type comes from a field, whatever the fallback layer', () => {
    const r = parseGeoPackage(buf);
    const rows = planImport(r.records, { crs: r.crs, layer: 'fiber_route', typeField: 'source_layer', typeMap: { water_mains: 'water', hydrants: 'water' }, nameField: 'name', existing: [] });
    expect(rows.filter((x) => x.status === 'error').map((x) => x.name)).toEqual(['TEST-FH-NOGEOM']);
    expect(rows.find((x) => x.name === 'TEST-FH-1')?.geometry?.kind).toBe('point');
  });
});
