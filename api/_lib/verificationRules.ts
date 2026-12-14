/**
 * Verification status rules, shared by the app (map, filters, record panels) and the AI assistant, so both always
 * classify a record the same way. No imports: this file is used from the browser bundle and from server functions.
 *
 * Being present in a source, however official, is never physical verification. Only documented field evidence
 * (a person observing, surveying, locating with equipment or exposing the asset) makes a record VERIFIED.
 */
export type VerificationStatus = 'verified' | 'records_based' | 'not_field_verified' | 'estimated' | 'conflicting' | 'unknown';

export const VERIFICATION: Record<VerificationStatus, { label: string; tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral'; color: string; meaning: string }> = {
  verified: { label: 'Verified', tone: 'success', color: '#15803d', meaning: 'Supported by documented physical verification in the field (seen, surveyed, located with equipment or exposed).' },
  records_based: { label: 'Records-based', tone: 'info', color: '#2563eb', meaning: 'Found in an identifiable source record. Not field verified.' },
  not_field_verified: { label: 'Not field verified', tone: 'warning', color: '#d97706', meaning: 'Has a source, but no identifiable source record and no documented field verification.' },
  estimated: { label: 'Estimated', tone: 'warning', color: '#ea580c', meaning: 'Approximate position from indirect information (small-scale, community or inferred data). Not field verified.' },
  conflicting: { label: 'Conflicting', tone: 'danger', color: '#dc2626', meaning: 'Sources disagree about this record. Not field verified.' },
  unknown: { label: 'Unknown', tone: 'neutral', color: '#71717a', meaning: 'Not enough information to say what the position rests on.' },
};
export const VERIFICATION_ORDER: VerificationStatus[] = ['verified', 'records_based', 'not_field_verified', 'estimated', 'conflicting', 'unknown'];

/** Evidence kinds that come from a person physically checking the asset. Documents and inference never qualify. */
export const FIELD_EVIDENCE = ['observed', 'surveyed', 'geophysical', 'exposed'] as const;
const isField = (k: string) => (FIELD_EVIDENCE as readonly string[]).includes(k);

/** Source attributes that identify the original record. */
export const ID_KEYS = /^(objectid|object id|fid|facilityid|facility id|facility_id|globalid|global id|gid|assetid|asset id|asset_id|id|record id|source id|source_id|uniqueid|unitid|feature id)$/i;
export function recordIdFromDetails(details: Record<string, unknown> | undefined): string | null {
  for (const [k, v] of Object.entries(details ?? {})) if (ID_KEYS.test(k.trim()) && String(v ?? '').trim()) return `${k}: ${v}`;
  return null;
}

export interface StatusInput {
  confidence?: string;
  constructionStatus?: string;
  evidence?: { kind: string; method?: string; at?: string }[];
  collectionMethod?: string;
  details?: Record<string, unknown>;
  source?: string;
  /** Public reference records: the source class and publisher. */
  publicClass?: string;
  publicProvider?: string;
  retrievedAt?: string;
  recordId?: string | null;
  /** Why the geometry is unusable, or null. */
  geometryProblem?: string | null;
  qualityLevel?: string;
  /** False when the assigned quality level is not supported by the evidence. */
  qualityMet?: boolean;
}

const RANK = ['observed', 'surveyed', 'geophysical', 'exposed'];

/** Status and reasons. `conflicts`: descriptions of other sources that place the same record elsewhere. */
export function statusFrom(i: StatusInput, conflicts: string[] = []): { status: VerificationStatus; reasons: string[] } {
  const ev = Array.isArray(i.evidence) ? i.evidence : [];
  const field = ev.filter((e) => isField(e.kind));
  const reasons: string[] = [];
  const rid = i.recordId ?? recordIdFromDetails(i.details);
  if (field.length && !i.publicClass && !i.geometryProblem && i.confidence !== 'outdated') {
    const best = [...field].sort((a, b) => RANK.indexOf(b.kind) - RANK.indexOf(a.kind))[0];
    reasons.push(`Field evidence on file: ${field.length} entr${field.length === 1 ? 'y' : 'ies'}, strongest “${best.kind}”${best.method ? ` (${best.method}${best.at ? `, ${String(best.at).slice(0, 10)}` : ''})` : ''}.`);
    if (i.qualityLevel && i.qualityMet === false) reasons.push(`The assigned ${i.qualityLevel} is not supported by the evidence on file.`);
    for (const c of conflicts) reasons.push(`Another source disagrees: ${c} The field evidence takes precedence; check which record is out of date.`);
    return { status: 'verified', reasons };
  }
  if (i.confidence === 'field_verified' || i.constructionStatus === 'field_verified') reasons.push('Marked field verified, but no field evidence (observation, survey, locate or exposure) is documented, so it is not counted as verified.');
  if (field.length && i.confidence === 'outdated') reasons.push('Field evidence exists but the record is marked outdated.');
  if (conflicts.length) return { status: 'conflicting', reasons: [...reasons, ...conflicts] };
  if (i.geometryProblem) return { status: 'unknown', reasons: [...reasons, `Geometry problem: ${i.geometryProblem}.`] };
  const onlyInferred = ev.length > 0 && ev.every((e) => e.kind === 'inferred');
  if (i.confidence === 'estimated' || onlyInferred || i.publicClass === 'community' || i.publicClass === 'regional_dataset') {
    reasons.push(i.publicClass ? `${i.publicProvider ?? 'This source'} is ${i.publicClass === 'community' ? 'community-mapped' : i.publicClass === 'regional_dataset' ? 'small-scale regional' : 'approximate'} data: positions are approximate.` : onlyInferred ? 'Position is inferred only.' : 'Position status is Estimated.');
    return { status: 'estimated', reasons };
  }
  if (i.confidence === 'unknown' || (!String(i.source ?? '').trim() && !i.publicClass)) return { status: 'unknown', reasons: [...reasons, i.confidence === 'unknown' ? 'Position status is Unknown.' : 'No source recorded.'] };
  const identifiable = !!i.publicClass || !!rid || ev.some((e) => e.kind === 'documented') || ['asbuilt', 'owner_record', 'public_dataset', 'gnss_survey'].includes(i.collectionMethod ?? '');
  if (identifiable && i.confidence !== 'proposed') {
    reasons.push(i.publicClass ? `${i.publicClass === 'company_gis' ? 'Record in' : 'Published record from'} ${i.publicProvider ?? 'a public source'}${rid ? ` (record ${rid})` : ''}${i.retrievedAt ? `, retrieved ${i.retrievedAt.slice(0, 10)}` : ''}.` : `Source: ${i.source}${rid ? ` (record ${rid})` : ''}.`);
    reasons.push('No documented field verification.');
    return { status: 'records_based', reasons };
  }
  reasons.push(i.confidence === 'proposed' ? 'Proposed / design position, not a record of something built.' : `Source “${i.source}” is named, but no source record ID, record document or record collection method is kept.`);
  reasons.push('No documented field verification.');
  return { status: 'not_field_verified', reasons };
}
