/**
 * Georeferencing a drawing image with control points chosen by a person: each pairs a spot on the drawing (pixel)
 * with the same spot on the map. A six-parameter affine transform (shift, scale, rotation, shear) is fitted in Web
 * Mercator by least squares, which is what the map draws in, so the placed image matches the fit exactly.
 *
 * Nothing here guesses a position: with fewer than three points there is no fit, three points fit exactly and
 * leave no way to check the error, and four or more give a residual error (RMSE, ground meters) for each point.
 */
export type LatLng = [number, number];
export interface ControlPoint { id: string; px: [number, number]; at: LatLng; note?: string }
export interface GeorefFit {
  /** Pixel → Web Mercator meters: X = a·x + b·y + c, Y = d·x + e·y + f. */
  m: [number, number, number, number, number, number];
  /** Root mean square of the point residuals in ground meters; null with exactly three points (nothing to check against). */
  rmseM: number | null;
  residualsM: number[];
  points: number;
}

const R = 6378137;
export const toMerc = ([lat, lng]: LatLng): [number, number] => [R * (lng * Math.PI) / 180, R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))];
export const fromMerc = ([x, y]: [number, number]): LatLng => [(Math.atan(Math.sinh(y / R)) * 180) / Math.PI, (x / R) * (180 / Math.PI)];

function solve3(A: number[][], b: number[]): number[] | null {
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k];
    }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}

export class GeorefError extends Error {}

/** Least-squares affine fit. Throws GeorefError when there are too few points or they lie on one line. */
export function fitAffine(points: ControlPoint[]): GeorefFit {
  if (points.length < 3) throw new GeorefError('At least three control points are needed; four or more let the fit be checked.');
  // Centre the pixel coordinates to keep the normal equations well conditioned.
  const cx = points.reduce((s, p) => s + p.px[0], 0) / points.length, cy = points.reduce((s, p) => s + p.px[1], 0) / points.length;
  const P = points.map((p) => [p.px[0] - cx, p.px[1] - cy, 1]);
  const W = points.map((p) => toMerc(p.at));
  const AtA = [0, 1, 2].map((i) => [0, 1, 2].map((j) => P.reduce((s, r) => s + r[i] * r[j], 0)));
  const spread = Math.max(...points.map((p) => p.px[0])) - Math.min(...points.map((p) => p.px[0])) + Math.max(...points.map((p) => p.px[1])) - Math.min(...points.map((p) => p.px[1]));
  // Collinear or bunched-up drawing points cannot fix rotation and scale.
  const det = AtA[0][0] * AtA[1][1] - AtA[0][1] * AtA[1][0];
  if (spread < 20 || det / Math.max(1, (AtA[0][0] + AtA[1][1]) ** 2) < 1e-4) throw new GeorefError('The control points on the drawing are too close together or in a line. Spread them toward the corners.');
  const X = solve3(AtA, [0, 1, 2].map((i) => P.reduce((s, r, k) => s + r[i] * W[k][0], 0)));
  const Y = solve3(AtA, [0, 1, 2].map((i) => P.reduce((s, r, k) => s + r[i] * W[k][1], 0)));
  if (!X || !Y) throw new GeorefError('These control points do not define a fit.');
  const m: GeorefFit['m'] = [X[0], X[1], X[2] - X[0] * cx - X[1] * cy, Y[0], Y[1], Y[2] - Y[0] * cx - Y[1] * cy];
  const residualsM = points.map((p) => {
    const [x, y] = apply(m, p.px); const [wx, wy] = toMerc(p.at);
    return Math.hypot(x - wx, y - wy) * Math.cos((p.at[0] * Math.PI) / 180);
  });
  const rmseM = points.length > 3 ? Math.sqrt(residualsM.reduce((s, r) => s + r * r, 0) / points.length) : null;
  return { m, rmseM, residualsM, points: points.length };
}

export const apply = (m: GeorefFit['m'], [x, y]: [number, number]): [number, number] => [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5]];
export const pixelToLatLng = (fit: GeorefFit, px: [number, number]): LatLng => fromMerc(apply(fit.m, px));

/** Image corners as [lng, lat] for a map image source: top-left, top-right, bottom-right, bottom-left. */
export function imageCorners(fit: GeorefFit, width: number, height: number): [[number, number], [number, number], [number, number], [number, number]] {
  const c = ([x, y]: [number, number]) => { const [lat, lng] = pixelToLatLng(fit, [x, y]); return [lng, lat] as [number, number]; };
  return [c([0, 0]), c([width, 0]), c([width, height]), c([0, height])];
}

/** Ground meters per drawing pixel (mean of the two axes), to tell a person whether the fit's scale is plausible. */
export function metersPerPixel(fit: GeorefFit, at: LatLng): number {
  const k = Math.cos((at[0] * Math.PI) / 180);
  return ((Math.hypot(fit.m[0], fit.m[3]) + Math.hypot(fit.m[1], fit.m[4])) / 2) * k;
}

/** Plain-language rating. Not a survey accuracy class: the error is only how well the chosen points agree. */
export function fitQuality(fit: GeorefFit): { tone: 'success' | 'warning' | 'danger' | 'neutral'; text: string } {
  if (fit.rmseM === null) return { tone: 'warning', text: 'Three points fit exactly, so the error cannot be checked. Add a fourth point.' };
  if (fit.rmseM <= 1) return { tone: 'success', text: `Points agree within ${fit.rmseM.toFixed(2)} m (RMSE).` };
  if (fit.rmseM <= 5) return { tone: 'warning', text: `Points agree within ${fit.rmseM.toFixed(1)} m (RMSE). Check the point with the largest error.` };
  return { tone: 'danger', text: `Points disagree by ${fit.rmseM.toFixed(1)} m (RMSE). A point is probably misplaced, or the drawing is not to scale.` };
}
