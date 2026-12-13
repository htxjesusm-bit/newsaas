import { LAYER_BY_ID, isUtilityLayer } from './meta';
import { formatLength, geometryPoints, haversine, nearestPointOn, proximity } from './geo';
import { isLowConfidence } from './quality';
import type { GisFeature, LatLng, LayerId } from './types';

/**
 * Underground conflict screening. Compares planned excavation (bores, trenches, excavation areas and planned
 * conduit / fiber routes) with the infrastructure records loaded in the workspace.
 * A geometric intersection or proximity is NOT proof of a physical conflict: every result is a POTENTIAL conflict
 * that needs professional verification (811 locate, potholing).
 */
export type Severity = 'high' | 'medium' | 'low' | 'info';
export type ConflictKind = 'crossing' | 'proximity' | 'inside_area' | 'overlap' | 'incomplete' | 'unverified_area' | 'conflicting_records';

export interface ConflictSettings { highM: number; mediumM: number; lowM: number; unverifiedRadiusM: number }
export const DEFAULT_SETTINGS: ConflictSettings = { highM: 1.5, mediumM: 3, lowM: 7.6, unverifiedRadiusM: 30 };

export interface Conflict {
  id: string;
  kind: ConflictKind;
  severity: Severity;
  /** The planned work (or first record) involved. */
  design: GisFeature;
  /** The other record, when there is one. */
  other?: GisFeature;
  at: LatLng;
  distanceM?: number;
  title: string;
  /** Why the system flagged it, as facts. */
  reasons: string[];
  /** Suggested next investigation. */
  investigate: string[];
}

const EXCAVATION_LAYERS = new Set<LayerId>(['bore_path', 'trench', 'excavation', 'conduit', 'fiber_route', 'duct_bank']);
const rank: Record<Severity, number> = { high: 0, medium: 1, low: 2, info: 3 };
const bump = (s: Severity): Severity => (s === 'low' ? 'medium' : s === 'medium' ? 'high' : s);

/** Planned or in-progress excavation: proposed records, or company records whose construction is not done. */
export function isPlannedWork(f: GisFeature): boolean {
  if (!EXCAVATION_LAYERS.has(f.layer) || f.thirdParty || f.geometry.kind === 'point') return false;
  if (f.layer === 'conduit' || f.layer === 'fiber_route' || f.layer === 'duct_bank') {
    if (f.details?.Placement === 'Aerial') return false;
  }
  if (f.constructionStatus) return ['planned', 'scheduled', 'in_progress', 'on_hold', 'needs_review'].includes(f.constructionStatus);
  return f.confidence === 'proposed' || /plan|design|propos/i.test(f.status);
}

type BBox = [number, number, number, number];
const bbox = (pts: LatLng[], padM = 0): BBox => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [la, lo] of pts) { a = Math.min(a, la); b = Math.min(b, lo); c = Math.max(c, la); d = Math.max(d, lo); }
  const dLat = padM / 111_320, dLng = padM / (111_320 * Math.max(0.1, Math.cos(((a + c) / 2) * Math.PI / 180)));
  return [a - dLat, b - dLng, c + dLat, d + dLng];
};
const overlaps = (x: BBox, y: BBox) => x[0] <= y[2] && y[0] <= x[2] && x[1] <= y[3] && y[1] <= x[3];

function pointInRing(p: LatLng, ring: LatLng[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i], [yj, xj] = ring[j];
    if ((yi > p[0]) !== (yj > p[0]) && p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const describe = (f: GisFeature) => `${LAYER_BY_ID[f.layer]?.noun ?? 'Record'} ${f.name}`;

function trustFacts(u: GisFeature): string[] {
  const out: string[] = [];
  out.push(`${u.name}: position ${u.confidence.replace('_', ' ')}${u.quality ? `, ${u.quality.level}` : ', no quality level assigned'}. Source: ${u.source || 'not recorded'}.`);
  const acc = (u.evidence ?? []).map((e) => e.accuracyM).filter((x): x is number => typeof x === 'number');
  out.push(acc.length ? `Best stated horizontal accuracy: ±${Math.min(...acc)} m.` : 'No horizontal accuracy stated for this record.');
  if (typeof u.depthM !== 'number' && !(u.depthProfile?.length)) out.push('Depth not recorded.');
  return out;
}

export function analyzeConflicts(features: GisFeature[], s: ConflictSettings = DEFAULT_SETTINGS): Conflict[] {
  const out: Conflict[] = [];
  const designs = features.filter(isPlannedWork);
  const designIds = new Set(designs.map((d) => d.id));
  const others = designs.length ? features.filter((f) => !designIds.has(f.id) && f.layer !== 'boundary' && f.layer !== 'excavation' && (isUtilityLayer(f.layer) || f.layer !== 'aerial')) : [];
  const boxes = new Map(others.map((o) => [o.id, bbox(geometryPoints(o.geometry))]));

  for (const d of designs) {
    const dPts = d.geometry.kind === 'polygon' ? [...d.geometry.ring, d.geometry.ring[0]] : geometryPoints(d.geometry);
    const dBox = bbox(dPts, Math.max(s.lowM, s.unverifiedRadiusM));
    let nearbyRecords = 0;
    for (const o of others) {
      if (!overlaps(dBox, boxes.get(o.id)!)) continue;
      if (o.projectId && d.projectId && o.projectId === d.projectId && !isUtilityLayer(o.layer) && d.connectedTo.includes(o.name)) continue;
      const oPts = geometryPoints(o.geometry);
      const utility = isUtilityLayer(o.layer);
      if (d.geometry.kind === 'polygon') {
        const inside = oPts.some((p) => pointInRing(p, d.geometry.kind === 'polygon' ? d.geometry.ring : []));
        const { distanceM } = proximity(dPts, oPts);
        if (distanceM <= s.unverifiedRadiusM) nearbyRecords++;
        if (!inside && distanceM > s.lowM) continue;
        let sev: Severity = inside ? (utility ? 'high' : 'medium') : distanceM <= s.highM ? 'medium' : 'low';
        if (utility && isLowConfidence(o)) sev = bump(sev);
        const at = inside ? oPts.find((p) => pointInRing(p, (d.geometry as { ring: LatLng[] }).ring))! : nearestPointOn(oPts, dPts);
        out.push({
          id: `${d.id}|${o.id}`, kind: 'inside_area', severity: sev, design: d, other: o, at, distanceM: inside ? 0 : distanceM,
          title: inside ? `${describe(o)} is recorded inside ${describe(d)}` : `${describe(o)} is ${formatLength(distanceM)} from ${describe(d)}`,
          reasons: [inside ? 'Recorded geometry falls inside the excavation area.' : `Closest recorded separation ${formatLength(distanceM)} (threshold ${formatLength(s.lowM)}).`, ...trustFacts(o)],
          investigate: utility ? ['Request an 811 locate for the area.', 'Pothole (vacuum excavate) to expose the line before machine digging.'] : ['Confirm the position of the existing company asset in the field.'],
        });
        continue;
      }
      const { distanceM, crosses } = proximity(dPts, oPts);
      if (distanceM <= s.unverifiedRadiusM) nearbyRecords++;
      if (!crosses && distanceM > s.lowM) continue;
      let sev: Severity = crosses || distanceM <= s.highM ? 'high' : distanceM <= s.mediumM ? 'medium' : 'low';
      if (!utility) sev = sev === 'high' ? 'medium' : 'low';
      const low = utility && isLowConfidence(o);
      if (low && sev !== 'high') sev = bump(sev);
      const at = nearestPointOn(dPts, oPts);
      out.push({
        id: `${d.id}|${o.id}`, kind: crosses ? 'crossing' : utility ? 'proximity' : 'overlap', severity: sev, design: d, other: o, at, distanceM,
        title: crosses ? `${describe(d)} crosses ${describe(o)}` : `${describe(d)} passes ${formatLength(distanceM)} from ${describe(o)}`,
        reasons: [
          crosses ? 'The drawn lines intersect in plan view.' : `Closest recorded separation ${formatLength(distanceM)}. Bands: high ≤ ${formatLength(s.highM)}, medium ≤ ${formatLength(s.mediumM)}, low ≤ ${formatLength(s.lowM)}.`,
          ...trustFacts(o),
          ...(low ? ['Severity raised one level because the record is low confidence.'] : []),
          ...(utility ? [] : ['Both records are company infrastructure: check for overlap or required separation.']),
        ],
        investigate: utility
          ? [crosses ? 'Pothole at the crossing to expose the line and measure its depth.' : 'Request an 811 locate and confirm the marked position.', 'Record the result as a field capture so the record can be upgraded.']
          : ['Confirm the existing asset position and planned separation with the design engineer.'],
      });
      // Incomplete information on a record the work comes close to.
      if (utility && (typeof o.depthM !== 'number' && !(o.depthProfile?.length)) && (crosses || distanceM <= s.mediumM) && d.layer === 'bore_path') {
        out.push({
          id: `${d.id}|${o.id}|depth`, kind: 'incomplete', severity: 'medium', design: d, other: o, at, distanceM,
          title: `No depth on file for ${o.name} where ${d.name} passes`,
          reasons: ['Vertical separation for the bore cannot be checked without a recorded depth.', ...trustFacts(o)],
          investigate: ['Expose the line (QL-A) or obtain a depth from the owner before setting the bore profile.'],
        });
      }
    }
    if (nearbyRecords === 0 && d.layer !== 'conduit' && d.layer !== 'fiber_route') {
      out.push({
        id: `${d.id}|none`, kind: 'unverified_area', severity: 'info', design: d, at: dPts[Math.floor(dPts.length / 2)],
        title: `No utility records loaded within ${formatLength(s.unverifiedRadiusM)} of ${d.name}`,
        reasons: ['The workspace holds no records near this work. That does not mean the area is clear: records may simply be missing.'],
        investigate: ['Import the utility owners’ records for this area, and request an 811 locate before work.'],
      });
    }
  }

  // Conflicting records: the same asset ID recorded at different positions in the company's own records. Public
  // datasets are not checked: they split one named line into many segments, which is not a conflict to reconcile.
  const byName = new Map<string, GisFeature[]>();
  for (const f of features) {
    if (f.reference) continue;
    const k = `${f.layer}:${f.name.trim().toLowerCase()}`;
    const g = byName.get(k); if (g) g.push(f); else byName.set(k, [f]);
  }
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    for (let i = 1; i < group.length; i++) {
      const a = group[0], b = group[i];
      const ca = geometryPoints(a.geometry)[0], cb = geometryPoints(b.geometry)[0];
      const sep = haversine(ca, cb);
      if (sep < 1) continue;
      out.push({
        id: `${a.id}|${b.id}|dup`, kind: 'conflicting_records', severity: 'low', design: a, other: b, at: ca, distanceM: sep,
        title: `${a.name} is recorded twice, ${formatLength(sep)} apart`,
        reasons: [`Record 1 source: ${a.source || 'not recorded'}.`, `Record 2 source: ${b.source || 'not recorded'}.`],
        investigate: ['Confirm which position is correct in the field, then mark the other record outdated.'],
      });
    }
  }
  return out.sort((x, y) => rank[x.severity] - rank[y.severity] || (x.distanceM ?? 0) - (y.distanceM ?? 0));
}

export const SEVERITY_LABEL: Record<Severity, string> = { high: 'High', medium: 'Medium', low: 'Low', info: 'Info' };
export const KIND_LABEL: Record<ConflictKind, string> = {
  crossing: 'Potential crossing', proximity: 'Asset near planned excavation', inside_area: 'Asset in excavation area', overlap: 'Overlapping infrastructure',
  incomplete: 'Incomplete utility information', unverified_area: 'Unverified area', conflicting_records: 'Conflicting records',
};
