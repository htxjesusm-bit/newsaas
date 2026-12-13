import { CONFIDENCE, EVIDENCE, QUALITY, QUALITY_ORDER } from './meta';
import type { Evidence, GisFeature, QualityLevel } from './types';

/**
 * ASCE 38-22 quality levels are assigned by people, from evidence. This module never assigns a level: it checks
 * whether the recorded evidence meets a level's minimum requirements, and explains a record's standing.
 */
export interface QualityCheck { level: QualityLevel; met: boolean; missing: string[] }

const has = (ev: Evidence[], ...kinds: Evidence['kind'][]) => ev.some((e) => kinds.includes(e.kind));

export function checkQuality(level: QualityLevel, evidence: Evidence[] = []): QualityCheck {
  const missing: string[] = [];
  if (level === 'QL-D') {
    if (!has(evidence, 'documented', 'inferred', 'observed', 'surveyed', 'geophysical', 'exposed')) missing.push('a documented record or recorded recollection');
  } else if (level === 'QL-C') {
    if (!has(evidence, 'observed', 'surveyed')) missing.push('surveyed or observed surface features');
    if (!has(evidence, 'documented')) missing.push('a record to correlate the surface features with');
  } else if (level === 'QL-B') {
    if (!has(evidence, 'geophysical', 'exposed')) missing.push('geophysical designation (locator or GPR)');
  } else {
    const exp = evidence.filter((e) => e.kind === 'exposed');
    if (exp.length === 0) missing.push('physical exposure (for example vacuum excavation)');
    else {
      if (!exp.some((e) => typeof e.depthM === 'number')) missing.push('a measured depth at the exposure');
      if (!exp.some((e) => typeof e.accuracyM === 'number')) missing.push('the horizontal accuracy of the exposure position');
    }
  }
  return { level, met: missing.length === 0, missing };
}

/** Highest level the evidence meets. A suggestion for the reviewer, never stored automatically. */
export function highestSupported(evidence: Evidence[] = []): QualityLevel | null {
  let best: QualityLevel | null = null;
  for (const l of QUALITY_ORDER) if (checkQuality(l, evidence).met) best = l;
  return best;
}

export type TrustTier = 'unverified' | 'documented' | 'observed' | 'surveyed' | 'geophysical' | 'exposed';

/** The strongest kind of evidence on file, or unverified. */
export function strongestEvidence(f: GisFeature): TrustTier {
  const order: TrustTier[] = ['documented', 'observed', 'surveyed', 'geophysical', 'exposed'];
  let best: TrustTier = 'unverified';
  for (const e of f.evidence ?? []) if (e.kind !== 'inferred' && order.indexOf(e.kind as TrustTier) > order.indexOf(best as TrustTier)) best = e.kind as TrustTier;
  return best;
}

/** Plain-language reasons for a record's standing: what is on file and what is not. */
export function explainConfidence(f: GisFeature): string[] {
  const out: string[] = [];
  const ev = f.evidence ?? [];
  out.push(`Position status: ${CONFIDENCE[f.confidence].label}. ${CONFIDENCE[f.confidence].meaning}`);
  out.push(f.source ? `Source: ${f.source}.` : 'No source recorded.');
  if (f.quality) {
    const chk = checkQuality(f.quality.level, ev);
    out.push(`${QUALITY[f.quality.level].label} assigned by ${f.quality.by}: ${f.quality.basis}`);
    if (!chk.met) out.push(`The evidence on file no longer meets ${f.quality.level}: missing ${chk.missing.join(' and ')}.`);
  } else {
    out.push('No ASCE 38-22 quality level assigned.');
  }
  if (ev.length === 0) out.push('No evidence entries on file: treat as unverified.');
  else for (const e of ev) out.push(`${EVIDENCE[e.kind].label} on ${e.at.slice(0, 10)} by ${e.by}: ${e.method}${typeof e.accuracyM === 'number' ? `, ±${e.accuracyM} m` : ''}${typeof e.depthM === 'number' ? `, depth ${e.depthM} m` : ''}.`);
  if (typeof f.depthM !== 'number' && !(f.depthProfile?.length)) out.push('No depth on file.');
  if (f.confidence === 'outdated') out.push('Marked outdated: the record may no longer match the ground.');
  return out;
}

/** True when a record should count as low confidence for filtering and conflict screening. */
export function isLowConfidence(f: GisFeature): boolean {
  if (f.quality && !checkQuality(f.quality.level, f.evidence).met) return true;
  if (f.quality && (f.quality.level === 'QL-A' || f.quality.level === 'QL-B') && checkQuality(f.quality.level, f.evidence).met) return false;
  return ['estimated', 'outdated', 'unknown'].includes(f.confidence) || (!f.quality && strongestEvidence(f) === 'unverified' && f.confidence !== 'field_verified');
}
