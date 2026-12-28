import type { GisFeature, LatLng, LayerId } from './types';
import { haversine } from './geo.js';
import { utilityKindOf } from './utilityKind.js';
import { waterPoint } from './waterPoints.js';

/** What every property in the country is asked about: the same categories everywhere, found or not. */
export const SERVICES = [
  { id: 'water', label: 'Water main' },
  { id: 'sewer', label: 'Gravity sewer' },
  { id: 'storm', label: 'Storm sewer' },
  { id: 'gas', label: 'Natural gas and pipelines' },
  { id: 'electric', label: 'Electric' },
  { id: 'fiber', label: 'Fiber optic' },
  { id: 'telecom', label: 'Telecommunications' },
  { id: 'conduit', label: 'Conduits and duct banks' },
  { id: 'pole', label: 'Utility poles and street lights' },
  { id: 'handhole', label: 'Handholes' },
  { id: 'vault', label: 'Vaults' },
  { id: 'cabinet', label: 'Cabinets' },
  { id: 'splice', label: 'Splice closures' },
] as const satisfies { id: string; label: string }[];
// Show these records alongside the usual service list only where one is nearby.
// A house can have a well and a street main. A point must never stand in for the main.
const SITES = [
  { id: 'well', label: 'Domestic water well' },
  { id: 'inventory', label: 'Water service inventory' },
  { id: 'outfall', label: 'Combined sewer outfall' },
] as const;
export type ServiceId = (typeof SERVICES | typeof SITES)[number]['id'];
export interface Nearest { service: ServiceId; feature: GisFeature; distanceM: number; from: LatLng; to: LatLng }
export const propertyServices = (nearest: Partial<Record<ServiceId, Nearest>>) =>
  [...SITES.filter((s) => nearest[s.id]), ...SERVICES];

/** How far from a property a record is still listed (about 500 ft). */
export const SEARCH_M = 152.4;

const BY_LAYER: Partial<Record<LayerId, ServiceId>> = { pole: 'pole', handhole: 'handhole', vault: 'vault', cabinet: 'cabinet', splice_closure: 'splice', conduit: 'conduit', duct_bank: 'conduit', fiber_route: 'fiber', aerial: 'fiber' };
/** The category a record answers for, or undefined for construction, field and unnamed utilities. */
export function serviceOf(f: Pick<GisFeature, 'layer' | 'name' | 'label'> & Partial<GisFeature>): ServiceId | undefined {
  const known = BY_LAYER[f.layer];
  if (known) return known;
  const site = waterPoint(f);
  if (site) return site;
  if (f.layer === 'sewer' && f.geometry?.kind === 'point' && /^Combined sewer outfall$/i.test(f.reference?.noun ?? f.name)) return 'outfall';
  const k = utilityKindOf(f);
  if (k === 'conduit') return 'conduit';
  // Status, owner or placement columns are read for every telecom line, so only a fiber count says fiber.
  if (f.layer === 'telecom') return f.reference?.fiber?.fibers || /fib(er|re)/i.test(`${f.reference?.noun ?? ''} ${f.name} ${f.label ?? ''}`) ? 'fiber' : 'telecom';
  return k === 'water' || k === 'sewer' || k === 'storm' || k === 'gas' || k === 'electric' ? k : undefined;
}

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
  const line: Partial<Record<ServiceId, Nearest>> = {}, point: Partial<Record<ServiceId, Nearest>> = {};
  for (const f of features) {
    const g = f.geometry;
    if (g.kind === 'polygon') continue;
    const service = serviceOf(f);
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
