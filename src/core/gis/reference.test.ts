import { describe, expect, it } from 'vitest';
import { copyForCompany, foldCopies, foldDuplicates, originOfDiscovered, tileBBox, tilesFor, toFeature, type CatalogSource, type RefRecord } from './reference';
import { originOf } from './reference';
import { matchFeature, recordOrigin, EMPTY_FILTERS } from './filters';

const src: CatalogSource = {
  id: 'coh-water', provider: 'City of Houston, Houston Public Works', name: 'Houston Water distribution system', homepage: 'https://example.invalid', class: 'official_record', confidence: 'recorded',
  contents: '', coverageLabel: '', geometry: '', license: 'Public', attribution: 'City of Houston', updated: '2025-02', crs: '', accuracy: 'Not stated', limitations: 'Reference only', access: '', layers: [],
};
const rec: RefRecord = { id: 'coh-water-main:5', layer: 'water', noun: 'Water main', name: 'Water main 5', label: '8" water main', g: { t: 'l', c: [[-95.37, 29.76], [-95.369, 29.761]] }, a: { Diameter: '8 in' } };

describe('public reference data in the browser', () => {
  it('lists the tiles covering a view, and refuses views needing too many', () => {
    const t = tilesFor([-95.375, 29.755, -95.365, 29.765], 16)!;
    expect(t.length).toBeGreaterThan(0);
    for (const { x, y } of t) { const b = tileBBox(16, x, y); expect(b[2]).toBeGreaterThan(-95.375); expect(b[0]).toBeLessThan(-95.365); }
    expect(tilesFor([-96, 29, -95, 30], 16)).toBeNull();
  });

  it('turns records into read-only features that keep their source, in lat/lng order', () => {
    const f = toFeature(rec, originOf(src, 'coh-water-main'), '2026-12-13T10:00:00Z');
    expect(f.id).toBe('ref:coh-water-main:5');
    expect(f.geometry).toEqual({ kind: 'line', path: [[29.76, -95.37], [29.761, -95.369]] });
    expect(f.reference).toMatchObject({ class: 'official_record', provider: 'City of Houston, Houston Public Works' });
    expect(f.quality).toBeUndefined();
    expect(f.confidence).toBe('recorded');
    expect(matchFeature(f, { ...EMPTY_FILTERS, origins: ['company'] })).toBe(false);
    expect(matchFeature(f, { ...EMPTY_FILTERS, origins: ['official_record'] })).toBe(true);
  });

  it('marks discovered layers as unknown confidence and copies never claim verification', () => {
    const o = originOfDiscovered({ id: 'd-1', url: 'https://services.arcgis.com/x/arcgis/rest/services/Fiber/FeatureServer/0', title: 'Fiber', service: 'Fiber 2023', owner: 'someone', layer: 'telecom', noun: 'Fiber route', geometry: 'line', countInCell: 3 });
    expect(o.confidence).toBe('unknown');
    expect(o.class).toBe('discovered');
    const c = copyForCompany(toFeature(rec, originOf(src, 'coh-water-main'), '2026-12-13T10:00:00Z'), 'p1', 'Tester');
    expect(c).not.toHaveProperty('reference');
    expect(c.details['Public source']).toContain('City of Houston');
    expect(c.evidence?.[0].method).toMatch(/not verified/);
    expect(c.confidence).not.toBe('field_verified');
  });
});

describe('duplicates and record origin', () => {
  const pt = (id: string, cls: 'official_record' | 'community', at: [number, number], layer: 'water' | 'sewer' = 'water') =>
    toFeature({ id, layer, noun: 'Hydrant', name: id, g: { t: 'p', c: [at[1], at[0]] }, a: {} }, { ...originOf(src, 'x'), class: cls }, '2026-12-13T00:00:00Z');
  it('folds an OpenStreetMap point into the same kind of official record a few meters away, never anything else', () => {
    const r = foldDuplicates([
      pt('city', 'official_record', [29.76, -95.37]),
      pt('osm-same', 'community', [29.76002, -95.37001]),      // ~2.4 m: folded
      pt('osm-far', 'community', [29.7602, -95.37]),           // ~22 m: kept
      pt('osm-other-kind', 'community', [29.76001, -95.37], 'sewer'), // different layer: kept
    ]);
    expect(r.folded).toBe(1);
    expect(r.kept.map((f) => f.name)).toEqual(['city', 'osm-far', 'osm-other-kind']);
  });
  it('shows a pipe published by two agencies once, and never merges parallel pipes or one owner\'s own pipes', () => {
    const line = (id: string, owner: string, c: [number, number][], a: Record<string, string> = {}, layer: 'storm' | 'sewer' = 'storm') =>
      toFeature({ id, layer, noun: 'Storm sewer', name: id, g: { t: 'l', c }, a }, { ...originOf(src, 'x'), class: 'discovered', owner }, '2026-12-17T00:00:00Z');
    const A: [number, number] = [-104.99, 39.739], B: [number, number] = [-104.989, 39.739];
    const up = (p: [number, number], m: number): [number, number] => [p[0], p[1] + m / 111_320];
    const r = foldCopies([
      line('district', 'Flood district', [up(A, 1.5), up(B, 1.5)]),
      line('city', 'City', [B, A], { DIAMETER: '18', MATERIAL: 'RCP' }),            // drawn the other way, more facts: kept
      line('parallel', 'Flood district', [up(A, 4), up(B, 4)]),                      // 4 m away: another pipe
      line('one-end', 'Flood district', [A, up(B, 60)]),                             // shares a manhole only
      line('barrel-2', 'City', [A, B]),                                              // same owner, twin barrel
      line('sewer', 'Flood district', [A, B], {}, 'sewer'),                          // another utility
    ]);
    expect(r.kept.map((f) => f.name)).toEqual(['city', 'parallel', 'one-end', 'barrel-2', 'sewer']);
    expect(r.folded).toBe(1);
  });
  it('tells company record origins apart and never treats inferred as confirmed', () => {
    const base = toFeature(rec, originOf(src, 'coh-water-main'), '2026-12-13T00:00:00Z');
    const { reference: _r, ...own } = base;
    expect(recordOrigin(base)).toBe('official_record');
    expect(recordOrigin({ ...own, confidence: 'field_verified' })).toBe('field_verified');
    expect(recordOrigin({ ...own, collectionMethod: 'asbuilt' })).toBe('asbuilt');
    expect(recordOrigin({ ...own, collectionMethod: 'owner_record' })).toBe('customer');
    expect(recordOrigin({ ...own, collectionMethod: 'design', evidence: [{ id: 'e', kind: 'inferred', at: '', by: 'x', method: 'AI suggestion' }] })).toBe('inferred');
    expect(recordOrigin({ ...own, collectionMethod: 'drawn' })).toBe('company');
  });
});
