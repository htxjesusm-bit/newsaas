import { CONFIDENCE, LAYER_BY_ID } from './meta';
import { recordOrigin } from './filters';
import type { Geometry, GisFeature, LatLng } from './types';

/**
 * Spatial analysis on WGS 84 records, computed in a local metric projection on the WGS 84 ellipsoid around the query,
 * which agrees with QGIS to millimeters at project scale (see
 * scripts/qgis/validate.py and analysis.test.ts). Results are relations between RECORDED positions: they are
 * potential conflicts to investigate, never confirmed physical conflicts.
 */

const rad = (d: number) => (d * Math.PI) / 180;
type XY = [number, number];

// WGS 84 ellipsoid: meters per radian north-south (meridional radius M) and east-west (N cos lat) at the query latitude.
const A = 6378137, E2 = 0.00669437999014;
interface Frame { lat0: number; lng0: number; mx: number; my: number }
const frameFor = (p: LatLng): Frame => {
  const s2 = Math.sin(rad(p[0])) ** 2, w = Math.sqrt(1 - E2 * s2);
  return { lat0: p[0], lng0: p[1], mx: (A / w) * Math.cos(rad(p[0])), my: (A * (1 - E2)) / (w * w * w) };
};
const toXY = (f: Frame, p: LatLng): XY => [rad(p[1] - f.lng0) * f.mx, rad(p[0] - f.lat0) * f.my];

/** A geometry as metric parts: points, polylines, and closed rings (polygons). */
interface Shape { pts: XY[]; segs: [XY, XY][]; ring: XY[] | null }
function shapeOf(g: Geometry, f: Frame): Shape {
  if (g.kind === 'point') { const p = toXY(f, g.at); return { pts: [p], segs: [], ring: null }; }
  const P = (g.kind === 'line' ? g.path : g.ring).map((p) => toXY(f, p));
  const closed = g.kind === 'polygon' ? [...P, P[0]] : P;
  return { pts: P, segs: closed.slice(1).map((q, i): [XY, XY] => [closed[i], q]), ring: g.kind === 'polygon' ? P : null };
}

function distPointSeg(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
function segsCross(a: XY, b: XY, c: XY, d: XY): boolean {
  const o = (p: XY, q: XY, r: XY) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const on = (p: XY, q: XY, r: XY, v: number) => v === 0 && Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  return on(a, b, c, d1) || on(a, b, d, d2) || on(c, d, a, d3) || on(c, d, b, d4);
}
function inRing(p: XY, ring: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export type Relation = 'crosses' | 'inside' | 'contains' | 'within';
export interface Separation { distanceM: number; relation: Relation | null }

/** Shortest distance between two geometries (0 when they touch, cross or one is inside the other), and how they relate. */
export function separation(a: Geometry, b: Geometry, frame?: Frame): Separation {
  const f = frame ?? frameFor(a.kind === 'point' ? a.at : a.kind === 'line' ? a.path[0] : a.ring[0]);
  const A = shapeOf(a, f), B = shapeOf(b, f);
  for (const [p, q] of A.segs) for (const [r, s] of B.segs) if (segsCross(p, q, r, s)) return { distanceM: 0, relation: 'crosses' };
  if (A.ring && B.pts.some((p) => inRing(p, A.ring!))) return { distanceM: 0, relation: 'inside' };
  if (B.ring && A.pts.some((p) => inRing(p, B.ring!))) return { distanceM: 0, relation: 'contains' };
  let min = Infinity;
  const segsOrPts = (S: Shape): [XY, XY][] => (S.segs.length ? S.segs : S.pts.map((p): [XY, XY] => [p, p]));
  for (const [p, q] of segsOrPts(A)) for (const [r, s] of segsOrPts(B)) {
    min = Math.min(min, distPointSeg(p, r, s), distPointSeg(q, r, s), distPointSeg(r, p, q), distPointSeg(s, p, q));
  }
  return { distanceM: min, relation: null };
}

export interface QueryHit { feature: GisFeature; distanceM: number; relation: Relation | null }

/**
 * Every record within `meters` of the query geometry (0 = only records that cross, touch or lie inside it),
 * nearest first. `exclude` skips the query's own record.
 */
export function withinDistance(query: Geometry, features: GisFeature[], meters: number, exclude?: string): QueryHit[] {
  const pts = query.kind === 'point' ? [query.at] : query.kind === 'line' ? query.path : query.ring;
  const f = frameFor(pts[0]);
  // Cheap prefilter on a degree box grown by the distance (plus margin), then exact distances.
  const padLat = (meters + 5) / 110_000, padLng = padLat / Math.max(0.05, Math.cos(rad(pts[0][0])));
  const lats = pts.map((p) => p[0]), lngs = pts.map((p) => p[1]);
  const box = [Math.min(...lats) - padLat, Math.min(...lngs) - padLng, Math.max(...lats) + padLat, Math.max(...lngs) + padLng];
  const out: QueryHit[] = [];
  for (const x of features) {
    if (x.id === exclude) continue;
    const g = x.geometry;
    const xs = g.kind === 'point' ? [g.at] : g.kind === 'line' ? g.path : g.ring;
    if (!xs?.length) continue;
    let near = false;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const p of xs) { if (p[0] < a) a = p[0]; if (p[1] < b) b = p[1]; if (p[0] > c) c = p[0]; if (p[1] > d) d = p[1]; }
    near = !(a > box[2] || c < box[0] || b > box[3] || d < box[1]);
    if (!near) continue;
    const s = separation(query, g, f);
    if (s.distanceM <= meters + 1e-9) out.push({ feature: x, ...s });
  }
  return out.sort((p, q) => p.distanceM - q.distanceM);
}

// ---------------------------------------------------------------- export

const ORIGIN_LABEL: Record<string, string> = {
  field_verified: 'Field verified', asbuilt: 'As-built drawing', customer: 'Customer / owner provided', inferred: 'Inferred (unconfirmed)', company: 'Company record',
  company_gis: 'Company GIS (GIS Cloud)', official_record: 'Public record (official)', regional_dataset: 'Public dataset (regional)', community: 'OpenStreetMap (community)', discovered: 'Public layer (discovered, not reviewed)',
};

/** The metadata every exported record carries: where it came from, when, how sure, and its own attributes. */
export function recordMetadata(f: GisFeature): Record<string, string | number | null> {
  const r = f.reference;
  return {
    id: f.id, name: f.name, asset_type: LAYER_BY_ID[f.layer]?.noun ?? f.layer, layer: f.layer,
    classification: ORIGIN_LABEL[recordOrigin(f)] ?? recordOrigin(f),
    position_status: CONFIDENCE[f.confidence]?.label ?? f.confidence,
    verification: f.confidence === 'field_verified' ? 'Field verified' : f.needsVerification ? 'Verification requested' : 'Not field verified',
    asce_38_quality_level: f.quality?.level ?? null,
    source: r ? r.provider : f.source ?? null, dataset: r ? r.sourceName : null,
    source_url: r?.homepage ?? null, license: r?.license ?? null,
    retrieved: r?.retrievedAt ?? null, source_updated: r?.updated ?? null,
    documented_accuracy: r?.accuracy ?? null, crs: 'EPSG:4326 (WGS 84)',
    owner: f.details?.Owner ?? f.details?.owner ?? f.details?.Operator ?? null, construction_status: f.constructionStatus ?? null, depth_m: typeof f.depthM === 'number' ? f.depthM : null,
  };
}

const gjGeom = (g: Geometry): GeoJSON.Geometry => {
  const ll = (p: LatLng) => [p[1], p[0]];
  if (g.kind === 'point') return { type: 'Point', coordinates: ll(g.at) };
  if (g.kind === 'line') return { type: 'LineString', coordinates: g.path.map(ll) };
  return { type: 'Polygon', coordinates: [[...g.ring, g.ring[0]].map(ll)] };
};

/** GeoJSON (RFC 7946, WGS 84) with metadata and the record's original attributes under "attributes". */
export function toGeoJSON(fs: GisFeature[], extra?: (f: GisFeature) => Record<string, unknown>): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: fs.map((f) => ({ type: 'Feature', id: f.id, geometry: gjGeom(f.geometry), properties: { ...recordMetadata(f), ...(extra?.(f) ?? {}), attributes: f.details ?? {} } })),
  };
}

const csvCell = (v: unknown) => { const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) || /^[=+\-@\t]/.test(s) ? `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s; };
/** CSV with metadata, distance columns when given, WKT geometry, and original attributes as JSON. */
export function toCSV(fs: GisFeature[], extra?: (f: GisFeature) => Record<string, unknown>): string {
  const rows = fs.map((f) => ({ ...recordMetadata(f), ...(extra?.(f) ?? {}), wkt: wkt(f.geometry), attributes: f.details ?? {} }));
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell((r as Record<string, unknown>)[c])).join(','))].join('\r\n');
}
export function wkt(g: Geometry): string {
  const xy = (p: LatLng) => `${p[1]} ${p[0]}`;
  if (g.kind === 'point') return `POINT (${xy(g.at)})`;
  if (g.kind === 'line') return `LINESTRING (${g.path.map(xy).join(', ')})`;
  return `POLYGON ((${[...g.ring, g.ring[0]].map(xy).join(', ')}))`;
}
