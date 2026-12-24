/**
 * The one place that decides where a building's estimated water, sewer and storm lines run. Every utility uses it.
 *
 *   1. front    the street the building fronts: the one its address names, else the nearest, if nothing stands in between
 *   2. connect  the closest point of the main in that street, and of no other street
 *   3. reject   a line through another building, over a different road, through another house's lot, or too long
 *   4. gate     the finished line, as it would be drawn, is tested once more against everything around it, without the
 *               index or anything worked out before. Missing data never passes: no outline, no roads or a stretch that
 *               was not read means no line
 *
 * When any of this fails no line is drawn: there is no second choice of street. Everything is measured in metres on a
 * plane laid at the tile itself, true to about one part in a thousand from Hawaii to northern Alaska.
 */
import { likeStreet, sameStreet } from './streetNames.js';

export type P = [number, number]; // metres, x east and y north
type Ring = [number, number][]; // [lng, lat]

/** Raised whenever the lines are laid out differently. Tiles of another version are never drawn, wherever they were kept. */
export const ESTIMATE_VERSION = 4;

/** All in metres. `maxM` is the longest line ever drawn (long rural drives); `marginM` is added to the way to the street. */
export interface Limits { maxM: number; marginM: number; yardM: number }
export const LIMITS: Limits = { maxM: 300, marginM: 15, yardM: 3 };

/** A piece of road. `only`: a barrier no line may cross and no main runs in (motorways, ramps, alleys), or a road with a main that no house is taken to front (dirt tracks). */
export interface StreetPiece { id: number; c: Ring; w: boolean; u: boolean; n?: string[]; only?: 'barrier' | 'main' }
/** A building's outline. `home`: homes, shops, schools and the like, not sheds, garages or barns. `guess`: nobody has an outline, only an
 * address: it stands in the way of other lines and gets none itself. `of`: a separate part of that building. */
export interface Block { r: Ring; home?: boolean; guess?: boolean; of?: number }
/** `a`: the streets its address names. `b`: its own outline in `blocks`. */
export interface HomeSpot { c: [number, number]; w: boolean; u: boolean; a?: string[]; b?: number }

export type Reason = 'no public system known here' | 'no street in reach' | 'address on another street' | 'another building in the way' | 'a different road in the way' | 'the lot of another house' | 'too long for the lot' | 'no main in its street' | 'building outlines missing here' | 'road data missing here' | 'only the end of another street is near' | 'two streets equally near and no clear address';

/** Metres in one degree of longitude and of latitude, on the WGS84 ellipsoid. */
export function localMetres(lat: number): { x: number; y: number } {
  const f = (lat * Math.PI) / 180;
  return { x: 111_412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f) + 0.118 * Math.cos(5 * f), y: 111_132.92 - 559.82 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f) - 0.0023 * Math.cos(6 * f) };
}

export const nearestOn = (p: P, a: P, b: P): { at: P; d: number } => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  const at: P = [a[0] + t * dx, a[1] + t * dy]; return { at, d: Math.hypot(p[0] - at[0], p[1] - at[1]) };
};
/** Where a-b crosses c-d, as the part of the way from a to b; null when it does not. */
function crossing(a: P, b: P, c: P, d: P): number | null {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], k = rx * sy - ry * sx; if (!k) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / k, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}
const inRing = (p: P, r: P[]) => { let on = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; };

export interface Found<T> { at: P; d: number; tag: T }
/** The spatial index: line segments filed by square, so each question looks only at what is near. */
export class Near<T = undefined> {
  private cells = new Map<number, { a: P; b: P; tag: T }[]>();
  /** `box`: only pieces that touch it are kept; a long road runs through many tiles, and each needs only its own stretch. */
  constructor(private size: number, private box?: [number, number, number, number]) {}
  private key = (x: number, y: number) => (x + 1_000_000) * 4_000_000 + y + 1_000_000;
  get empty() { return !this.cells.size; }
  add(path: P[], tag: T) {
    const s = this.size, c = this.box;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], w = Math.min(a[0], b[0]), e = Math.max(a[0], b[0]), so = Math.min(a[1], b[1]), n = Math.max(a[1], b[1]);
      if (c && (e < c[0] || w > c[2] || n < c[1] || so > c[3])) continue;
      const piece = { a, b, tag };
      for (let x = Math.floor(w / s); x <= Math.floor(e / s); x++) for (let y = Math.floor(so / s); y <= Math.floor(n / s); y++) { const k = this.key(x, y), l = this.cells.get(k); if (l) l.push(piece); else this.cells.set(k, [piece]); }
    }
  }
  /** The nearest point within `max` that `ok` accepts, looked for from the middle outwards. */
  find(p: P, max: number, ok?: (at: P, tag: T) => boolean): Found<T> | null {
    let best: Found<T> | null = null; const s = this.size, far = Math.ceil(max / s), cx = Math.floor(p[0] / s), cy = Math.floor(p[1] / s);
    for (let r = 0; r <= far; r++) {
      if (best && best.d <= (r - 1) * s) break;
      for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y += r && Math.abs(x - cx) !== r ? 2 * r : 1) {
        const l = this.cells.get(this.key(x, y)); if (l) for (const g of l) { const n = nearestOn(p, g.a, g.b); if (n.d <= max && (!best || n.d < best.d) && (!ok || ok(n.at, g.tag))) best = { ...n, tag: g.tag }; }
      }
    }
    return best;
  }
  /** Everything filed in the squares a box touches. */
  *within(w: number, s: number, e: number, n: number): Generator<{ a: P; b: P; tag: T }> {
    const z = this.size; for (let x = Math.floor(w / z); x <= Math.floor(e / z); x++) for (let y = Math.floor(s / z); y <= Math.floor(n / z); y++) { const l = this.cells.get(this.key(x, y)); if (l) yield* l; }
  }
}

interface Shape { r: P[]; home: boolean; guess: boolean; mid: P; box: [number, number, number, number] }
interface Road { piece: StreetPiece; path: P[] }
export interface Spot { p: P; own: number[]; home: HomeSpot }
export interface Front { road: Road; d: number }
export interface Line { from: P; to: P }

/** A building's three lines leave its wall side by side; where something is in the way they step along the wall together. */
const STEPS = [0, 6, -6, 12, -12, 18, -18];
/** Lines of a building without an outline start this far from its middle. */
const WALL_M = 7;
/** How far an ordinary house stands from its street, middle to middle. An unnamed lane this near is where a house stands, whatever street its address names. */
const BESIDE_M = 40;
/** Two streets this equally far from a house: which one it fronts cannot be told from the distance. */
const TIE_M = 3;
const bounds = (r: P[]): [number, number, number, number] => { let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity; for (const [x, y] of r) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); } return [w, s, e, n]; };
const mid = (r: P[]): P => { const [w, s, e, n] = bounds(r); return [(w + e) / 2, (s + n) / 2]; };

/** A point well inside an outline: the middle of its widest part, on the best of a few lines across it. */
function inner(r: P[]): P {
  let best: P = r[0], most = 0; const ys = r.map((p) => p[1]), lo = Math.min(...ys), hi = Math.max(...ys);
  for (let k = 1; k < 10; k++) {
    const y = lo + ((hi - lo) * k) / 10, xs: number[] = [];
    for (let i = 1; i < r.length; i++) { const a = r[i - 1], b = r[i]; if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])); }
    xs.sort((a, b) => a - b); for (let i = 1; i < xs.length; i += 2) if (xs[i] - xs[i - 1] > most) { most = xs[i] - xs[i - 1]; best = [(xs[i] + xs[i - 1]) / 2, y]; }
  }
  return best;
}

/** The roads, buildings and lots around one tile, and the rules for a line among them. */
export class Surroundings {
  readonly roads: Road[]; readonly spots: Spot[];
  private shapes: Shape[]; private walls = new Near<number>(20); private ways = new Near<number>(40); private lots: P[][];
  private fronts = new Map<Spot, Front | Reason>(); private named = new Map<string, Set<number>>();
  constructor(streets: StreetPiece[], blocks: Block[], homes: HomeSpot[], parcels: Ring[], private reach: number, private limits: Limits, to: (c: [number, number]) => P, private read?: [number, number, number, number]) {
    this.roads = streets.filter((s) => s.c.length > 1).map((piece) => ({ piece, path: piece.c.map(to) }));
    this.roads.forEach((r, i) => this.ways.add(r.path, i));
    this.shapes = blocks.map((b) => { const r = b.r.map(to); return { r, home: !!b.home, guess: !!b.guess, mid: mid(r), box: bounds(r) }; });
    const parts = new Map<number, number[]>(); blocks.forEach((b, i) => { if (b.of !== undefined) parts.set(b.of, [...(parts.get(b.of) ?? []), i]); });
    this.shapes.forEach((s, i) => this.walls.add(s.r, i));
    this.lots = parcels.map((r) => r.map(to));
    this.spots = homes.map((home) => { const shape = home.b === undefined ? undefined : this.shapes[home.b], c = to(home.c), p = shape && !inRing(c, shape.r) ? inner(shape.r) : c, own = new Set(home.b === undefined ? [] : [home.b, ...(parts.get(home.b) ?? [])]); for (const g of this.walls.within(p[0] - 60, p[1] - 60, p[0] + 60, p[1] + 60)) if (!own.has(g.tag) && inRing(p, this.shapes[g.tag].r)) own.add(g.tag); return { p, own: [...own], home }; });
  }
  private same = (a: Road, b: Road) => a.piece.id === b.piece.id || !!a.piece.n?.some((x) => b.piece.n?.some((y) => sameStreet(x, y)));

  /** What stops a line from a building to a point of a road, or null. `length` is the longest it may be. */
  private stopped(s: Spot, l: Line, road: Road, length: number): { why: Reason; by?: Shape } | null {
    const { from: a, to: b } = l, w = Math.min(a[0], b[0]), e = Math.max(a[0], b[0]), so = Math.min(a[1], b[1]), n = Math.max(a[1], b[1]), Y = this.limits.yardM;
    // Half a metre beyond the end too: a main that runs under a neighbour's wall is not joined there.
    const D = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, z: P = [b[0] + ((b[0] - a[0]) / D) * 0.5, b[1] + ((b[1] - a[1]) / D) * 0.5];
    for (const g of this.walls.within(w - 0.5, so - 0.5, e + 0.5, n + 0.5)) if (!s.own.includes(g.tag) && crossing(a, z, g.a, g.b) !== null) return { why: 'another building in the way', by: this.shapes[g.tag] };
    for (const g of this.ways.within(w, so, e, n)) if (!this.same(this.roads[g.tag], road) && crossing(a, b, g.a, g.b) !== null) return { why: 'a different road in the way' };
    if (this.lots.length) { for (const r of this.lots) if (!inRing(s.p, r) && this.shapes.some((x, i) => x.home && !s.own.includes(i) && inRing(x.mid, r)) && (inRing(a, r) || r.some((v, i) => i > 0 && crossing(a, b, r[i - 1], v) !== null))) return { why: 'the lot of another house' }; }
    // No parcels: a line that passes a neighbour's wall this closely, beside it and not in front of it, runs through the neighbour's lot.
    else for (const g of this.walls.within(w - Y, so - Y, e + Y, n + Y)) {
      const x = this.shapes[g.tag]; if (!x.home || s.own.includes(g.tag)) continue;
      const L = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = L ? ((x.mid[0] - a[0]) * (b[0] - a[0]) + (x.mid[1] - a[1]) * (b[1] - a[1])) / L : 0;
      if (t > 0 && t < 1 && (nearestOn(g.a, a, b).d < Y || nearestOn(g.b, a, b).d < Y || nearestOn(a, g.a, g.b).d < Y || nearestOn(b, g.a, g.b).d < Y)) return { why: 'the lot of another house' };
    }
    return Math.hypot(b[0] - a[0], b[1] - a[1]) > Math.min(length, this.limits.maxM) ? { why: 'too long for the lot' } : null;
  }
  /** From the building's wall to a point outside it. */
  private leave(s: Spot, q: P, at: P, side: number): Line {
    let last = -1; for (const i of s.own) { const r = this.shapes[i].r; for (let k = 1; k < r.length; k++) { const t = crossing(q, at, r[k - 1], r[k]); if (t !== null && t > last) last = t; } }
    const d = Math.hypot(at[0] - q[0], at[1] - q[1]);
    if (last < 0 && !s.own.length && d > 1) last = Math.min(WALL_M / d, 0.5);
    // The main runs under the building: a short line from the nearest wall. Without an outline, one beside it.
    if (last < 0 && s.own.length) { let best = { at, d: Infinity }; for (const i of s.own) { const r = this.shapes[i].r; for (let k = 1; k < r.length; k++) { const n = nearestOn(at, r[k - 1], r[k]); if (n.d < best.d) best = n; } } return { from: best.at, to: at }; }
    if (last < 0) return { from: [at[0] + Math.sign(side) * WALL_M, at[1] + WALL_M], to: at };
    return { from: [q[0] + (at[0] - q[0]) * last, q[1] + (at[1] - q[1]) * last], to: at };
  }
  /** The first clear line to a target, stepping along the wall that faces it. */
  private reachFrom(s: Spot, road: Road, target: (q: P) => P | null, length: number, side: number, none: Reason, steps = STEPS): Line | { why: Reason; by?: Shape } {
    const first = target(s.p); if (!first) return { why: none };
    const d = Math.hypot(first[0] - s.p[0], first[1] - s.p[1]), ux = d > 1 ? (first[0] - s.p[0]) / d : 0, uy = d > 1 ? (first[1] - s.p[1]) / d : 0; let why: { why: Reason; by?: Shape } | null = null;
    for (const step of steps) {
      const k = step + side, q: P = [s.p[0] - uy * k, s.p[1] + ux * k];
      if (step && (d <= 1 || !s.own.some((i) => inRing(q, this.shapes[i].r)))) continue;
      const at = target(q); if (!at) continue;
      const line = this.leave(s, q, at, side), no = this.stopped(s, line, road, length); if (!no) return line;
      why ??= no;
    }
    return why ?? { why: none };
  }
  private onRoad = (road: Road) => (q: P): P => { let best: { at: P; d: number } | null = null; for (let i = 1; i < road.path.length; i++) { const n = nearestOn(q, road.path[i - 1], road.path[i]); if (!best || n.d < best.d) best = n; } return best!.at; };

  /** The roads an address names: under that name, else under one spelled much like it. */
  private called(names: string[]): Set<number> {
    const key = names.join('|'), had = this.named.get(key); if (had) return had;
    const by = (like: (a: string, b: string) => boolean) => new Set(this.roads.flatMap((r, i) => (r.piece.n?.some((x) => names.some((y) => like(x, y))) ? [i] : [])));
    let out = by(sameStreet); if (!out.size) out = by(likeStreet); this.named.set(key, out); return out;
  }
  /** The street a building fronts, or why none can be told. */
  front(s: Spot): Front | Reason {
    const had = this.fronts.get(s); if (had) return had;
    const out = this.lookFor(s); this.fronts.set(s, out); return out;
  }
  private lookFor(s: Spot): Front | Reason {
    const far = Math.min(this.reach, this.limits.maxM + WALL_M), names = s.home.a ?? [];
    const near = new Map<number, number>();
    for (const g of this.ways.within(s.p[0] - far, s.p[1] - far, s.p[0] + far, s.p[1] + far)) { if (this.roads[g.tag].piece.only) continue; const { d } = nearestOn(s.p, g.a, g.b); if (d <= far && d < (near.get(g.tag) ?? Infinity)) near.set(g.tag, d); }
    const list = [...near].sort((a, b) => a[1] - b[1]); if (!list.length) return 'no street in reach';
    const mine = names.length ? this.called(names) : undefined;
    let own = mine?.size ? list.filter(([i]) => mine.has(i)) : [], why: Reason | null = null;
    const unnamed = (i: number) => !this.roads[i].piece.n?.length, [first, d0] = list[0];
    // Parks and complexes are addressed to the road outside; their homes stand on a private lane.
    if (own.length && unnamed(first) && d0 <= BESIDE_M && own[0][1] > Math.max(BESIDE_M, 2 * d0)) own = [];
    // Without an address, a house beside the end of a cul-de-sac may as well back onto it: where another street is near too, neither is taken.
    if (!own.length && this.atItsEnd(s.p, first) && list.some(([i, d]) => d <= Math.max(BESIDE_M, 2 * d0) && !this.same(this.roads[i], this.roads[first]))) return 'only the end of another street is near';
    // A big or odd-shaped building's middle and its walls can point at different streets.
    if (!own.length) {
      const d1 = this.wallTo(s, first), size = Math.max(0, ...s.own.flatMap((k) => this.shapes[k].r.map((p) => Math.hypot(p[0] - s.p[0], p[1] - s.p[1])))); // no wall is nearer to a road than the middle less this
      if (list.some(([i, d]) => d - size < d1 && !this.same(this.roads[i], this.roads[first]) && !this.meet(i, first) && this.wallTo(s, i) < d1)) return 'two streets equally near and no clear address';
    }
    if (!names.length && list.some(([i, d]) => d - d0 < TIE_M && !this.same(this.roads[i], this.roads[first]) && !this.meet(i, first))) return 'two streets equally near and no clear address';
    const lane = names.length > 0 && !own.length;
    // Without an address only the nearest street in plain sight will do: any other one would be a guess.
    const tried = own.length ? own : [list[0]];
    for (const [i, d] of tried) {
      const road = this.roads[i], got = this.reachFrom(s, road, this.onRoad(road), Infinity, 0, 'no street in reach', own.length ? STEPS : [0]);
      if ('to' in got) return lane && (!unnamed(i) || d > BESIDE_M) ? 'address on another street' : { road, d: Math.hypot(got.to[0] - got.from[0], got.to[1] - got.from[1]) };
      why ??= got.why;
    }
    return why ?? 'no street in reach';
  }

  /** From a building's walls to a road. */
  private wallTo(s: Spot, i: number): number { let d = Infinity; const c = this.roads[i].path; for (const k of s.own) for (const p of this.shapes[k].r) for (let j = 1; j < c.length; j++) d = Math.min(d, nearestOn(p, c[j - 1], c[j]).d); for (const k of s.own) { const r = this.shapes[k].r; for (let j = 1; j < r.length; j++) for (const p of c) d = Math.min(d, nearestOn(p, r[j - 1], r[j]).d); } return d; }
  /** Two unnamed pieces of one lane, end to end. */
  private meet(i: number, j: number): boolean { const a = this.roads[i], b = this.roads[j], ends = (x: Road) => [x.path[0], x.path[x.path.length - 1]]; return !a.piece.n?.length && !b.piece.n?.length && ends(a).some((p) => ends(b).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1)); }
  /** Whether the nearest point of a road is its dead end. */
  private atItsEnd(p: P, i: number): boolean {
    const path = this.roads[i].path, at = this.onRoad(this.roads[i])(p), tip = [path[0], path[path.length - 1]].find((x) => Math.hypot(x[0] - at[0], x[1] - at[1]) < 0.5); if (!tip) return false;
    if (Math.hypot(path[0][0] - path[path.length - 1][0], path[0][1] - path[path.length - 1][1]) < 1) return false; // a loop
    for (const g of this.ways.within(tip[0] - 1, tip[1] - 1, tip[0] + 1, tip[1] + 1)) if (g.tag !== i && nearestOn(tip, g.a, g.b).d < 1) return false;
    return true;
  }
  /**
   * The last test before a line is drawn, for every utility. `l` is read back from the drawn coordinates. It looks at every
   * building and road around, not at the index, and answers null only when there was something to test against.
   */
  gate(s: Spot, l: Line, front: Front): Reason | null {
    const { from: a, to: b } = l, shape = s.home.b === undefined ? undefined : this.shapes[s.home.b], w = Math.min(a[0], b[0]), e = Math.max(a[0], b[0]), so = Math.min(a[1], b[1]), n = Math.max(a[1], b[1]);
    if (!shape || shape.guess) return 'building outlines missing here';
    if (!this.roads.length || ![...a, ...b].every(Number.isFinite)) return 'road data missing here';
    if (this.read && (w < this.read[0] || so < this.read[1] || e > this.read[2] || n > this.read[3])) return 'road data missing here';
    for (let i = 0; i < this.shapes.length; i++) {
      const { r, box: x } = this.shapes[i]; if (x[0] > e || x[2] < w || x[1] > n || x[3] < so || s.own.includes(i)) continue;
      if (inRing(a, r) || inRing(b, r) || r.some((v, k) => k > 0 && crossing(a, b, r[k - 1], v) !== null)) return 'another building in the way';
    }
    let end = { d: Infinity, mine: false };
    for (const road of this.roads) {
      const mine = this.same(road, front.road); let d = Infinity;
      for (let k = 1; k < road.path.length; k++) { const p = road.path[k - 1], q = road.path[k]; d = Math.min(d, nearestOn(b, p, q).d); if (!mine && crossing(a, b, p, q) !== null) return 'a different road in the way'; }
      if (d < end.d - 0.05 || (mine && d <= end.d + 0.05)) end = { d: Math.min(d, end.d), mine };
    }
    if (!end.mine) return 'no main in its street';
    return Math.hypot(b[0] - a[0], b[1] - a[1]) > Math.min(front.d + this.limits.marginM + 0.1, this.limits.maxM) ? 'too long for the lot' : null;
  }

  /** The line of one building to the main in the street it fronts. `mains` finds the closest point of that main. */
  connect(s: Spot, main: (q: P, front: Front) => P | null, side: number): Line | Reason {
    const f = this.front(s); if (typeof f === 'string') return f;
    const got = this.reachFrom(s, f.road, (q) => main(q, f), f.d + this.limits.marginM, side, 'no main in its street');
    return 'to' in got ? got : got.why;
  }
  /** Whether a point of a recorded main lies in this road and not in one that crosses or runs beside it. */
  inRoad(at: P, road: Road, within: number): boolean {
    const best = this.ways.find(at, within); if (!best) return false;
    if (this.same(this.roads[best.tag], road)) return true;
    const own = this.onRoad(road)(at); return Math.hypot(at[0] - own[0], at[1] - own[1]) <= best.d + 0.01;
  }
}
