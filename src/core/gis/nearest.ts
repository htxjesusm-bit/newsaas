import type { GisFeature, LatLng } from './types';
import { haversine } from './geo';
import { utilityKindOf, type UtilityKind } from './utilityKind';

/** What a property is asked about: each service, and the record kinds that answer for it. */
export const SERVICES = [
  { id: 'water', label: 'Water', kinds: ['water'] },
  { id: 'sewer', label: 'Sewer', kinds: ['sewer'] },
  { id: 'storm', label: 'Storm drain', kinds: ['storm'] },
  { id: 'gas', label: 'Gas', kinds: ['gas'] },
  { id: 'electric', label: 'Electric', kinds: ['electric'] },
  { id: 'telecom', label: 'Fiber and telecom', kinds: ['fiber_ug', 'fiber_aerial', 'conduit'] },
] as const satisfies { id: string; label: string; kinds: UtilityKind[] }[];
export type ServiceId = (typeof SERVICES)[number]['id'];
export interface Nearest { service: ServiceId; feature: GisFeature; distanceM: number; from: LatLng; to: LatLng }

/** How far from a property a record is still listed (about 500 ft). */
export const SEARCH_M = 152.4;

type XY = [number, number];
const closestOnSeg = (p: XY, a: XY, b: XY): XY => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy; const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return [a[0] + t * dx, a[1] + t * dy]; };
const cross = (a: XY, b: XY, c: XY, d: XY): XY | null => {
  const r: XY = [b[0] - a[0], b[1] - a[1]], s: XY = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
  if (!den) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * r[0], a[1] + t * r[1]] : null;
};

/** The closest pair of points between two paths (a single point is a one-vertex path), and how far apart they are. */
export function closestPair(a: LatLng[], b: LatLng[]): { from: LatLng; to: LatLng; distanceM: number } {
  const lat0 = a[0][0], kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
  const P = (p: LatLng): XY => [(p[1] - a[0][1]) * kx, (p[0] - lat0) * ky], back = (p: XY): LatLng => [lat0 + p[1] / ky, a[0][1] + p[0] / kx];
  const segs = (ps: XY[]): [XY, XY][] => (ps.length === 1 ? [[ps[0], ps[0]]] : ps.slice(1).map((q, i) => [ps[i], q]));
  let best = Infinity, f: XY = [0, 0], t: XY = [0, 0];
  const keep = (x: XY, y: XY) => { const d = Math.hypot(x[0] - y[0], x[1] - y[1]); if (d < best) { best = d; f = x; t = y; } };
  const A = segs(a.map(P)), B = segs(b.map(P));
  for (const [a1, a2] of A) for (const [b1, b2] of B) {
    const x = cross(a1, a2, b1, b2);
    if (x) return { from: back(x), to: back(x), distanceM: 0 };
    keep(a1, closestOnSeg(a1, b1, b2)); keep(a2, closestOnSeg(a2, b1, b2)); keep(closestOnSeg(b1, a1, a2), b1); keep(closestOnSeg(b2, a1, a2), b2);
  }
  const from = back(f), to = back(t);
  return { from, to, distanceM: haversine(from, to) };
}

/** The nearest record of each service to a building outline (or a point of land); a line is preferred to a point. */
export function nearestServices(outline: LatLng[], features: GisFeature[], maxM = SEARCH_M): Partial<Record<ServiceId, Nearest>> {
  const shape = outline.length > 2 ? [...outline, outline[0]] : outline.slice(0, 1);
  const dLat = maxM / 110_574, dLng = dLat / Math.cos((shape[0][0] * Math.PI) / 180);
  const n = Math.max(...shape.map((p) => p[0])) + dLat, s = Math.min(...shape.map((p) => p[0])) - dLat, e = Math.max(...shape.map((p) => p[1])) + dLng, w = Math.min(...shape.map((p) => p[1])) - dLng;
  const of = new Map<UtilityKind, ServiceId>(SERVICES.flatMap((x) => x.kinds.map((k) => [k as UtilityKind, x.id] as const)));
  const line: Partial<Record<ServiceId, Nearest>> = {}, point: Partial<Record<ServiceId, Nearest>> = {};
  for (const f of features) {
    const g = f.geometry;
    if (g.kind === 'polygon') continue;
    const k = utilityKindOf(f), service = k ? of.get(k) : undefined;
    if (!service) continue;
    const path = g.kind === 'point' ? [g.at] : g.path;
    let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
    for (const [y, x] of path) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    if (y0 > n || y1 < s || x0 > e || x1 < w) continue;
    const c = closestPair(shape, path), into = g.kind === 'point' ? point : line;
    if (c.distanceM <= maxM && (!into[service] || c.distanceM < into[service]!.distanceM)) into[service] = { service, feature: f, ...c };
  }
  return { ...point, ...line };
}
