/**
 * Estimated pipes: likely water, sewer and storm lines where no publisher's record exists. They are laid out from the
 * street map and the buildings along it, and are never a utility record: they are kept apart from the public records
 * (own request, own ids, own style), are not counted in any coverage figure, and give way to every real record.
 *
 *   mains     along each street, private and service roads too: sewer in the middle, water to one side, storm to the other
 *   services  from each building to the main in the street it fronts, and to no other (serviceLines.ts), a recorded one
 *             or an estimated one. Most homes drain over the ground, so a storm line is never called more than possible
 *   possible  mains where no public system is known. Buildings there mostly have a well and a septic system, so they get
 *             no line of their own
 *
 * Water is laid out only inside a community water system's service area (EPA), a Census urban area or a town, sewer and storm only in Census urban
 * areas, cities, towns and villages. Mains and storm drains elsewhere are the possible ones.
 */
import type { GisFeature, LatLng } from './types';
import { ESTIMATE_VERSION, LIMITS, localMetres, Near, nearestOn, Surroundings, type Block, type HomeSpot, type Limits, type P, type Reason, type StreetPiece } from './serviceLines.js';

export type { Block, HomeSpot, StreetPiece } from './serviceLines.js';
export type EstimateKind = 'water' | 'sewer' | 'storm';
/** `reach`: metres around the tile for which every road and building is included. `parcels`: lot outlines, where a source has them. */
export interface EstimateTile { v: number; key: string; bbox: [number, number, number, number]; reach: number; streets: StreetPiece[]; blocks: Block[]; homes: HomeSpot[]; parcels?: [number, number][][] }

export const ESTIMATE_NOTE = 'Estimated from the street layout. Not a utility record. Call 811 before digging.';
/** Metres to the right of the street's own direction (west to east, or south to north). */
const SIDE: Record<EstimateKind, number> = { water: 4, sewer: 0, storm: -4 };
const NOUN: Record<EstimateKind, string> = { water: 'Water main', sewer: 'Sewer main', storm: 'Storm drain' };
const SERVICE_NOUN: Record<EstimateKind, string> = { water: 'Water service line', sewer: 'Sewer lateral', storm: 'Storm drain service line' };
/** A building's water line runs this far to one side of its middle and its sewer line to the other, with its storm line between them, so all can be seen. */
const APART_M = 2;
/** A recorded main this near a street stands for that street (the same distance the coverage figures use). */
export const COVERED_M = 30;
/** A recorded service line ending this near a home is that home's own. */
const SERVED_M = 20;
/** A septic record this near a building's middle is that building's own: records stand on the parcel or the address, not on the tank. */
const SEPTIC_M = 25, SEPTIC = /^septic /i;
const STEP_M = 10, SHORTEST_M = 20;
/** Recorded mains are looked for from the middle of a building, which may be this far behind its wall. */
const WALL_ROOM_M = 30;


/** The street turned west to east (or south to north), so neighbouring tiles put a pipe on the same side of it. Told from its
 *  own coordinates, not the tile's metres: rounding there turned streets at exactly 45 degrees one way in one tile and the other in the next. */
const directed = (c: [number, number][]): [number, number][] => { const a = c[0], b = c[c.length - 1], dx = (b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180) * (111_320 / 110_540), dy = b[1] - a[1]; return (Math.abs(dx) > Math.abs(dy) ? dx < 0 : dy < 0) ? [...c].reverse() : c; };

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

/** The stretches of a path with no recorded main beside them. */
function uncovered(path: P[], has: Near<number>): P[][] {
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

export interface Rejected { kind: EstimateKind; home: [number, number]; why: Reason }
/** `joined`: which building each line belongs to, for the checks. */
export interface Layout { features: GisFeature[]; joined: { id: string; home: [number, number] }[]; rejected: Rejected[] }
/** Which street each building fronts does not depend on the records, so it is worked out once for a tile. */
const known = new WeakMap<EstimateTile, { limits: Limits; around: Surroundings }>();

/** Estimated pipes of one tile, without the reasons why a building got no line. */
export const estimatePipes = (tile: EstimateTile, records: GisFeature[], ready: Record<EstimateKind, boolean>): GisFeature[] => layOutPipes(tile, records, ready).features;

/**
 * Estimated pipes of one tile. `records` are the public and company records loaded around it.
 * `ready` says which utilities have finished loading: nothing is estimated before the real records are in.
 */
export function layOutPipes(tile: EstimateTile, records: GisFeature[], ready: Record<EstimateKind, boolean>, limits: Limits = LIMITS): Layout {
  const [w, s, e, n] = tile.bbox, lng0 = (w + e) / 2, lat0 = (s + n) / 2, m = localMetres(lat0);
  const to = ([lng, lat]: [number, number]): P => [(lng - lng0) * m.x, (lat - lat0) * m.y], back = ([x, y]: P): LatLng => [lat0 + y / m.y, lng0 + x / m.x];
  const a = to([w, s]), b = to([e, n]), box: [number, number, number, number] = [a[0], a[1], b[0], b[1]], edge = tile.reach + COVERED_M, wide: typeof box = [box[0] - edge, box[1] - edge, box[2] + edge, box[3] + edge];
  let here = known.get(tile); if (here?.limits !== limits) known.set(tile, here = { limits, around: new Surroundings(tile.streets, tile.blocks, tile.homes, tile.parcels ?? [], tile.reach, limits, to, [box[0] - tile.reach, box[1] - tile.reach, box[2] + tile.reach, box[3] + tile.reach]) });
  const { around } = here;
  // Recorded mains, and the estimated ones by the road they run in.
  const mains = { water: new Near<number>(40), sewer: new Near<number>(40), storm: new Near<number>(40) }, laid = { water: new Map<number, P[][]>(), sewer: new Map<number, P[][]>(), storm: new Map<number, P[][]>() };
  const services = { water: new Near<number>(40), sewer: new Near<number>(40) }, septic: P[] = [];
  for (const f of records) {
    if ((f.layer !== 'water' && f.layer !== 'sewer' && f.layer !== 'storm') || f.id.startsWith('est:')) continue;
    if (f.geometry.kind === 'point') { if (f.layer === 'sewer' && SEPTIC.test(f.reference?.noun ?? '')) septic.push(to([f.geometry.at[1], f.geometry.at[0]])); continue; }
    if (f.geometry.kind !== 'line') continue;
    const what = `${f.reference?.noun ?? ''} ${f.name}`; if (PASSING.test(what) || SEPTIC.test(f.reference?.noun ?? '')) continue;
    const path = f.geometry.path.map(([lat, lng]) => to([lng, lat]));
    if (f.layer !== 'storm' && SERVICE.test(what)) services[f.layer].add(path, 0); else mains[f.layer].add(path, 0);
  }
  const features: GisFeature[] = [], rejected: Rejected[] = [], joined: Layout['joined'] = [];
  const put = (kind: EstimateKind, noun: string, path: P[], sure: boolean) => features.push(feature(`est:${kind}:v${ESTIMATE_VERSION}:${tile.key}:${features.length}`, kind, sure ? `Estimated ${noun.toLowerCase()}` : `Possible ${noun.toLowerCase()}`, path.map(back)));
  for (const kind of ['sewer', 'water', 'storm'] as const) {
    if (!ready[kind]) continue;
    for (const { piece } of around.roads) {
      if (piece.only === 'barrier') continue;
      const line = offsetPath(directed(piece.c).map(to), SIDE[kind]); if (line.length < 2) continue;
      if (!line.some((p, i) => i && Math.max(p[0], line[i - 1][0]) >= wide[0] && Math.min(p[0], line[i - 1][0]) <= wide[2] && Math.max(p[1], line[i - 1][1]) >= wide[1] && Math.min(p[1], line[i - 1][1]) <= wide[3])) continue;
      for (const free of uncovered(line, mains[kind])) {
        const l = laid[kind].get(piece.id); if (l) l.push(free); else laid[kind].set(piece.id, [free]);
        for (const own of clipPath(free, box)) put(kind, NOUN[kind], own, kind === 'water' ? piece.w : piece.u);
      }
    }
  }
  for (const kind of ['water', 'sewer', 'storm'] as const) {
    if (!ready[kind]) continue;
    for (const spot of around.spots) {
      const { p, home } = spot; if (kind !== 'storm' && services[kind].find(p, SERVED_M)) continue;
      const no = (why: Reason) => rejected.push({ kind, home: home.c, why });
      const served = kind === 'water' ? home.w : home.u, inGround = kind === 'sewer' && septic.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= SEPTIC_M);
      if (inGround || (!served && mains[kind].empty)) { no('no public system known here'); continue; }
      let recorded = false;
      const line = around.connect(spot, (q, { road, d }) => {
        const real = mains[kind].empty ? null : mains[kind].find(q, Math.min(limits.maxM, d + COVERED_M) + WALL_ROOM_M, (at) => around.inRoad(at, road, COVERED_M));
        let best = real ? { at: real.at, d: real.d } : null; recorded = !!real;
        if (served) for (const path of laid[kind].get(road.piece.id) ?? []) for (let i = 1; i < path.length; i++) { const x = nearestOn(q, path[i - 1], path[i]); if (!best || x.d < best.d) { best = x; recorded = false; } }
        return best?.at ?? null;
      }, kind === 'water' ? -APART_M : kind === 'sewer' ? APART_M : 0);
      // Nothing is drawn that does not pass the gate, whatever was worked out above.
      const drawn = typeof line === 'string' ? null : [line.from, line.to].map(back), front = around.front(spot), stop = !drawn ? null : typeof front === 'string' ? front : around.gate(spot, { from: to([drawn[0][1], drawn[0][0]]), to: to([drawn[1][1], drawn[1][0]]) }, front);
      if (typeof line !== 'string' && stop) no(stop);
      else if (typeof line === 'string') no(!served && line === 'no main in its street' ? 'no public system known here' : line);
      else { put(kind, SERVICE_NOUN[kind], [line.from, line.to], kind !== 'storm' && (served || recorded)); joined.push({ id: features[features.length - 1].id, home: home.c }); }
    }
  }
  return { features, joined, rejected };
}

function feature(id: string, kind: EstimateKind, name: string, path: LatLng[]): GisFeature {
  return {
    id, companyId: '', layer: kind, name, label: name, confidence: 'estimated',
    source: 'Ractify estimate from the street layout', status: ESTIMATE_NOTE, geometry: { kind: 'line', path }, details: { Basis: ESTIMATE_NOTE },
    connectedTo: [], documents: [], history: [], thirdParty: true,
  };
}
/** A line of one building, not a main in the street. */
export const isHomeLine = (f: Pick<GisFeature, 'name'>) => /service line|lateral/i.test(f.name);
/** A pipe drawn where no public system is known. */
export const isPossible = (f: Pick<GisFeature, 'name'>) => /^possible /i.test(f.name);
/** An estimated pipe: never a record, whatever else it carries. */
export const isEstimate = (f: Pick<GisFeature, 'id'>) => f.id.startsWith('est:');
