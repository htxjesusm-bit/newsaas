/** Plan-view geometry for the research agent: every distance, crossing and containment is computed here, not by the model. */
import { separation } from '../spatial.js';
import type { Geom, LatLng } from './types.js';

export type BBox = [number, number, number, number]; // west, south, east, north

export const geomPts = (g: Geom): LatLng[] => (g.kind === 'point' ? [g.at] : g.kind === 'line' ? g.path : g.ring);

export function validGeom(g: unknown): g is Geom {
  const x = g as Geom;
  if (!x || typeof x !== 'object') return false;
  const p = x.kind === 'point' ? [x.at] : x.kind === 'line' ? x.path : x.kind === 'polygon' ? x.ring : null;
  return Array.isArray(p) && p.length > 0 && p.every((q) => Array.isArray(q) && Math.abs(q[0]) <= 90 && Math.abs(q[1]) <= 180 && Number.isFinite(q[0]) && Number.isFinite(q[1]));
}

export function bboxAround(pts: LatLng[], padM: number): BBox {
  const lat = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const dLat = padM / 111_320, dLng = padM / (111_320 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  return [Math.min(...pts.map((p) => p[1])) - dLng, Math.min(...pts.map((p) => p[0])) - dLat, Math.max(...pts.map((p) => p[1])) + dLng, Math.max(...pts.map((p) => p[0])) + dLat];
}

/** Ray casting; ring in [lat, lng]. */
export function inside(p: LatLng, ring: LatLng[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i], [yj, xj] = ring[j];
    if ((yi > p[0]) !== (yj > p[0]) && p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Plan-view separation of two geometries in meters; polygons count as areas (a point or line inside is 0 m). */
export function distanceBetween(a: Geom, b: Geom): { m: number; crosses: boolean } {
  if (b.kind === 'polygon' && geomPts(a).some((p) => inside(p, b.ring))) return { m: 0, crosses: true };
  if (a.kind === 'polygon' && geomPts(b).some((p) => inside(p, a.ring))) return { m: 0, crosses: true };
  const close = (g: Geom) => (g.kind === 'polygon' ? [...g.ring, g.ring[0]] : geomPts(g));
  return separation(close(a), close(b));
}

/** At most `max` vertices (evenly kept, ends included), so results stay small enough to send to the browser. */
export function thin(g: Geom, max = 400): Geom {
  if (g.kind === 'point') return g;
  const p = g.kind === 'line' ? g.path : g.ring;
  if (p.length <= max) return g;
  const step = (p.length - 1) / (max - 1);
  const q = Array.from({ length: max }, (_, i) => p[Math.round(i * step)]);
  return g.kind === 'line' ? { kind: 'line', path: q } : { kind: 'polygon', ring: q };
}

type EsriGeom = { x?: number; y?: number; points?: number[][]; paths?: number[][][]; rings?: number[][][] };
/** ArcGIS JSON geometry in WGS 84 ([x=lng, y=lat]) to a single geometry: the longest path or the outer ring. */
export function fromEsri(g: EsriGeom | null | undefined): Geom | null {
  if (!g) return null;
  const ll = (c: number[]): LatLng => [Math.round(c[1] * 1e7) / 1e7, Math.round(c[0] * 1e7) / 1e7];
  if (typeof g.x === 'number' && typeof g.y === 'number') return { kind: 'point', at: ll([g.x, g.y]) };
  if (g.points?.length) return { kind: 'point', at: ll(g.points[0]) };
  if (g.paths?.length) {
    // Multi-part routes: join the parts in order so the whole route is drawn and measured.
    const path = g.paths.flat().map(ll);
    return path.length >= 2 ? { kind: 'line', path } : null;
  }
  if (g.rings?.length) { const ring = [...g.rings].sort((a, b) => b.length - a.length)[0].map(ll); return ring.length >= 3 ? { kind: 'polygon', ring } : null; }
  return null;
}

export const fmtLatLng = (p: LatLng) => `${p[0].toFixed(5)}, ${p[1].toFixed(5)}`;
