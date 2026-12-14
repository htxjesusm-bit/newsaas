import { LAYER_BY_ID } from './meta';
import { geometryPoints, geometryProblem, haversine, proximity } from './geo';
import { checkQuality } from './quality';
import type { BBox } from './reference';
import type { GisFeature, GisImport, LatLng, LayerId } from './types';
import { ID_KEYS, recordIdFromDetails, statusFrom, type VerificationStatus } from '../../../api/_lib/verificationRules';

/**
 * Verification status of a record: what its position rests on. Derived from the record every time (never stored),
 * so it cannot drift from the evidence. The rules live in api/_lib/verificationRules.ts, shared with the AI assistant.
 */
export { VERIFICATION, VERIFICATION_ORDER, FIELD_EVIDENCE, type VerificationStatus } from '../../../api/_lib/verificationRules';

/** Every identifier value a record carries (source ID attributes and a public record's key), for matching across sources. */
function idValues(f: GisFeature): Set<string> {
  const out = new Set<string>();
  for (const [k, v] of Object.entries(f.details ?? {})) if (ID_KEYS.test(k.trim()) && !/^(objectid|object id|fid|gid|id)$/i.test(k.trim()) && String(v).trim()) out.add(normName(String(v)));
  return out;
}
export function sourceRecordId(f: GisFeature): string | null {
  if (f.reference) { const k = f.id.replace(/^ref:/, '').split(':').slice(1).join(':'); return k || null; }
  return recordIdFromDetails(f.details);
}

/** Utility family, for comparing records of the same kind across sources. */
const FAMILY: Partial<Record<LayerId, string>> = {
  water: 'water', sewer: 'sewer', storm: 'storm', gas: 'gas', pipeline: 'gas', electric: 'electric',
  telecom: 'telecom', fiber_route: 'telecom', aerial: 'telecom', conduit: 'telecom', duct_bank: 'telecom',
};
const familyOf = (f: GisFeature) => FAMILY[f.layer] ?? f.layer;
const sourceOf = (f: GisFeature) => f.reference ? `ref:${f.reference.sourceId}` : f.importId ? `import:${f.importId}` : `company:${f.source}`;
const normName = (s: string) => s.trim().toUpperCase().replace(/\s+/g, ' ');

export interface SourceComparison { other: GisFeature; relation: 'matching' | 'conflicting' | 'offset'; distanceM: number; detail: string }

/** Samples along a line about every `stepM` meters (vertices included), for comparing two paths. */
function samples(path: LatLng[], stepM = 5, max = 60): LatLng[] {
  if (path.length < 2) return path;
  const out: LatLng[] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i]; const d = haversine(a, b); const n = Math.min(20, Math.floor(d / stepM));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / (n + 1), a[1] + ((b[1] - a[1]) * k) / (n + 1)]);
    out.push(b);
  }
  if (out.length <= max) return out;
  const s = out.length / max; return Array.from({ length: max }, (_, i) => out[Math.floor(i * s)]);
}

/**
 * Compares a record with records of the same utility kind from other sources:
 * - matching: runs along it (most of its length within 3 m), so another source corroborates the record;
 * - conflicting: carries the same name or source record ID but is placed elsewhere (more than 3 m away);
 * - offset: runs parallel 3–15 m away. May be the same facility mapped differently, or a second facility: never decided here.
 */
export function compareSources(f: GisFeature, others: GisFeature[], toleranceM = 3, offsetM = 15): SourceComparison[] {
  if (geometryProblem(f.geometry)) return [];
  const fam = familyOf(f); const src = sourceOf(f); const pts = geometryPoints(f.geometry);
  const lat0 = pts[0][0]; const dLat = (offsetM + 5) / 111_320; const dLng = dLat / Math.max(0.1, Math.cos((lat0 * Math.PI) / 180));
  let s = Infinity, w = Infinity, n = -Infinity, e = -Infinity;
  for (const [la, lo] of pts) { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); e = Math.max(e, lo); }
  const name = normName(f.name); const ids = idValues(f);
  const mine = f.geometry.kind === 'line' ? samples(f.geometry.path) : pts;
  const out: SourceComparison[] = [];
  for (const o of others) {
    if (o.id === f.id || sourceOf(o) === src || familyOf(o) !== fam || geometryProblem(o.geometry) || o.reference?.simplified) continue;
    const op = geometryPoints(o.geometry);
    const sameName = !!name && normName(o.name) === name && !/^(unnamed|—|-)?$/i.test(name);
    const sharedId = [...idValues(o)].some((v) => ids.has(v));
    const sameId = sameName || sharedId;
    const near = op.some(([la, lo]) => la >= s - dLat && la <= n + dLat && lo >= w - dLng && lo <= e + dLng);
    if (!near && !sameId) continue;
    const ds = mine.map((p) => proximity([p], op).distanceM).sort((a, b) => a - b);
    const median = ds[Math.floor(ds.length / 2)]; const within = ds.filter((d) => d <= toleranceM).length / ds.length;
    if (sameId && median > toleranceM) out.push({ other: o, relation: 'conflicting', distanceM: median, detail: `Same ${sharedId ? 'facility ID' : 'name'} in ${label(o)}, placed about ${Math.round(median)} m away.` });
    else if (within >= 0.7) out.push({ other: o, relation: 'matching', distanceM: median, detail: `${label(o)} has a matching ${LAYER_BY_ID[o.layer]?.noun.toLowerCase() ?? 'record'} along ${Math.round(within * 100)}% of it (within ${toleranceM} m).` });
    else if (f.geometry.kind === 'line' && ds.filter((d) => d <= offsetM).length / ds.length >= 0.7) out.push({ other: o, relation: 'offset', distanceM: median, detail: `${label(o)} shows a ${LAYER_BY_ID[o.layer]?.noun.toLowerCase() ?? 'record'} running parallel about ${Math.round(median)} m away: the same facility mapped differently, or a second one.` });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM).slice(0, 8);
}
const label = (o: GisFeature) => o.reference ? o.reference.provider : `company record ${o.name}`;

export interface StatusResult { status: VerificationStatus; reasons: string[] }

/** The record's verification status and why. `comparisons` (from compareSources) lets other sources mark it conflicting. */
export function verificationStatus(f: GisFeature, comparisons: SourceComparison[] = []): StatusResult {
  return statusFrom({
    confidence: f.confidence, constructionStatus: f.constructionStatus, evidence: f.evidence, collectionMethod: f.collectionMethod, details: f.details, source: f.source,
    publicClass: f.reference?.class, publicProvider: f.reference?.provider, retrievedAt: f.reference?.retrievedAt, recordId: sourceRecordId(f),
    geometryProblem: geometryProblem(f.geometry), qualityLevel: f.quality?.level, qualityMet: f.quality ? checkQuality(f.quality.level, f.evidence ?? []).met : undefined,
  }, comparisons.filter((c) => c.relation === 'conflicting').map((c) => c.detail));
}

export type CheckResult = 'pass' | 'warn' | 'fail' | 'na';
export interface ValidationCheck { id: string; label: string; result: CheckResult; detail: string }
export interface ValidationReport { status: VerificationStatus; reasons: string[]; checks: ValidationCheck[]; comparisons: SourceComparison[] }

/** Attributes contractors need for a utility, matched loosely against source field names. */
const WANT: { label: string; re: RegExp; underground?: true }[] = [
  { label: 'owner / operator', re: /owner|operator|agency|company|utility/i },
  { label: 'size / diameter', re: /diam|size|width|dia\b|pipe_?size|nominal/i },
  { label: 'material', re: /material|matl|pipe_?type|cable_?type|construction/i },
  { label: 'install date', re: /install|built|year|date_?in|constructed/i },
];
const ABOVE_GROUND = new Set<LayerId>(['pole', 'aerial', 'cabinet']);
const YEAR_MS = 365.25 * 86_400_000;

/**
 * Validation of one record: source record, record ID, geometry, coordinates, coverage, attributes, age, and other
 * sources. Checks only what Ractify holds; it cannot reach back into an original source except public records that
 * were just retrieved from it.
 */
export function validateRecord(f: GisFeature, ctx: { others?: GisFeature[]; imports?: GisImport[]; coverage?: BBox; now?: number; staleYears?: number } = {}): ValidationReport {
  const now = ctx.now ?? Date.now(); const stale = ctx.staleYears ?? 10;
  const comparisons = compareSources(f, ctx.others ?? []);
  const { status, reasons } = verificationStatus(f, comparisons);
  const checks: ValidationCheck[] = [];
  const add = (id: string, label: string, result: CheckResult, detail: string) => checks.push({ id, label, result, detail });

  // Source record exists
  if (f.reference) add('source', 'Source record exists', 'pass', `Retrieved from ${f.reference.provider} (${f.reference.sourceName}) on ${new Date(f.reference.retrievedAt).toLocaleString()}.`);
  else if (f.importId) { const imp = ctx.imports?.find((i) => i.id === f.importId); add('source', 'Source record exists', imp ? 'pass' : 'warn', imp ? `Imported from “${imp.name}” on ${imp.importedAt.slice(0, 10)}. The original file is not re-checked.` : 'Imported, but the import entry is no longer listed.'); }
  else if (f.evidence?.some((e) => e.captureId)) add('source', 'Source record exists', 'pass', 'Created from an approved field capture.');
  else if (f.source?.trim()) add('source', 'Source record exists', 'warn', `Source named (“${f.source}”); the original cannot be re-checked from Ractify.`);
  else add('source', 'Source record exists', 'fail', 'No source recorded.');

  // Source record ID
  const rid = sourceRecordId(f);
  add('record_id', 'Source record ID', rid ? 'pass' : f.reference || f.importId ? 'warn' : 'na', rid ? `Kept: ${rid}.` : f.reference || f.importId ? 'The source record ID was not kept, so updates cannot be matched to it.' : 'Not from an external source.');

  // Geometry
  const gp = geometryProblem(f.geometry);
  add('geometry', 'Geometry is valid', gp ? 'fail' : 'pass', gp ?? `${f.geometry.kind === 'point' ? 'Point' : f.geometry.kind === 'line' ? `Line, ${f.geometry.path.length} vertices` : `Area, ${f.geometry.ring.length} vertices`}.`);

  // Coordinates interpreted correctly
  const pts = gp ? [] : geometryPoints(f.geometry);
  const inCov = (p: LatLng, b: BBox) => p[1] >= b[0] && p[1] <= b[2] && p[0] >= b[1] && p[0] <= b[3];
  if (gp) add('coords', 'Coordinates read correctly', 'na', 'Geometry is not usable.');
  else if (pts.some(([la, lo]) => Math.abs(la) < 0.5 && Math.abs(lo) < 0.5)) add('coords', 'Coordinates read correctly', 'fail', 'Coordinates near 0°, 0°: usually a missing or wrong coordinate system.');
  else if (ctx.coverage && !pts.some((p) => inCov(p, ctx.coverage!)) && pts.some((p) => inCov([p[1], p[0]], ctx.coverage!))) add('coords', 'Coordinates read correctly', 'fail', 'Latitude and longitude look swapped.');
  else add('coords', 'Coordinates read correctly', 'pass', 'Valid WGS 84 latitude and longitude.');

  // Within the source's coverage
  if (!ctx.coverage || gp) add('coverage', 'Within source coverage', 'na', ctx.coverage ? 'Geometry is not usable.' : 'The source states no coverage area.');
  else { const inside = pts.filter((p) => inCov(p, ctx.coverage!)).length; add('coverage', 'Within source coverage', inside === pts.length ? 'pass' : inside ? 'warn' : 'fail', inside === pts.length ? 'Inside the area the source covers.' : inside ? 'Partly outside the area the source covers.' : 'Outside the area the source covers.'); }

  // Important attributes (owner is implied for the company's own records and named by public sources)
  const keys = Object.keys(f.details ?? {}).filter((k) => String(f.details[k] ?? '').trim());
  if (f.reference?.simplified) add('attributes', 'Important attributes', 'na', 'Simplified display line: attributes load at street level.');
  else {
    const missing = WANT.filter((w) => !keys.some((k) => w.re.test(k)) && !(w.label === 'owner / operator' && (f.reference || !f.thirdParty))).map((w) => w.label);
    if (!ABOVE_GROUND.has(f.layer) && f.geometry.kind !== 'polygon' && typeof f.depthM !== 'number' && !f.depthProfile?.length && !keys.some((k) => /depth|cover/i.test(k))) missing.push('depth');
    add('attributes', 'Important attributes', missing.length === 0 ? 'pass' : missing.length >= 3 ? 'fail' : 'warn', missing.length ? `Missing: ${missing.join(', ')}.` : 'Owner, size, material, install date and depth are present.');
  }

  // Outdated
  const dateText = f.dataDate ?? (f.reference?.updated && /^\d{4}(-\d{2})?/.test(f.reference.updated) ? f.reference.updated : undefined);
  const t = dateText ? Date.parse(dateText.length === 4 ? `${dateText}-01-01` : dateText.length === 7 ? `${dateText}-01` : dateText) : NaN;
  if (f.confidence === 'outdated') add('age', 'Up to date', 'fail', 'Marked outdated.');
  else if (Number.isFinite(t)) { const yrs = (now - t) / YEAR_MS; add('age', 'Up to date', yrs > stale ? 'warn' : 'pass', `Source data dated ${dateText} (${yrs < 1 ? 'under a year' : `${Math.floor(yrs)} year${Math.floor(yrs) === 1 ? '' : 's'}`} old)${yrs > stale ? `: older than ${stale} years` : ''}.`); }
  else add('age', 'Up to date', 'warn', 'No data date recorded.');

  // Other sources
  const c = comparisons;
  const conf = c.filter((x) => x.relation === 'conflicting'), match = c.filter((x) => x.relation === 'matching'), off = c.filter((x) => x.relation === 'offset');
  add('sources', 'Other sources', conf.length ? 'fail' : off.length ? 'warn' : match.length ? 'pass' : 'na',
    conf.length ? conf.map((x) => x.detail).join(' ') : off.length ? off.map((x) => x.detail).join(' ') : match.length ? match.map((x) => x.detail).join(' ') : 'No other loaded source has this kind of record here.');
  return { status, reasons, checks, comparisons };
}

/**
 * Ids of records whose position another loaded source disputes (same name or facility ID placed elsewhere).
 * Only pairs that involve at least one company record are compared, through a coarse grid, so the whole map
 * stays cheap to check.
 */
export function conflictingIds(features: GisFeature[]): Set<string> {
  const out = new Set<string>();
  const company = features.filter((f) => !f.reference && !geometryProblem(f.geometry));
  if (!company.length) return out;
  const CELL = 0.002; // about 200 m
  const grid = new Map<string, GisFeature[]>();
  const cells = (f: GisFeature) => { const ks = new Set<string>(); for (const [la, lo] of geometryPoints(f.geometry)) ks.add(`${Math.floor(la / CELL)}:${Math.floor(lo / CELL)}`); return ks; };
  const byKey = new Map<string, GisFeature[]>();
  for (const f of features) {
    if (geometryProblem(f.geometry) || f.reference?.simplified) continue;
    for (const k of cells(f)) { const a = grid.get(k); if (a) a.push(f); else grid.set(k, [f]); }
    for (const v of [normName(f.name), ...idValues(f)]) if (v) { const a = byKey.get(v); if (a) a.push(f); else byKey.set(v, [f]); }
  }
  for (const f of company) {
    const cand = new Set<GisFeature>();
    for (const k of cells(f)) { const [y, x] = k.split(':').map(Number); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const o of grid.get(`${y + dy}:${x + dx}`) ?? []) cand.add(o); }
    for (const v of [normName(f.name), ...idValues(f)]) for (const o of byKey.get(v) ?? []) cand.add(o);
    for (const c of compareSources(f, [...cand])) if (c.relation === 'conflicting') { out.add(f.id); out.add(c.other.id); }
  }
  return out;
}

/** Status for filtering and labels, using a precomputed conflictingIds set instead of a full comparison. */
export function quickStatus(f: GisFeature, conflicting?: Set<string>): VerificationStatus {
  const s = verificationStatus(f).status;
  return s !== 'verified' && conflicting?.has(f.id) ? 'conflicting' : s;
}
