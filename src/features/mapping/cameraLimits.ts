/**
 * Keeps the map filling its box at every zoom, tilt and rotation.
 *
 * The map is a flat (Web Mercator) world. Copies of it repeat east and west, but it ends in the north and south, so a
 * tilted camera that is zoomed far out sees past that edge and the map looks like a slab floating in empty space.
 * Here the camera is held to views whose four corners all land on the map: the tilt eases off as the map zooms out or
 * nears the poles, and comes back as it zooms in. Nothing limits where in the world the user can go.
 */
export interface CameraView { lat: number; zoom: number; pitch: number; bearing: number }
export interface Size { width: number; height: number }

const TILE = 512;
const RAD = Math.PI / 180;
/** Half of MapLibre's default vertical field of view (36.87°). */
const HALF_FOV = (36.87 / 2) * RAD;
/** Steepest tilt allowed anywhere: below the angle at which the horizon would come into view. */
export const MAX_PITCH = 70;

/** Mercator position from the north edge of the world (0) to the south edge (1). */
export const latToY = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / (2 * Math.PI);
export const yToLat = (y: number) => (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2) / RAD;

/** The widest zoom at which the world still covers the box in any rotation. */
export const minZoomFor = ({ width, height }: Size) => Math.max(0, Math.log2(Math.hypot(width, height) / TILE));

/** How far the view reaches north and south of its center, in map pixels. */
export function reach(pitch: number, bearing: number, { width, height }: Size): { north: number; south: number } {
  const p = pitch * RAD, b = bearing * RAD;
  const dist = height / 2 / Math.tan(HALF_FOV);
  const corner = (up: 1 | -1, right: 1 | -1) => {
    const a = p + up * HALF_FOV;
    const ahead = dist * Math.cos(p) * Math.tan(a) - dist * Math.sin(p);
    const side = right * (width / 2) * ((Math.cos(p) * Math.cos(HALF_FOV)) / Math.cos(a));
    return ahead * Math.cos(b) - side * Math.sin(b);
  };
  const ys = [corner(1, 1), corner(1, -1), corner(-1, 1), corner(-1, -1)];
  return { north: Math.max(...ys), south: -Math.min(...ys) };
}

/** The nearest camera to `v` that shows only map. */
export function keepOnMap(v: CameraView, size: Size): { lat: number; pitch: number } {
  if (!size.width || !size.height) return { lat: v.lat, pitch: v.pitch };
  const world = TILE * 2 ** v.zoom;
  const flat = Math.min(reach(0, v.bearing, size).north, world / 2);
  const y = Math.min(world - flat, Math.max(flat, latToY(v.lat) * world));
  const fits = (p: number) => { const r = reach(p, v.bearing, size); return r.north <= y + 0.5 && r.south <= world - y + 0.5; };
  const want = Math.min(v.pitch, MAX_PITCH);
  let pitch = want;
  if (!fits(want)) { let lo = 0, hi = want; for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; } pitch = lo; }
  return { lat: y === latToY(v.lat) * world ? v.lat : yToLat(y / world), pitch };
}
