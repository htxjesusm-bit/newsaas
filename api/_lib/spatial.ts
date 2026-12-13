/**
 * Server-side spatial facts for the AI assistant. Computed from the company's stored map records so the model
 * receives measured distances instead of guessing from coordinates. Plan-view (2D) only.
 */
type LatLng = [number, number];
type Geom = { kind: 'point'; at: LatLng } | { kind: 'line'; path: LatLng[] } | { kind: 'polygon'; ring: LatLng[] };
export interface MapRecord { id: string; name?: string; layer?: string; geometry?: Geom }

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
const pts = (g: Geom): LatLng[] => (g.kind === 'point' ? [g.at] : g.kind === 'line' ? g.path : g.ring);
const xy = (p: LatLng, lat0: number): [number, number] => [rad(p[1]) * R * Math.cos(rad(lat0)), rad(p[0]) * R];

function segDist(p: [number, number], a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
function cross(a: [number, number], b: [number, number], c: [number, number], d: [number, number]) {
  const o = (p: [number, number], q: [number, number], r: [number, number]) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

export function separation(a: LatLng[], b: LatLng[]): { m: number; crosses: boolean } {
  const lat0 = a[0][0];
  const A = a.map((p) => xy(p, lat0)), B = b.map((p) => xy(p, lat0));
  const segs = (P: [number, number][]) => (P.length === 1 ? [[P[0], P[0]]] : P.slice(1).map((q, i) => [P[i], q])) as [[number, number], [number, number]][];
  let m = Infinity, crosses = false;
  for (const [a1, a2] of segs(A)) for (const [b1, b2] of segs(B)) {
    if (a1 !== a2 && b1 !== b2 && cross(a1, a2, b1, b2)) crosses = true;
    m = Math.min(m, segDist(a1, b1, b2), segDist(a2, b1, b2), segDist(b1, a1, a2), segDist(b2, a1, a2));
  }
  return { m: crosses ? 0 : m, crosses };
}

export const geomPoints = (g: Geom) => pts(g);
export const validGeom = (g: unknown): g is Geom => valid(g);
const valid = (g: unknown): g is Geom => {
  const x = g as Geom;
  if (!x || typeof x !== 'object') return false;
  const p = x.kind === 'point' ? [x.at] : x.kind === 'line' ? x.path : x.kind === 'polygon' ? x.ring : null;
  return Array.isArray(p) && p.length > 0 && p.every((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1]));
};

/** Lines describing records within radiusM of a record or a point, nearest first. */
export function nearbyFacts(records: MapRecord[], target: { id?: string; at?: LatLng }, radiusM: number, limit = 60,
  opts: { key?: (r: MapRecord) => string; note?: (r: MapRecord) => string; heading?: string; from?: LatLng[] } = {}): { lines: string[]; ids: string[] } {
  const key = opts.key ?? ((r: MapRecord) => `gis.features:${r.id}`);
  const base = target.id ? records.find((r) => r.id === target.id) : undefined;
  const from: LatLng[] | null = opts.from ?? (base && valid(base.geometry) ? pts(base.geometry) : target.at ? [target.at] : null);
  if (!from) return { lines: [], ids: [] };
  const out: { r: MapRecord; m: number; crosses: boolean }[] = [];
  for (const r of records) {
    if (r.id === base?.id || !valid(r.geometry)) continue;
    const s = separation(from, pts(r.geometry));
    if (s.m <= radiusM) out.push({ r, m: s.m, crosses: s.crosses });
  }
  out.sort((a, b) => a.m - b.m);
  const what = base ? `record [gis.features:${base.id}] (${base.name})` : `point ${from[0][0].toFixed(6)}, ${from[0][1].toFixed(6)}`;
  const lines = [`${opts.heading ?? 'Records'} within ${radiusM} m of ${what}, by plan-view distance computed by the app from ${opts.heading ? 'retrieved' : 'stored'} geometry (${out.length} found${out.length > limit ? `, nearest ${limit} listed` : ''}):`];
  for (const o of out.slice(0, limit)) lines.push(`- [${key(o.r)}] ${o.r.name ?? ''} (${o.r.layer ?? 'record'}${opts.note ? `; ${opts.note(o.r)}` : ''}): ${o.crosses ? 'crosses in plan view' : `${o.m.toFixed(1)} m (${(o.m * 3.2808).toFixed(0)} ft)`}`);
  if (!out.length) lines.push('- None. This does not mean the area is clear: records may be missing.');
  return { lines, ids: out.map((o) => o.r.id) };
}
