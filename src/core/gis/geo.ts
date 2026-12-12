import type { Geometry, GisFeature, LatLng } from './types';

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversine(a: LatLng, b: LatLng): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const pathLengthM = (p: LatLng[]) => p.slice(1).reduce((s, pt, i) => s + haversine(p[i], pt), 0);

type XY = [number, number];
/** Local equirectangular projection (meters) around a reference latitude. Fine at project scale. */
function project(p: LatLng, lat0: number): XY {
  return [rad(p[1]) * R * Math.cos(rad(lat0)), rad(p[0]) * R];
}

export function polygonAreaM2(ring: LatLng[]): number {
  if (ring.length < 3) return 0;
  const lat0 = ring[0][0];
  const xy = ring.map((p) => project(p, lat0));
  let s = 0;
  for (let i = 0; i < xy.length; i++) {
    const [x1, y1] = xy[i];
    const [x2, y2] = xy[(i + 1) % xy.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

function distPointSeg(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function segsIntersect(a: XY, b: XY, c: XY, d: XY): boolean {
  const o = (p: XY, q: XY, r: XY) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

export interface Proximity { distanceM: number; crosses: boolean }

/** Minimum separation between two polylines (or a point as a one-vertex polyline). */
export function proximity(a: LatLng[], b: LatLng[]): Proximity {
  const lat0 = a[0][0];
  const A = a.map((p) => project(p, lat0));
  const B = b.map((p) => project(p, lat0));
  let min = Infinity;
  let crosses = false;
  const segs = (P: XY[]): [XY, XY][] => (P.length === 1 ? [[P[0], P[0]]] : P.slice(1).map((q, i): [XY, XY] => [P[i], q]));
  for (const [a1, a2] of segs(A)) {
    for (const [b1, b2] of segs(B)) {
      if (a1 !== a2 && b1 !== b2 && segsIntersect(a1, a2, b1, b2)) crosses = true;
      min = Math.min(min, distPointSeg(a1, b1, b2), distPointSeg(a2, b1, b2), distPointSeg(b1, a1, a2), distPointSeg(b2, a1, a2));
    }
  }
  return { distanceM: crosses ? 0 : min, crosses };
}

export const geometryPoints = (g: Geometry): LatLng[] => (g.kind === 'point' ? [g.at] : g.kind === 'line' ? g.path : g.ring);

export const centerOf = (g: Geometry): LatLng => {
  const pts = geometryPoints(g);
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
};

export const M_TO_FT = 3.280839895;
export function formatLength(m: number): string {
  const ft = m * M_TO_FT;
  return ft >= 5280 ? `${(ft / 5280).toFixed(2)} mi (${(m / 1000).toFixed(2)} km)` : `${Math.round(ft).toLocaleString()} ft (${Math.round(m).toLocaleString()} m)`;
}
export function formatArea(m2: number): string {
  const ac = m2 / 4046.8564224;
  return `${ac.toFixed(2)} ac (${Math.round(m2 * 10.7639104).toLocaleString()} sq ft)`;
}

export interface PlannedActual { plannedM: number; actualM: number; completionPct: number; maxOffsetM: number }

export function plannedVsActual(f: GisFeature): PlannedActual | null {
  if (f.geometry.kind !== 'line' || !f.actual || f.actual.length < 2) return null;
  const plannedM = pathLengthM(f.geometry.path);
  const actualM = pathLengthM(f.actual);
  const lat0 = f.geometry.path[0][0];
  const P = f.geometry.path.map((p) => project(p, lat0));
  const maxOffsetM = Math.max(...f.actual.map((pt) => {
    const q = project(pt, lat0);
    return Math.min(...P.slice(1).map((b, i) => distPointSeg(q, P[i], b)));
  }));
  return { plannedM, actualM, completionPct: plannedM ? Math.min(100, Math.round((actualM / plannedM) * 100)) : 0, maxOffsetM };
}

export type ConflictLevel = 'high' | 'medium' | 'low';
export interface Conflict {
  id: string;
  level: ConflictLevel;
  design: GisFeature;
  utility: GisFeature;
  distanceM: number;
  crosses: boolean;
}

const DESIGN_LAYERS = new Set(['bore_path', 'trench', 'conduit', 'fiber_route']);

/**
 * Screens company designs against *recorded* third-party utility geometry.
 * Thresholds are screening aids only. Absence of a warning never means an area is clear.
 */
export function findConflicts(features: GisFeature[]): Conflict[] {
  const designs = features.filter((f) => DESIGN_LAYERS.has(f.layer) && f.geometry.kind === 'line' && (f.confidence === 'proposed' || /plan|design/i.test(f.status)));
  const utils = features.filter((f) => f.layer === 'utility' && f.geometry.kind !== 'polygon');
  const out: Conflict[] = [];
  for (const d of designs) {
    for (const u of utils) {
      const { distanceM, crosses } = proximity(geometryPoints(d.geometry), geometryPoints(u.geometry));
      const level: ConflictLevel | null = crosses || distanceM <= 1.5 ? 'high' : distanceM <= 3 ? 'medium' : distanceM <= 7.6 ? 'low' : null;
      if (level) out.push({ id: `${d.id}|${u.id}`, level, design: d, utility: u, distanceM, crosses });
    }
  }
  const rank = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level] || a.distanceM - b.distanceM);
}

export function explainConflict(c: Conflict, projectName?: string): string {
  const u = c.utility;
  const where = c.crosses ? 'crosses' : `passes ${formatLength(c.distanceM)} from`;
  const trust = u.confidence === 'field_verified' ? 'Position was field verified.' :
    `Position confidence is ${u.confidence.replace('_', ' ')}, so the true location may differ from what is drawn.`;
  return `Recorded ${u.label.toLowerCase()} ${u.name} ${where} ${c.design.label.toLowerCase()} ${c.design.name}${projectName ? ` (${projectName})` : ''}. ${trust} Request a locate and verify (for example by potholing) before excavation.`;
}

/** Point on a design line closest to a utility, used to place a warning marker. */
export function nearestPointOn(design: LatLng[], other: LatLng[]): LatLng {
  const dense: LatLng[] = [];
  for (let i = 0; i < design.length - 1; i++) {
    const steps = Math.max(1, Math.ceil(haversine(design[i], design[i + 1]) / 3));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      dense.push([design[i][0] + (design[i + 1][0] - design[i][0]) * t, design[i][1] + (design[i + 1][1] - design[i][1]) * t]);
    }
  }
  dense.push(design[design.length - 1]);
  let best = dense[0], min = Infinity;
  for (const p of dense) {
    const d = proximity([p], other).distanceM;
    if (d < min) { min = d; best = p; }
  }
  return best;
}
