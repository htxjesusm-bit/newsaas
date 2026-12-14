import type { LatLng } from './types';

/** Where a line's name goes: the point halfway along its length, and the angle of the line there (degrees clockwise
 * from east on the Web Mercator map, turned so text never reads upside down). */
export function labelAnchor(path: LatLng[]): { at: LatLng; rot: number } | null {
  if (path.length < 2) return null;
  const merc = (p: LatLng): [number, number] => [p[1], (Math.log(Math.tan(Math.PI / 4 + (p[0] * Math.PI) / 360)) * 180) / Math.PI];
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) { const a = merc(path[i - 1]), b = merc(path[i]); const d = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push(d); total += d; }
  if (!total) return null;
  let half = total / 2, i = 0;
  while (i < seg.length - 1 && half > seg[i]) { half -= seg[i]; i++; }
  const t = seg[i] ? half / seg[i] : 0;
  const a = path[i], b = path[i + 1];
  const at: LatLng = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const [ax, ay] = merc(a), [bx, by] = merc(b);
  let rot = (-Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
  if (rot > 90) rot -= 180;
  if (rot < -90) rot += 180;
  return { at, rot: Math.round(rot * 10) / 10 || 0 };
}

