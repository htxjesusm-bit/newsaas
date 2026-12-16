import type { LatLng } from './types';

/** Area selection: turning a dragged shape (screen pixels) into a clean outline, and testing what lies inside it. */
export type Px = [number, number];

/** The least a drag must cover (pixels) to count as a selection rather than a click. */
export const MIN_DRAG_PX = 10;
const MAX_POINTS = 120;

/** The four corners of a dragged rectangle. */
export const boxRing = (a: Px, b: Px): Px[] => [a, [b[0], a[1]], b, [a[0], b[1]]];

/** Douglas-Peucker: drops points that lie within `tol` of the line through their neighbors. */
export function simplify(p: Px[], tol: number): Px[] {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]];
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = len ? Math.abs(dy * (p[i][0] - a[0]) - dx * (p[i][1] - a[1])) / len : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]);
    if (d > far) { far = d; at = i; }
  }
  return far <= tol ? [a, b] : [...simplify(p.slice(0, at + 1), tol).slice(0, -1), ...simplify(p.slice(at), tol)];
}

function cross(a: Px, b: Px, c: Px, d: Px): Px | null {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (!den) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9 ? [a[0] + t * r[0], a[1] + t * r[1]] : null;
}
export const ringAreaPx = (r: Px[]) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

/** Where a freehand outline crosses itself, keeps the larger loop, so the result is a plain area. */
export function untangle(ring: Px[]): Px[] {
  let r = ring;
  for (let round = 0; round < 60; round++) {
    let cut: [Px[], Px[]] | null = null;
    for (let i = 0; i < r.length && !cut; i++) for (let j = i + 2; j < r.length; j++) {
      if (i === 0 && j === r.length - 1) continue;
      const x = cross(r[i], r[i + 1], r[j], r[(j + 1) % r.length]);
      if (x) { cut = [[x, ...r.slice(i + 1, j + 1)], [x, ...r.slice(j + 1), ...r.slice(0, i + 1)]]; break; }
    }
    if (!cut) return r;
    r = ringAreaPx(cut[0]) >= ringAreaPx(cut[1]) ? cut[0] : cut[1];
  }
  return r;
}

/** A freehand drag as a clean ring (null while it encloses nothing yet). */
export function freehandRing(trail: Px[]): Px[] | null {
  let tol = 1.5, r = simplify(trail, tol);
  while (r.length > MAX_POINTS) { tol *= 1.6; r = simplify(trail, tol); }
  if (r.length < 3) return null;
  r = untangle(r);
  return r.length >= 3 && ringAreaPx(r) >= MIN_DRAG_PX * MIN_DRAG_PX ? r : null;
}

/** Whether a position lies inside a ring (even-odd rule). */
export function insideRing(p: LatLng, ring: LatLng[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i], [yj, xj] = ring[j];
    if (yi > p[0] !== yj > p[0] && p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** [west, south, east, north] of a ring. */
export const ringBounds = (ring: LatLng[]): [number, number, number, number] => [Math.min(...ring.map((p) => p[1])), Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[0]))];
/** The middle of a ring's extent: a usable point for "here", always near its center. */
export const ringCenter = (ring: LatLng[]): LatLng => { const [w, s, e, n] = ringBounds(ring); return [(s + n) / 2, (w + e) / 2]; };

/** "About 2.3 acres", in the unit that reads best; a dragged outline is approximate by nature. */
export function aboutArea(m2: number): string {
  const ft2 = m2 * 10.7639104, ac = m2 / 4046.8564224;
  if (ac < 0.5) return `About ${Number(ft2.toPrecision(3)).toLocaleString()} sq ft`;
  if (ac < 640) return `About ${ac < 10 ? ac.toFixed(1) : Math.round(ac).toLocaleString()} acres`;
  const mi = ac / 640;
  return `About ${mi < 10 ? mi.toFixed(1) : Math.round(mi).toLocaleString()} sq mi`;
}
