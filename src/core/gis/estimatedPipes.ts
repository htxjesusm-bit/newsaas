/**
 * Estimated pipes: likely water, sewer and storm lines where no publisher's record exists. They are laid out from the
 * street map and the buildings along it, and are never a utility record: they are kept apart from the public records
 * (own request, own ids, own style), are not counted in any coverage figure, and give way to every real record.
 *
 *   mains     along each street: sewer in the middle, water to one side, storm to the other
 *   services  from each home to the nearest main of its kind, a recorded one before an estimated one. The owner wants a storm
 *             line at every home too: most homes drain over the ground, so it is never called more than possible
 *   possible  mains and home lines where no public system is known. The owner wants a pipe in the street for every house;
 *             homes there mostly have a well and a septic system, so these are never called more than possible
 *   private   a home with no street for kilometres around: a short line for its own well or septic system. Only that it is
 *             likely there is meant; its place on the property is unknown
 *
 * Water is laid out only inside a community water system's service area (EPA), a Census urban area or a town, sewer and storm only in Census urban
 * areas, cities, towns and villages. Mains and storm drains elsewhere are the possible ones.
 */
import type { GisFeature, LatLng } from './types';

export type EstimateKind = 'water' | 'sewer' | 'storm';
/** A piece of street in one zone: [lng, lat] points, inside a water service area, inside an urban area or town. */
export interface StreetPiece { c: [number, number][]; w: boolean; u: boolean; n?: string }
/** `t`: for a home far from every street, the nearest point of one. */
export interface HomeSpot { c: [number, number]; w: boolean; u: boolean; t?: [number, number] }
export interface EstimateTile { key: string; bbox: [number, number, number, number]; streets: StreetPiece[]; homes: HomeSpot[] }

export const ESTIMATE_NOTE = 'Estimated from the street layout. Not a utility record. Call 811 before digging.';
/** Metres to the right of the street's own direction (west to east, or south to north). */
const SIDE: Record<EstimateKind, number> = { water: 4, sewer: 0, storm: -4 };
const NOUN: Record<EstimateKind, string> = { water: 'Water main', sewer: 'Sewer main', storm: 'Storm drain' };
const SERVICE_NOUN: Record<EstimateKind, string> = { water: 'Water service line', sewer: 'Sewer lateral', storm: 'Storm drain service line' };
const PRIVATE_NOUN: Record<'water' | 'sewer', string> = { water: 'Private well line', sewer: 'Private septic line' };
/** Drawn length of a private line: well to one side of the home, septic system to the other. */
const PRIVATE_M = 14;
/** Lines start about at the wall, not in the middle of the home, so a click on the home still opens the home. */
const WALL_M = 7;
/** A building's water line runs this far to one side of its middle and its sewer line to the other, with its storm line between them, so all can be seen. */
const APART_M = 2;
/** A recorded main this near a street stands for that street (the same distance the coverage figures use). */
export const COVERED_M = 30;
/** A home this near a main is taken to be joined to it. */
export const REACH_M = 120;
/** A recorded service line ending this near a home is that home's own. */
const SERVED_M = 20;
const STEP_M = 10, SHORTEST_M = 20;

type P = [number, number]; // metres, x east and y north
const KY = 110_540, kxAt = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

/** The street turned west to east (or south to north), so neighbouring tiles put a pipe on the same side of it. Told from its
 *  own coordinates, not the tile's metres: rounding there turned streets at exactly 45 degrees one way in one tile and the other in the next. */
const directed = (c: [number, number][]): [number, number][] => { const a = c[0], b = c[c.length - 1], dx = (b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180) * (111_320 / KY), dy = b[1] - a[1]; return (Math.abs(dx) > Math.abs(dy) ? dx < 0 : dy < 0) ? [...c].reverse() : c; };

export function offsetPath(path: P[], d: number): P[] {
  const p = path.filter((x, i) => !i || Math.hypot(x[0] - path[i - 1][0], x[1] - path[i - 1][1]) > 0.05);
  if (p.length < 2 || !d) return p;
  const right = (a: P, b: P): P => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
  return p.map((x, i) => {
    const a = i ? right(p[i - 1], x) : right(x, p[1]), b = i < p.length - 1 ? right(x, p[i + 1]) : a;
    const mx = a[0] + b[0], my = a[1] + b[1], l = Math.hypot(mx, my);
    if (l < 0.5) return [x[0] + a[0] * d, x[1] + a[1] * d]; // a hairpin: no useful corner
    const k = Math.min(2, 2 / l) * (d / l); // keeps the distance round a bend, without long spikes
    return [x[0] + mx * k, x[1] + my * k];
  });
}

const nearestOn = (p: P, a: P, b: P): { at: P; d: number } => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  const at: P = [a[0] + t * dx, a[1] + t * dy]; return { at, d: Math.hypot(p[0] - at[0], p[1] - at[1]) };
};
/** Segments filed by square, so each question looks only at what is near. */
class Near {
  private cells = new Map<number, [P, P][]>();
  /** `box`: only pieces that touch it are kept; a long road runs through many tiles, and each needs only its own stretch. */
  constructor(private size: number, private box?: [number, number, number, number]) {}
  private key = (x: number, y: number) => (x + 1_000_000) * 4_000_000 + y + 1_000_000;
  get empty() { return !this.cells.size; }
  add(path: P[]) {
    const s = this.size, c = this.box;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], w = Math.min(a[0], b[0]), e = Math.max(a[0], b[0]), so = Math.min(a[1], b[1]), n = Math.max(a[1], b[1]);
      if (c && (e < c[0] || w > c[2] || n < c[1] || so > c[3])) continue;
      for (let x = Math.floor(w / s); x <= Math.floor(e / s); x++) for (let y = Math.floor(so / s); y <= Math.floor(n / s); y++) {
        const k = this.key(x, y), l = this.cells.get(k); if (l) l.push([a, b]); else this.cells.set(k, [[a, b]]);
      }
    }
  }
  /** The nearest point within `max`, looked for from the middle outwards. */
  find(p: P, max: number): { at: P; d: number } | null {
    let best: { at: P; d: number } | null = null; const s = this.size, far = Math.ceil(max / s), cx = Math.floor(p[0] / s), cy = Math.floor(p[1] / s);
    for (let r = 0; r <= far; r++) {
      if (best && best.d <= (r - 1) * s) break;
      for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y += r && Math.abs(x - cx) !== r ? 2 * r : 1) {
        const l = this.cells.get(this.key(x, y)); if (l) for (const [a, b] of l) { const n = nearestOn(p, a, b); if (n.d <= max && (!best || n.d < best.d)) best = n; }
      }
    }
    return best;
  }
}

/** The stretches of a path with no recorded main beside them. */
function uncovered(path: P[], has: Near): P[][] {
  if (has.empty) return [path];
  const pts: P[] = [path[0]];
  for (let i = 1; i < path.length; i++) { const a = path[i - 1], b = path[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP_M)); for (let k = 1; k <= n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }
  const free = pts.map((p) => !has.find(p, COVERED_M));
  if (free.every(Boolean)) return [path];
  const out: P[][] = []; let run: P[] = [];
  const flush = () => { if (run.length > 1 && run.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - run[i - 1][0], p[1] - run[i - 1][1]) : 0), 0) >= SHORTEST_M) out.push(run); run = []; };
  pts.forEach((p, i) => { if (free[i]) run.push(p); else flush(); }); flush();
  return out;
}

/** The part of a path inside a box, so that each tile draws only its own piece of a street. */
export function clipPath(path: P[], [w, s, e, n]: [number, number, number, number]): P[][] {
  const out: P[][] = []; let run: P[] = [];
  const flush = () => { if (run.length > 1) out.push(run); run = []; };
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], dx = b[0] - a[0], dy = b[1] - a[1]; let t0 = 0, t1 = 1, ok = true;
    for (const [p, q] of [[-dx, a[0] - w], [dx, e - a[0]], [-dy, a[1] - s], [dy, n - a[1]]]) {
      if (!p) { if (q < 0) ok = false; continue; }
      const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
    }
    if (!ok || t0 >= t1) { flush(); continue; }
    if (t0 > 0) flush();
    if (!run.length) run.push([a[0] + dx * t0, a[1] + dy * t0]);
    run.push([a[0] + dx * t1, a[1] + dy * t1]);
    if (t1 < 1) flush();
  }
  flush(); return out;
}

const SERVICE = /\b(service|lateral|meter|connection|lead|tap)\b/i;
/** Real pipes that do not serve the street they pass. */
const PASSING = /aqueduct|supply pipe|irrigation|livestock|penstock|reclaimed|non-potable|transmission|open drainage channel|canal|ditch/i;

/**
 * Estimated pipes of one tile. `records` are the public and company records loaded around it.
 * `ready` says which utilities have finished loading: nothing is estimated before the real records are in.
 */
export function estimatePipes(tile: EstimateTile, records: GisFeature[], ready: Record<EstimateKind, boolean>): GisFeature[] {
  const [w, s, e, n] = tile.bbox, lng0 = (w + e) / 2, lat0 = (s + n) / 2, kx = kxAt(lat0);
  const to = ([lng, lat]: [number, number]): P => [(lng - lng0) * kx, (lat - lat0) * KY], back = ([x, y]: P): LatLng => [lat0 + y / KY, lng0 + x / kx];
  const a = to([w, s]), b = to([e, n]), box: [number, number, number, number] = [a[0], a[1], b[0], b[1]];
  const mains = { water: new Near(40), sewer: new Near(40), storm: new Near(40) }, services = { water: new Near(40), sewer: new Near(40) }, edge = REACH_M + 2 * APART_M, around: typeof box = [box[0] - edge, box[1] - edge, box[2] + edge, box[3] + edge];
  const all = { water: new Near(40, around), sewer: new Near(40, around), storm: new Near(40, around) };
  for (const f of records) {
    if (f.geometry.kind !== 'line' || (f.layer !== 'water' && f.layer !== 'sewer' && f.layer !== 'storm') || f.id.startsWith('est:')) continue;
    const what = `${f.reference?.noun ?? ''} ${f.name}`; if (PASSING.test(what)) continue;
    const path = f.geometry.path.map(([lat, lng]) => to([lng, lat]));
    if (f.layer !== 'storm' && SERVICE.test(what)) services[f.layer].add(path);
    else { mains[f.layer].add(path); all[f.layer].add(path); }
  }
  const out: GisFeature[] = [];
  const put = (kind: EstimateKind, noun: string, path: P[], known = true) => out.push(feature(`est:${kind}:${tile.key}:${out.length}`, kind, known ? `Estimated ${noun.toLowerCase()}` : `Possible ${noun.toLowerCase()}`, path.map(back)));
  for (const kind of ['sewer', 'water', 'storm'] as const) {
    if (!ready[kind]) continue;
    for (const st of tile.streets) {
      const known = kind === 'water' ? st.w : st.u; if (st.c.length < 2) continue;
      const line = offsetPath(directed(st.c).map(to), SIDE[kind]); if (line.length < 2) continue;
      for (const free of uncovered(line, mains[kind])) { all[kind].add(free); for (const own of clipPath(free, box)) put(kind, NOUN[kind], own, known); }
    }
  }
  for (const kind of ['water', 'sewer', 'storm'] as const) {
    if (!ready[kind]) continue;
    for (const h of tile.homes) {
      const p = to(h.c); if (kind !== 'storm' && services[kind].find(p, SERVED_M)) continue;
      const known = kind === 'water' ? h.w : kind === 'sewer' && h.u, far = h.t && to(h.t);
      const find = (at: P, more = 0) => all[kind].find(at, REACH_M + more) ?? (far ? { at: far, d: Math.hypot(at[0] - far[0], at[1] - far[1]) } : null);
      const near = find(p), side = kind === 'water' ? -APART_M : kind === 'sewer' ? APART_M : 0;
      const q: P = near && near.d > 1 ? [p[0] - ((near.at[1] - p[1]) / near.d) * side, p[1] + ((near.at[0] - p[0]) / near.d) * side] : p, m = near && near.d > 1 ? find(q, APART_M) : near;
      if (!m) { if (kind !== 'storm') put(kind, PRIVATE_NOUN[kind], [WALL_M, WALL_M + PRIVATE_M].map((d): P => [q[0], q[1] + (kind === 'water' ? d : -d)])); }
      else {
        // A main right under the building: a short line from the wall to it, water to one side and sewer to the other.
        const k = m.d > 1 ? Math.min(WALL_M / m.d, 0.5) : 0, from: P = k ? [q[0] + (m.at[0] - q[0]) * k, q[1] + (m.at[1] - q[1]) * k] : [m.at[0] + Math.sign(side) * WALL_M, m.at[1] + WALL_M];
        put(kind, SERVICE_NOUN[kind], [from, m.at], known || (kind !== 'storm' && !!mains[kind].find(m.at, 1)));
      }
    }
  }
  return out;
}

function feature(id: string, kind: EstimateKind, name: string, path: LatLng[]): GisFeature {
  return {
    id, companyId: '', layer: kind, name, label: name, confidence: 'estimated',
    source: 'Ractify estimate from the street layout', status: ESTIMATE_NOTE, geometry: { kind: 'line', path }, details: { Basis: ESTIMATE_NOTE },
    connectedTo: [], documents: [], history: [], thirdParty: true,
  };
}
/** A line of one home (to a main, or to its own well or septic system), not a main in the street. */
export const isHomeLine = (f: Pick<GisFeature, 'name'>) => /service line|lateral|private/i.test(f.name);
/** A pipe drawn where no public system is known. */
export const isPossible = (f: Pick<GisFeature, 'name'>) => /^possible /i.test(f.name);
/** An estimated pipe: never a record, whatever else it carries. */
export const isEstimate = (f: Pick<GisFeature, 'id'>) => f.id.startsWith('est:');
