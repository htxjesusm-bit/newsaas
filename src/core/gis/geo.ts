import type { Geometry, GisFeature, LatLng } from './types';

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;

/**
 * Ground distance in meters on the WGS 84 ellipsoid (Vincenty inverse; same as QGIS ellipsoidal measuring to
 * well under a millimeter). Falls back to the great-circle distance in the rare case it does not converge.
 */
export function haversine(a: LatLng, b: LatLng): number {
  if (a[0] === b[0] && a[1] === b[1]) return 0;
  const f = 1 / 298.257223563, A = 6378137, B = A * (1 - f);
  const L = rad(b[1] - a[1]);
  const U1 = Math.atan((1 - f) * Math.tan(rad(a[0]))), U2 = Math.atan((1 - f) * Math.tan(rad(b[0])));
  const sU1 = Math.sin(U1), cU1 = Math.cos(U1), sU2 = Math.sin(U2), cU2 = Math.cos(U2);
  let lambda = L, prev = 0, iter = 0, sinS = 0, cosS = 0, sigma = 0, cos2A = 0, cos2Sm = 0;
  do {
    const sL = Math.sin(lambda), cL = Math.cos(lambda);
    sinS = Math.sqrt((cU2 * sL) ** 2 + (cU1 * sU2 - sU1 * cU2 * cL) ** 2);
    if (sinS === 0) return 0;
    cosS = sU1 * sU2 + cU1 * cU2 * cL;
    sigma = Math.atan2(sinS, cosS);
    const sinA = (cU1 * cU2 * sL) / sinS;
    cos2A = 1 - sinA * sinA;
    cos2Sm = cos2A ? cosS - (2 * sU1 * sU2) / cos2A : 0;
    const C = (f / 16) * cos2A * (4 + f * (4 - 3 * cos2A));
    prev = lambda;
    lambda = L + (1 - C) * f * sinA * (sigma + C * sinS * (cos2Sm + C * cosS * (-1 + 2 * cos2Sm * cos2Sm)));
  } while (Math.abs(lambda - prev) > 1e-12 && ++iter < 200);
  if (iter >= 200) return greatCircle(a, b);
  const u2 = (cos2A * (A * A - B * B)) / (B * B);
  const k = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const Aa = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const dS = k * sinS * (cos2Sm + (k / 4) * (cosS * (-1 + 2 * cos2Sm * cos2Sm) - (k / 6) * cos2Sm * (-3 + 4 * sinS * sinS) * (-3 + 4 * cos2Sm * cos2Sm)));
  return B * Aa * (sigma - dS);
}
function greatCircle(a: LatLng, b: LatLng): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const pathLengthM = (p: LatLng[]) => p.slice(1).reduce((s, pt, i) => s + haversine(p[i], pt), 0);

type XY = [number, number];
/** Local metric projection on the WGS 84 ellipsoid around a reference latitude. Fine at project scale. */
function project(p: LatLng, lat0: number): XY {
  const s2 = Math.sin(rad(lat0)) ** 2, w = Math.sqrt(1 - 0.00669437999014 * s2);
  return [rad(p[1]) * (6378137 / w) * Math.cos(rad(lat0)), rad(p[0]) * ((6378137 * (1 - 0.00669437999014)) / (w * w * w))];
}

export function polygonAreaM2(ring: LatLng[]): number {
  if (ring.length < 3) return 0;
  const lat0 = ring.reduce((t, p) => t + p[0], 0) / ring.length;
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

type P2 = [number, number];
const toXY = (p: LatLng, lat0: number): P2 => [((p[1] * Math.PI) / 180) * R * Math.cos((lat0 * Math.PI) / 180), ((p[0] * Math.PI) / 180) * R];

/** Distance along a path (station, meters) of the point on the path closest to p, and the offset from the path. */
export function stationOf(path: LatLng[], p: LatLng): { stationM: number; offsetM: number } {
  const lat0 = path[0][0];
  const q = toXY(p, lat0);
  let best = { stationM: 0, offsetM: Infinity }, run = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = toXY(path[i], lat0), b = toXY(path[i + 1], lat0);
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (len * len)));
    const off = Math.hypot(q[0] - (a[0] + t * dx), q[1] - (a[1] + t * dy));
    if (off < best.offsetM) best = { stationM: run + t * len, offsetM: off };
    run += len;
  }
  return best;
}

/** Plan-view crossing points of two polylines. */
export function crossings(a: LatLng[], b: LatLng[]): LatLng[] {
  const out: LatLng[] = [];
  for (let i = 0; i < a.length - 1; i++) for (let j = 0; j < b.length - 1; j++) {
    const [p1, p2, p3, p4] = [a[i], a[i + 1], b[j], b[j + 1]];
    const rx = p2[1] - p1[1], ry = p2[0] - p1[0], sx = p4[1] - p3[1], sy = p4[0] - p3[0];
    const d = rx * sy - ry * sx;
    if (d === 0) continue;
    const qx = p3[1] - p1[1], qy = p3[0] - p1[0];
    const t = (qx * sy - qy * sx) / d, u = (qx * ry - qy * rx) / d;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push([p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])]);
  }
  return out;
}

/**
 * Why a stored geometry cannot be drawn, or null when it is drawable. Catches missing or non-numeric
 * coordinates, values outside WGS 84 (often projected X/Y saved without reprojection), swapped
 * latitude/longitude, and lines or areas without enough points.
 */
export function geometryProblem(g: Geometry | undefined | null): string | null {
  if (!g || typeof g !== 'object') return 'No geometry stored.';
  const pts: unknown = g.kind === 'point' ? [g.at] : g.kind === 'line' ? g.path : g.kind === 'polygon' ? g.ring : null;
  if (!Array.isArray(pts)) return 'Unknown geometry type.';
  const min = g.kind === 'point' ? 1 : g.kind === 'line' ? 2 : 3;
  if (pts.length < min) return g.kind === 'line' ? 'A line needs at least 2 points.' : g.kind === 'polygon' ? 'An area needs at least 3 points.' : 'No position stored.';
  for (const p of pts) {
    if (!Array.isArray(p) || p.length < 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return 'Missing or non-numeric coordinates.';
    const [lat, lng] = p as LatLng;
    if (Math.abs(lat) > 90 && Math.abs(lng) <= 90 && Math.abs(lat) <= 180) return 'Latitude and longitude appear swapped.';
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return 'Coordinates are not WGS 84 latitude/longitude (projected values saved without conversion?).';
  }
  if (g.kind !== 'point' && pathLengthM(pts as LatLng[]) === 0) return 'All points are identical.';
  return null;
}
