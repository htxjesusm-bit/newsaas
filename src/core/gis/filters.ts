import { LAYER_BY_ID } from './meta';
import { isLowConfidence } from './quality';
import { quickStatus, type VerificationStatus } from './verification';
import type { Conflict, Severity } from './conflicts';
import type { ConstructionStatus, FieldCapture, GisFeature, LayerId, QualityLevel } from './types';

/** Map filters. Empty arrays mean "no filter on this attribute". */
export interface MapFilters {
  categories: string[];
  statuses: (ConstructionStatus | 'none')[];
  quality: (QualityLevel | 'none')[];
  lowConfidenceOnly: boolean;
  verification: ('verified' | 'unverified' | 'needs_verification')[];
  /** Verification status (Verified, Records-based, ...). Optional: views saved before it existed lack it. */
  vstatus?: VerificationStatus[];
  sources: string[];
  /** Where records come from: the company's own, or a class of public reference source. */
  origins: string[];
  crews: string[];
  /** ISO dates (inclusive) on the record's latest activity. */
  from?: string;
  to?: string;
  severity: Severity[];
  captureReview: ('pending' | 'approved' | 'rejected')[];
}

export const EMPTY_FILTERS: MapFilters = {
  categories: [], statuses: [], quality: [], lowConfidenceOnly: false, verification: [], vstatus: [], sources: [], origins: [], crews: [], severity: [], captureReview: [],
};

export const activeFilterCount = (f: MapFilters) =>
  [f.categories, f.statuses, f.quality, f.verification, f.vstatus ?? [], f.sources, f.origins ?? [], f.crews, f.severity, f.captureReview].filter((x) => x.length).length +
  (f.lowConfidenceOnly ? 1 : 0) + (f.from || f.to ? 1 : 0);

/** Latest activity date on a record: its newest history entry, verification or evidence. */
export function lastActivity(f: GisFeature): string {
  const dates = [f.createdAt, f.lastVerified, ...f.history.map((h) => h.at), ...(f.evidence ?? []).map((e) => e.at)].filter(Boolean) as string[];
  return dates.sort().at(-1) ?? '';
}

export const sourceKey = (s: string) => (s || 'Not recorded').split(/[.(;]/)[0].trim().slice(0, 60) || 'Not recorded';

/** `conflicting`: ids from conflictingIds(), so the Conflicting status can be filtered without comparing every record. */
export function matchFeature(f: GisFeature, x: MapFilters, conflicting?: Set<string>): boolean {
  if (x.categories.length && !x.categories.includes(LAYER_BY_ID[f.layer]?.category)) return false;
  if (x.statuses.length && !x.statuses.includes(f.constructionStatus ?? 'none')) return false;
  if (x.quality.length && !x.quality.includes(f.quality?.level ?? 'none')) return false;
  if (x.lowConfidenceOnly && !isLowConfidence(f)) return false;
  if (x.verification.length) {
    const v = f.needsVerification ? 'needs_verification' : f.confidence === 'field_verified' || f.constructionStatus === 'field_verified' ? 'verified' : 'unverified';
    if (!x.verification.includes(v)) return false;
  }
  if (x.vstatus?.length && !x.vstatus.includes(quickStatus(f, conflicting))) return false;
  if (x.sources.length && !x.sources.includes(sourceKey(f.source))) return false;
  if (x.origins?.length && !x.origins.includes(recordOrigin(f))) return false;
  if (x.crews.length && !x.crews.includes(f.crewId ?? '')) return false;
  if (x.from || x.to) {
    const d = lastActivity(f).slice(0, 10);
    if (!d || (x.from && d < x.from) || (x.to && d > x.to)) return false;
  }
  return true;
}

export function matchCapture(c: FieldCapture, x: MapFilters): boolean {
  if (x.categories.length && !x.categories.includes('field')) return false;
  if (x.captureReview.length && !x.captureReview.includes(c.review ?? 'pending')) return false;
  if (x.from && c.at.slice(0, 10) < x.from) return false;
  if (x.to && c.at.slice(0, 10) > x.to) return false;
  return true;
}

export const matchConflict = (c: Conflict, x: MapFilters) => !x.severity.length || x.severity.includes(c.severity);

/** Distinct values present in the data, for building filter choices. */
export function filterChoices(features: GisFeature[]) {
  const sources = new Map<string, number>();
  const crews = new Set<string>();
  const layers = new Set<LayerId>();
  for (const f of features) {
    const k = sourceKey(f.source);
    sources.set(k, (sources.get(k) ?? 0) + 1);
    if (f.crewId) crews.add(f.crewId);
    layers.add(f.layer);
  }
  return { sources: [...sources.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ k, n })), crews: [...crews], layers };
}

/**
 * Where a record comes from, for filtering and labels: a class of public source, or for company records whether it
 * is field verified, from as-built drawings, provided by the customer / utility owner, inferred, or other company data.
 */
export function recordOrigin(f: GisFeature): string {
  if (f.reference) return f.reference.class;
  if (f.confidence === 'field_verified') return 'field_verified';
  if (f.collectionMethod === 'asbuilt') return 'asbuilt';
  if (f.collectionMethod === 'owner_record') return 'customer';
  if (f.evidence?.some((e) => e.kind === 'inferred') && !f.evidence.some((e) => e.kind !== 'inferred')) return 'inferred';
  return 'company';
}
