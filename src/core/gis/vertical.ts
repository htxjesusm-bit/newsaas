import { depthOf, FT_PER_M } from './depth';
import type { GisFeature, LatLng } from './types';

/**
 * Where an underground line sits vertically, for the 3D map, from what its record states. Nothing is invented:
 *
 *  1. measured / design depth on the record (depthM, depth profile): depth to top of pipe below the ground;
 *  2. rim minus invert: the pipe's invert elevations and the rim (ground) elevation of a structure at its end from
 *     the same provider. Both are in the provider's own vertical datum, so their difference is a real depth whatever
 *     that datum is (Houston publishes "city datum" without naming it, so its inverts are never compared with the
 *     terrain model directly). With a rim at one end only, the other end follows the invert slope;
 *  3. a burial depth / cover attribute with a stated unit;
 *  4. invert or crown elevations stated in NAVD 88, the datum of the US terrain model (USGS 3DEP), compared with it
 *     directly; the terrain model's own accuracy (about a meter) applies;
 *  5. otherwise a typical depth for the asset type, always marked estimated (depth.ts).
 *
 * Invert is the inside bottom of the pipe, crown the top; depth to top is cover. They are never confused here:
 * everything is converted to the elevation of the pipe's center line.
 */
export type VerticalBasis = 'measured' | 'rim_invert' | 'record_depth' | 'navd88' | 'estimated';

export const BASIS_LABEL: Record<VerticalBasis, string> = {
  measured: 'Depth on record',
  rim_invert: 'From rim and invert elevations',
  record_depth: 'Depth attribute on record',
  navd88: 'From NAVD 88 elevations',
  estimated: 'Estimated (typical depth, not from records)',
};

export interface PipeVertical {
  basis: VerticalBasis;
  /** Plain-language account of the numbers used. */
  note: string;
  /**
   * Center line height at each vertex of the path, given the ground elevation (meters, terrain model) at each vertex.
   * Ground comes from the map's terrain; the record supplies depths or differences only (except NAVD 88).
   */
  centerZ: (ground: number[]) => number[];
  /** Depth to top of pipe at the first and last vertex, meters, where the record states it. */
  coverM?: [number, number];
  diameterM: number;
  /** The record states the size (else a nominal size for drawing, see diameterNote). */
  diameterStated: boolean;
  diameterNote: string;
}

const NUM = /(-?\d+(?:\.\d+)?)/;
type Unit = 'm' | 'ft' | 'in' | 'mm' | 'cm';
const TO_M: Record<Unit, number> = { m: 1, ft: 1 / FT_PER_M, in: 0.0254, mm: 0.001, cm: 0.01 };

function unitIn(text: string): Unit | null {
  const t = text.toLowerCase();
  // Whole words first ("depth in feet" is feet), then abbreviations and symbols.
  if (/millimet/.test(t)) return 'mm';
  if (/centimet/.test(t)) return 'cm';
  if (/\b(feet|foot)\b/.test(t)) return 'ft';
  if (/\binch(es)?\b/.test(t)) return 'in';
  if (/\b(meters?|metres?)\b/.test(t)) return 'm';
  if (/\bmm\b/.test(t)) return 'mm';
  if (/\bcm\b/.test(t)) return 'cm';
  if (/(\bft\b|_ft\b|')/.test(t)) return 'ft';
  if (/(\bin\b|")/.test(t)) return 'in';
  if (/(\bm\b|_m\b)/.test(t)) return 'm';
  return null;
}

/** A length in meters from a value and its field name; the unit must be stated in one of them, else null. */
export function lengthM(value: string, key: string, assume?: Unit): number | null {
  const m = NUM.exec(value.replace(/,/g, ''));
  if (!m) return null;
  const unit = unitIn(value.replace(NUM, ' ')) ?? unitIn(key.replace(/[_-]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')) ?? assume ?? null;
  return unit ? Number(m[1]) * TO_M[unit] : null;
}

const entries = (f: GisFeature) => Object.entries(f.details ?? {}).filter(([, v]) => typeof v === 'string' && v.trim() !== '');
const find = (f: GisFeature, re: RegExp, not?: RegExp) => entries(f).find(([k]) => re.test(k) && !(not && not.test(k)));

const DIAM = /diam|^dia$|width \/ diameter|pipe_?size|nom\w*_?size|^size$/i;
/** Nominal sizes for drawing only when the record has none (stated as such). */
const NOMINAL_IN: Partial<Record<string, number>> = { water: 8, sewer: 8, storm: 18, gas: 4, pipeline: 8, fiber_route: 2, conduit: 2, duct_bank: 4, bore_path: 2, telecom: 2, electric: 4 };

export function pipeDiameter(f: GisFeature): { m: number; stated: boolean; note: string } {
  const hit = find(f, DIAM);
  if (hit) {
    // US utility records give pipe sizes in nominal inches; a bare number in a size field is read that way.
    const m = lengthM(hit[1], hit[0], 'in');
    if (m && m > 0.005 && m < 6) {
      const stated = unitIn(hit[1].replace(NUM, ' ')) ?? unitIn(hit[0]);
      return { m, stated: true, note: `${hit[1]}${stated ? '' : ' (no unit on record; read as inches)'} from "${hit[0]}"` };
    }
  }
  const nominal = NOMINAL_IN[f.layer] ?? 4;
  return { m: nominal * 0.0254, stated: false, note: `size not on record; drawn at a nominal ${nominal} in` };
}

const UP_INV = /\b(up(stream)?|us|start|from)\b.*\b(invert|inv|elev(ation)?)\b|^(up|us)_?inv|^upelev/i;
const DN_INV = /\b(down(stream)?|ds|dn|end|to)\b.*\b(invert|inv|elev(ation)?)\b|^(down|ds|dn)_?inv|^downelev/i;
const CROWN = /crown/i;
const RIM = /\b(rim|ground|surface|top)\b.*\belev|^rim/i;
const DEPTH_ANY = /depth|\bcover\b|bury|burial/i;
/** What a depth field measures to, from its name. */
export function depthReference(key: string): 'invert' | 'center' | 'top' | 'unstated' {
  const k = key.replace(/[_-]/g, ' ').toLowerCase();
  if (/invert|bottom/.test(k)) return 'invert';
  if (/center|centre|centerline|\bcl\b|\bc\/l\b/.test(k)) return 'center';
  if (/crown|\btop\b|cover|soffit/.test(k)) return 'top';
  return 'unstated';
}
const NAVD88 = /navd\s*-?\s*88/i;

const dist = (a: LatLng, b: LatLng) => Math.hypot((a[1] - b[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180), (a[0] - b[0]) * 110540);
/** Cumulative distance along a path, meters. */
export function stations(path: LatLng[]): number[] {
  const s = [0];
  for (let i = 1; i < path.length; i++) s.push(s[i - 1] + dist(path[i - 1], path[i]));
  return s;
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Structures from the same publisher are in the same vertical datum; anything else is not compared. */
function samePublisher(a: GisFeature, b: GisFeature): boolean {
  if (a.reference && b.reference) return a.reference.provider === b.reference.provider;
  if (!a.reference && !b.reference) return !!a.importId && a.importId === b.importId;
  return false;
}

/** The structure (manhole, inlet) whose rim elevation is stated, within 2 m of a line end, from the same publisher,
 * with its own invert / flow-line elevation where stated (meters, publisher's datum). */
function rimAt(end: LatLng, line: GisFeature, points: GisFeature[]): { m: number; inv: number | null; name: string } | null {
  let best: { d: number; m: number; inv: number | null; name: string } | null = null;
  for (const p of points) {
    if (p.geometry.kind !== 'point' || !samePublisher(line, p)) continue;
    const d = dist(end, p.geometry.at);
    if (d > 2 || (best && d >= best.d)) continue;
    const hit = find(p, RIM);
    const m = hit ? lengthM(hit[1], hit[0]) : null;
    if (m === null) continue;
    const ih = find(p, /\b(invert|flow)\b.*\belev|^(invert|flow)_?elev|^flowelev/i, RIM);
    best = { d, m, inv: ih ? lengthM(ih[1], ih[0]) : null, name: p.name };
  }
  return best;
}

/** Lines drawn as 3D pipes (and so hidden as flat lines in 3D): every underground line type, unless its record
 * places it overhead; electric and telecom only where the record says underground (they are often aerial). */
export function drawsAsPipe(f: GisFeature): boolean {
  return f.geometry.kind === 'line' && f.geometry.path.length >= 2 && depthOf(f) !== null;
}

const ftTxt = (m: number) => `${(m * FT_PER_M).toFixed(1)} ft`;

/** Vertical placement of an underground line, or null when it is not placed underground (aerial, unknown type). */
export function pipeVertical(f: GisFeature, points: GisFeature[] = []): PipeVertical | null {
  if (f.geometry.kind !== 'line' || f.geometry.path.length < 2) return null;
  const path = f.geometry.path;
  const st = stations(path);
  const len = st[st.length - 1] || 1;
  const d = pipeDiameter(f);
  const r = d.m / 2;
  const base = { diameterM: d.m, diameterStated: d.stated, diameterNote: d.note };
  const typical = depthOf(f);
  if (!typical) return null; // aerial or a type with no underground placement on record

  // 1. Measured or design depth on the record (depth to top).
  if (typeof f.depthM === 'number') {
    const c = f.depthM;
    return { ...base, basis: 'measured', note: `Depth to top ${ftTxt(c)} (${f.depthSource ?? 'recorded'})`, coverM: [c, c], centerZ: (g) => g.map((z) => z - c - r) };
  }
  if (f.depthProfile?.length) {
    const prof = [...f.depthProfile].sort((a, b) => a.stationM - b.stationM);
    const at = (s: number) => {
      if (s <= prof[0].stationM) return prof[0].depthM;
      for (let i = 1; i < prof.length; i++) if (s <= prof[i].stationM) return lerp(prof[i - 1].depthM, prof[i].depthM, (s - prof[i - 1].stationM) / (prof[i].stationM - prof[i - 1].stationM || 1));
      return prof[prof.length - 1].depthM;
    };
    return { ...base, basis: 'measured', note: `Depth profile: ${prof.length} station${prof.length === 1 ? '' : 's'} (${[...new Set(prof.map((p) => p.source))].join(', ')})`, coverM: [at(0), at(len)], centerZ: (g) => g.map((z, i) => z - at(st[i]) - r) };
  }

  // 2. Invert (or crown) elevations, related to the ground through a rim elevation from the same publisher.
  // Elevations only: a depth field ("depth to invert") is a depth, read in step 3.
  const up = find(f, UP_INV, /crown|depth|cover/i), dn = find(f, DN_INV, /crown|depth|cover/i);
  const isDepth = (k: string) => /depth|cover/i.test(k);
  const upC = entries(f).find(([k]) => CROWN.test(k) && !DN_INV.test(k) && !isDepth(k)), dnC = entries(f).find(([k]) => CROWN.test(k) && DN_INV.test(k) && !isDepth(k));
  const elev = (hit: [string, string] | undefined, crown = false) => {
    if (!hit) return null;
    const m = lengthM(hit[1], hit[0]);
    return m === null ? null : crown ? m - d.m : m; // invert = crown - diameter
  };
  let inv0 = elev(up) ?? elev(upC, true), inv1 = elev(dn) ?? elev(dnC, true);
  if (inv0 !== null && inv1 !== null) {
    const rim0 = rimAt(path[0], f, points), rim1 = rimAt(path[path.length - 1], f, points);
    // Upstream is taken as the first vertex (the usual digitizing convention) unless the structures' own invert
    // elevations clearly fit the other way round.
    const fit = (a: number, b: number) => (rim0?.inv != null ? Math.abs(a - rim0.inv) : 0) + (rim1?.inv != null ? Math.abs(b - rim1.inv) : 0);
    if (fit(inv1, inv0) + 0.03 < fit(inv0, inv1)) [inv0, inv1] = [inv1, inv0];
    const dep0 = rim0 ? rim0.m - inv0 : null, dep1 = rim1 ? rim1.m - inv1 : null;
    const ok = (x: number | null) => x !== null && x > d.m && x < 40;
    if (ok(dep0) && ok(dep1)) {
      // Depth to invert at each end; the center line runs between them following the ground in between.
      return { ...base, basis: 'rim_invert', note: `Invert ${ftTxt(dep0!)} below rim of ${rim0!.name} and ${ftTxt(dep1!)} below rim of ${rim1!.name} (same publisher and datum)`,
        coverM: [dep0! - d.m, dep1! - d.m], centerZ: (g) => g.map((z, i) => z - lerp(dep0!, dep1!, st[i] / len) + r) };
    }
    if (ok(dep0) || ok(dep1)) {
      // One end tied to the ground; the other follows the stated invert slope.
      const a = ok(dep0) ? 0 : path.length - 1;
      const i0 = inv0, i1 = inv1;
      const depA = (ok(dep0) ? dep0 : dep1)!, invA = a === 0 ? i0 : i1;
      const rim = (a === 0 ? rim0 : rim1)!;
      return { ...base, basis: 'rim_invert', note: `Invert ${ftTxt(depA)} below rim of ${rim.name}; the other end follows the stated invert slope (${ftTxt(Math.abs(inv0 - inv1))} fall)`,
        centerZ: (g) => { const zA = g[a] - depA + r; return st.map((s) => zA + (lerp(i0, i1, s / len) - invA)); } };
    }
  }

  // 3. A depth attribute with a stated unit (lines: never a structure's depth). What it measures to is read from the
  //    field name: invert (bottom), centerline, or crown/top/cover; a bare "depth" is taken as cover and said to be so.
  const dep = find(f, DEPTH_ANY, /manhole|structure|water ?depth|elev/i);
  const raw = dep ? lengthM(dep[1], dep[0]) : null;
  if (dep && raw !== null && raw !== 0 && Math.abs(raw) < 40) {
    const v = Math.abs(raw); // some publishers store depth below ground as a negative number
    const sign = raw < 0 ? ` (recorded as ${dep[1]}, a depth below ground)` : '';
    const to = depthReference(dep[0]);
    const top = to === 'invert' ? v - d.m : to === 'center' ? v - r : v;
    if (top > 0) {
      const what = to === 'invert' ? 'depth to invert (bottom of pipe)' : to === 'center' ? 'depth to centerline' : to === 'top' ? 'depth to top of pipe' : 'depth; the field does not say to which part of the pipe, so it is taken as depth to top (approximate within one pipe diameter)';
      return { ...base, basis: 'record_depth', note: `${dep[0]}: ${dep[1]}${sign}, read as ${what}`, coverM: [top, top], centerZ: (g) => g.map((z) => z - top - r) };
    }
  }

  // 4. Elevations in NAVD 88 (stated), compared with the terrain model (US 3DEP is NAVD 88).
  if (inv0 !== null && inv1 !== null && [up, dn, upC, dnC].some((h) => h && NAVD88.test(`${h[0]} ${h[1]}`))) {
    return { ...base, basis: 'navd88', note: 'Invert elevations in NAVD 88 compared with the terrain model (about ±1 m vertical accuracy)', centerZ: () => st.map((s) => lerp(inv0, inv1, s / len) + r) };
  }

  // 5. Typical depth, clearly estimated.
  const c = typical.ft / FT_PER_M;
  const why = inv0 !== null || inv1 !== null ? '; invert elevations are on record but no rim elevation from the same publisher is loaded at its ends to relate them to the ground' : '';
  return { ...base, basis: 'estimated', note: `Estimated: typical ${typical.ft} ft cover for this type, no depth on record${why}`, coverM: [c, c], centerZ: (g) => g.map((z) => z - c - r) };
}
