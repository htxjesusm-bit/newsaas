import { LAYER_BY_ID } from './meta';
import type { Evidence, FieldCapture, GisFeature } from './types';

/**
 * What approving a field capture does. Nothing here runs without a reviewer's approval, and nothing marks work
 * complete unless the crew reported that status and the reviewer approved it.
 */
export interface ApprovalEffect {
  /** Changes to the linked record. */
  patch?: Partial<GisFeature>;
  /** A new record created from the capture (asset located, utility discovered). */
  create?: Omit<GisFeature, 'id' | 'companyId' | 'history'>;
  note: string;
  /** Human summary shown before approving. */
  summary: string[];
}

const day = (iso: string) => iso.slice(0, 10);

export function approvalEffect(c: FieldCapture, feature: GisFeature | undefined, reviewer: string, nowIso: string): ApprovalEffect {
  const src = `Field capture by ${c.by} on ${day(c.at)}${typeof c.accuracyM === 'number' ? ` (GPS ±${Math.round(c.accuracyM * 10) / 10} m)` : c.positionSource === 'map_pick' ? ' (position picked on map)' : ''}, approved by ${reviewer}`;
  const ev = (kind: Evidence['kind'], method: string, extra: Partial<Evidence> = {}): Evidence => ({ id: `ev-${c.id}`, kind, at: c.at, by: c.by, method, captureId: c.id, accuracyM: c.positionSource === 'device_gps' ? c.accuracyM : undefined, ...extra });
  const summary: string[] = [];

  if ((c.type === 'asset' || c.type === 'discovery') && c.position) {
    const layer = c.assetLayer ?? (c.type === 'discovery' ? 'utility' : 'osp_other');
    const def = LAYER_BY_ID[layer];
    const discovery = c.type === 'discovery';
    summary.push(`Creates a new ${def.noun.toLowerCase()} record at the captured position.`, discovery ? 'Recorded as physically seen in the field (exposed). Owner and quality level still need confirmation.' : 'Recorded as observed in the field.');
    return {
      note: `${discovery ? 'Unexpected utility discovery' : 'Asset location'} approved from field capture.`, summary,
      create: {
        projectId: c.projectId, layer, name: c.assetName?.trim() || `${def.prefix}-FLD-${c.id.slice(-5).toUpperCase()}`, label: discovery ? `Discovered ${def.noun.toLowerCase()}` : def.noun,
        confidence: 'field_verified', source: src, status: discovery ? 'Discovered in field; owner unconfirmed' : 'Located in field',
        geometry: { kind: 'point', at: c.position }, details: c.note ? { 'Field note': c.note.slice(0, 500) } : {}, connectedTo: [], documents: [],
        thirdParty: def.thirdParty || undefined, needsVerification: discovery || undefined, lastVerified: nowIso, createdAt: nowIso,
        depthM: c.depthM, depthSource: typeof c.depthM === 'number' ? 'measured' : undefined,
        evidence: [ev(discovery ? 'exposed' : 'observed', discovery ? 'Seen during excavation (field capture)' : 'Located by crew (field capture)', { depthM: c.depthM })],
      },
    };
  }
  if (!feature) return { note: 'Field capture approved (no linked record).', summary: ['Marks the capture approved. No map record changes.'] };

  const patch: Partial<GisFeature> = {};
  const evidence = [...(feature.evidence ?? [])];
  if (c.type === 'progress' || c.type === 'asbuilt') {
    if (c.reportedStatus) { patch.constructionStatus = c.reportedStatus; summary.push(`Sets construction status to “${c.reportedStatus.replace('_', ' ')}”, as reported by ${c.by}.`); }
    if (c.path && c.path.length > 1) {
      patch.actual = c.type === 'asbuilt' || !feature.actual ? c.path : [...feature.actual, ...c.path];
      summary.push(c.type === 'asbuilt' ? `Replaces the as-built path with the ${c.path.length}-point path recorded in the field.` : `Adds ${c.path.length} recorded points to the as-built path.`);
    }
  }
  if (typeof c.depthM === 'number') {
    const kind: Evidence['kind'] = c.depthMethod === 'exposed' ? 'exposed' : c.depthMethod === 'locator' ? 'geophysical' : 'observed';
    evidence.push(ev(kind, c.depthMethod === 'exposed' ? 'Depth measured at exposure (field capture)' : c.depthMethod === 'locator' ? 'Depth estimate from locator (field capture)' : 'Depth by probe (field capture)', { depthM: c.depthM }));
    if (feature.geometry.kind === 'point') { patch.depthM = c.depthM; patch.depthSource = 'measured'; }
    summary.push(`Adds a ${kind} evidence entry with depth ${c.depthM.toFixed(2)} m. The quality level is not changed automatically.`);
  }
  if (c.type === 'gps' && c.position) { evidence.push(ev('observed', 'Position observed by crew (field capture)')); summary.push('Adds an observed-position evidence entry.'); }
  if (c.type === 'damage') {
    patch.needsVerification = true;
    if (!feature.thirdParty) patch.constructionStatus = 'needs_review';
    summary.push('Marks the record for verification' + (feature.thirdParty ? '.' : ' and sets construction status to “Needs review”.'));
  }
  if (evidence.length !== (feature.evidence ?? []).length) patch.evidence = evidence;
  if (!summary.length) summary.push('Links the approved capture to the record history.');
  return { patch, note: `Field capture approved (${c.type}${c.note ? `: ${c.note.slice(0, 120)}` : ''}).`, summary };
}
