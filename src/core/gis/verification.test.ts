import { describe, expect, it } from 'vitest';
import { compareSources, conflictingIds, quickStatus, validateRecord, verificationStatus } from './verification';
import type { Evidence, GisFeature, LatLng, ReferenceInfo } from './types';

// Unit-test geometry only (fictional records): a local grid in meters around a reference point.
const O: LatLng = [29.76, -95.37];
const at = (east: number, north: number): LatLng => [O[0] + north / 111_320, O[1] + east / (111_320 * Math.cos((O[0] * Math.PI) / 180))];
let n = 0;
const feat = (p: Partial<GisFeature> = {}): GisFeature => ({
  id: `f${++n}`, companyId: 'c1', layer: 'water', name: `T-${n}`, label: 'test', confidence: 'recorded', source: 'unit test', status: '',
  geometry: { kind: 'line', path: [at(0, 0), at(100, 0)] }, details: {}, connectedTo: [], documents: [], history: [], thirdParty: true, ...p,
});
const ev = (kind: Evidence['kind']): Evidence => ({ id: kind, kind, at: '2026-12-01T00:00:00Z', by: 'tester', method: `${kind} test` });
const ref = (cls: ReferenceInfo['class'], extra: Partial<ReferenceInfo> = {}): ReferenceInfo => ({
  sourceId: `src-${cls}`, layerId: 'l1', sourceName: 'Test dataset', provider: `Test ${cls} publisher`, class: cls, noun: 'Water main', license: 'test',
  accuracy: 'not stated', limitations: 'test', updated: '2025-02', retrievedAt: '2026-12-13T10:00:00Z', ...extra,
});

describe('verification status', () => {
  it('never counts a published record as verified, however official', () => {
    const r = verificationStatus(feat({ id: 'ref:l1:42', reference: ref('official_record'), confidence: 'recorded', evidence: [ev('exposed')] }));
    expect(r.status).toBe('records_based');
    expect(r.reasons.join(' ')).toMatch(/No documented field verification/);
  });
  it('treats community and regional data as estimated', () => {
    expect(verificationStatus(feat({ id: 'ref:l1:1', reference: ref('community') })).status).toBe('estimated');
    expect(verificationStatus(feat({ id: 'ref:l1:2', reference: ref('regional_dataset') })).status).toBe('estimated');
    expect(verificationStatus(feat({ confidence: 'estimated' })).status).toBe('estimated');
    expect(verificationStatus(feat({ evidence: [ev('inferred')] })).status).toBe('estimated');
  });
  it('requires documented field evidence for verified; a field-verified flag alone is not enough', () => {
    const flagOnly = verificationStatus(feat({ confidence: 'field_verified', collectionMethod: 'asbuilt' }));
    expect(flagOnly.status).toBe('records_based');
    expect(flagOnly.reasons[0]).toMatch(/no field evidence/);
    expect(verificationStatus(feat({ evidence: [ev('documented')] })).status).toBe('records_based');
    for (const k of ['observed', 'surveyed', 'geophysical', 'exposed'] as const) expect(verificationStatus(feat({ evidence: [ev(k)] })).status).toBe('verified');
    expect(verificationStatus(feat({ evidence: [ev('exposed')], confidence: 'outdated' })).status).not.toBe('verified');
  });
  it('separates records-based, not field verified and unknown', () => {
    expect(verificationStatus(feat({ details: { FACILITYID: 'WM-9' } })).status).toBe('records_based');
    expect(verificationStatus(feat({ collectionMethod: 'owner_record' })).status).toBe('records_based');
    expect(verificationStatus(feat({ source: 'Sketch from foreman' })).status).toBe('not_field_verified');
    expect(verificationStatus(feat({ confidence: 'proposed', details: { FACILITYID: 'X' } })).status).toBe('not_field_verified');
    expect(verificationStatus(feat({ source: '' })).status).toBe('unknown');
    expect(verificationStatus(feat({ confidence: 'unknown' })).status).toBe('unknown');
    expect(verificationStatus(feat({ geometry: { kind: 'line', path: [at(0, 0)] } })).status).toBe('unknown');
  });
});

describe('comparing sources', () => {
  const company = feat({ name: 'WM-100', details: { FACILITYID: 'WM-100' }, importId: 'imp1' });
  it('finds a matching record in another source', () => {
    const pub = feat({ id: 'ref:l1:a', name: 'Main A', reference: ref('official_record'), geometry: { kind: 'line', path: [at(0, 1), at(100, 1)] } });
    const c = compareSources(company, [pub]);
    expect(c).toHaveLength(1); expect(c[0].relation).toBe('matching');
    expect(verificationStatus(company, c).status).toBe('records_based');
  });
  it('marks the same record ID placed elsewhere as conflicting', () => {
    const elsewhere = feat({ id: 'ref:l1:b', name: 'Main B', reference: ref('official_record'), details: { FACILITYID: 'WM-100' }, geometry: { kind: 'line', path: [at(0, 40), at(100, 40)] } });
    const c = compareSources(company, [elsewhere]);
    expect(c[0].relation).toBe('conflicting');
    expect(verificationStatus(company, c).status).toBe('conflicting');
    // Field evidence keeps verified, and says that a source disagrees.
    const fieldChecked = { ...company, evidence: [ev('exposed')] };
    const r = verificationStatus(fieldChecked, compareSources(fieldChecked, [elsewhere]));
    expect(r.status).toBe('verified'); expect(r.reasons.join(' ')).toMatch(/Another source disagrees/);
  });
  it('finds conflicting records across the whole map', () => {
    const elsewhere = feat({ id: 'ref:l1:z', name: 'Main Z', reference: ref('official_record'), details: { FACILITYID: 'WM-100' }, geometry: { kind: 'line', path: [at(0, 40), at(100, 40)] } });
    const unrelated = feat({ id: 'ref:l1:y', name: 'Main Y', reference: ref('official_record'), geometry: { kind: 'line', path: [at(500, 500), at(600, 500)] } });
    const ids = conflictingIds([company, elsewhere, unrelated]);
    expect([...ids].sort()).toEqual([company.id, 'ref:l1:z'].sort());
    expect(quickStatus(company, ids)).toBe('conflicting');
    expect(quickStatus(unrelated, ids)).toBe('records_based');
  });
  it('reports a parallel line as offset, never as a conflict', () => {
    const parallel = feat({ id: 'ref:l1:c', name: 'Main C', reference: ref('official_record'), geometry: { kind: 'line', path: [at(0, 8), at(100, 8)] } });
    const c = compareSources(company, [parallel]);
    expect(c[0].relation).toBe('offset');
    expect(verificationStatus(company, c).status).toBe('records_based');
  });
  it('ignores other utility kinds and records from the same source', () => {
    const gas = feat({ id: 'ref:l1:d', layer: 'gas', reference: ref('official_record'), geometry: { kind: 'line', path: [at(0, 1), at(100, 1)] } });
    const sameImport = feat({ importId: 'imp1', geometry: { kind: 'line', path: [at(0, 1), at(100, 1)] } });
    expect(compareSources(company, [gas, sameImport])).toHaveLength(0);
  });
});

describe('record validation', () => {
  const byId = (r: ReturnType<typeof validateRecord>, id: string) => r.checks.find((c) => c.id === id)!;
  it('checks source, record ID, geometry, coordinates, coverage, attributes and age', () => {
    const f = feat({ id: 'ref:l1:77', reference: ref('official_record', { updated: '2010-05' }), details: { DIAMETER: '8', MATERIAL: 'PVC', INSTALL_YR: '1998', DEPTH: '1.2' } });
    const r = validateRecord(f, { coverage: [-96, 29, -95, 30], now: Date.parse('2026-12-14') });
    expect(byId(r, 'source').result).toBe('pass');
    expect(byId(r, 'record_id').detail).toContain('77');
    expect(byId(r, 'geometry').result).toBe('pass');
    expect(byId(r, 'coords').result).toBe('pass');
    expect(byId(r, 'coverage').result).toBe('pass');
    expect(byId(r, 'attributes').result).toBe('pass');
    expect(byId(r, 'age').result).toBe('warn');
  });
  it('flags swapped coordinates, records outside coverage and missing attributes', () => {
    // Coverage lng 10–11, lat 50–51; the record reads lat 10.5, lng 50.5 (columns swapped on import).
    const swapped = feat({ geometry: { kind: 'line', path: [[10.5, 50.5], [10.501, 50.5]] } });
    expect(byId(validateRecord(swapped, { coverage: [10, 50, 11, 51] }), 'coords').result).toBe('fail');
    const outside = feat({ geometry: { kind: 'line', path: [[40, -80], [40.001, -80]] } });
    expect(byId(validateRecord(outside, { coverage: [-96, 29, -95, 30] }), 'coverage').result).toBe('fail');
    const bare = byId(validateRecord(feat({ source: 'x' })), 'attributes');
    expect(bare.result).toBe('fail'); expect(bare.detail).toMatch(/depth/);
    expect(byId(validateRecord(feat({ source: '' })), 'source').result).toBe('fail');
  });
});

describe('verification status filter', () => {
  it('filters by status, including conflicting from the precomputed set', async () => {
    const { EMPTY_FILTERS, matchFeature } = await import('./filters');
    const verified = feat({ evidence: [ev('exposed')] }), records = feat({ details: { FACILITYID: 'Q-1' } });
    const only = (v: string[]) => ({ ...EMPTY_FILTERS, vstatus: v as never });
    expect(matchFeature(verified, only(['verified']))).toBe(true);
    expect(matchFeature(records, only(['verified']))).toBe(false);
    expect(matchFeature(records, only(['conflicting']), new Set([records.id]))).toBe(true);
    // Views saved before the status filter existed have no vstatus field.
    const { vstatus: _v, ...legacy } = EMPTY_FILTERS;
    expect(matchFeature(records, legacy as never)).toBe(true);
  });
});
