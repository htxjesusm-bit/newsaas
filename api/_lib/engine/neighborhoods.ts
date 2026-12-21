/**
 * The neighborhood standard: is a utility mapped along a neighborhood's streets, or only on one or two of them?
 *
 * A neighborhood is a Census block group (about 240,000 in the 50 states, DC and Puerto Rico; 600 to 3,000 people; they
 * cover homes, shops and industry alike). Its streets come from Census TIGER. Every STEP metres along every street
 * the map's own pipeline is asked, exactly as the map does, whether an official line of each utility runs within ALONG
 * metres. The answer is a share of street length, so a single line crossing the area can never pass for coverage:
 *
 *   network    at least 80% of the street length has the utility alongside
 *   partial    20% to 80%
 *   scattered  under 20%: a line or two
 *   points     structures only (manholes, hydrants, poles), no lines
 *   none       no record found (never proof that nothing is buried there)
 *   unchecked  a publisher did not answer and nothing was found otherwise, so nothing can be said
 *
 * Lines count only as published. Nothing is joined or extended; `joined` says how well the publisher's own line ends meet.
 * Transmission lines, interstate pipelines and community (OpenStreetMap) records never count.
 */
import { fetchJson } from '../publicGis.js';
import { tileBBox, type RefRecord } from '../gisFetch.js';
import { homeKindOf, recordsOfTile, tileOf } from './homes.js';
import type { Db } from '../gisStore.js';

export const STEP = 25;
export const ALONG = 30;
export const HOOD_KINDS = ['water', 'storm', 'sewer', 'gas', 'electric', 'telecom'] as const;
export type HoodKind = (typeof HOOD_KINDS)[number];
export type HoodLevel = 'network' | 'partial' | 'scattered' | 'points' | 'none' | 'unchecked';
type P = [number, number];
export interface Street { name: string; path: P[] }
export interface Hood { id: string; rings: P[][]; lat: number; lng: number }
export interface HoodUtility { level: HoodLevel; share: number; lines: number; points: number; joined: number }
export interface HoodResult { id: string; streets: number; km: number; full: number; unanswered: HoodKind[]; /** Layers whose tile reached the map's record limit: a gap of Ractify's, not of the publisher's. */ cut: string[]; u: Record<HoodKind, HoodUtility> }

/** The utility a record counts for, or null when it only passes through. Fiber, telephone, cable and conduit are telecom. */
export function hoodKindOf(layer: string, noun: string): HoodKind | null {
  const k = homeKindOf(layer, noun);
  if (k === 'pole') return /light|signal|utility unspecified/i.test(noun) ? null : 'electric';
  if (k === 'fiber' || k === 'telecom' || k === 'handhole') return 'telecom';
  if (k === 'conduit') return /electric|power/i.test(noun) || layer === 'electric' ? 'electric' : 'telecom';
  return (HOOD_KINDS as readonly string[]).includes(k) ? (k as HoodKind) : null;
}

const scale = (lat: number): P => [111_320 * Math.cos((lat * Math.PI) / 180), 110_540];
export const inside = (p: P, rings: P[][]): boolean => {
  let hit = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit;
  return hit;
};
/** A point every `step` metres along the streets, those inside the neighborhood only. */
export function alongStreets(streets: Street[], rings: P[][], step = STEP): { at: P; street: number }[] {
  const out: { at: P; street: number }[] = [];
  streets.forEach((s, street) => {
    let carry = step / 2;
    for (let i = 1; i < s.path.length; i++) {
      const [a, b] = [s.path[i - 1], s.path[i]], [kx, ky] = scale(a[1]), len = Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * ky);
      for (; carry <= len; carry += step) { const t = carry / (len || 1), at: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (inside(at, rings)) out.push({ at, street }); }
      carry -= len;
    }
  });
  return out;
}

/** Line segments filed by 60 m squares, so a street point meets only the lines near it. */
class Near {
  private readonly cells = new Map<string, [P, P, number][]>();
  private readonly k: P;
  constructor(lat: number) { this.k = scale(lat); }
  private static readonly C = 60;
  private xy = (p: P): P => [p[0] * this.k[0], p[1] * this.k[1]];
  add(path: P[], id: number) {
    for (let i = 1; i < path.length; i++) {
      const a = this.xy(path[i - 1]), b = this.xy(path[i]), C = Near.C, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / C));
      const seen = new Set<string>();
      for (let j = 0; j <= n; j++) { const key = `${Math.floor((a[0] + ((b[0] - a[0]) * j) / n) / C)}:${Math.floor((a[1] + ((b[1] - a[1]) * j) / n) / C)}`; if (!seen.has(key)) { seen.add(key); (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push([a, b, id]); } }
    }
  }
  within(at: P, m: number, not = -1): boolean {
    const p = this.xy(at), C = Near.C, x = Math.floor(p[0] / C), y = Math.floor(p[1] / C);
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (const [a, b, id] of this.cells.get(`${i}:${j}`) ?? []) {
      if (id === not) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
      if (Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) <= m) return true;
    }
    return false;
  }
}

export const levelOf = (share: number, lines: number, points: number, unanswered: boolean): HoodLevel =>
  (share >= 0.8 ? 'network' : share >= 0.2 ? 'partial' : lines ? 'scattered' : points ? 'points' : unanswered ? 'unchecked' : 'none');

/** Measures one neighborhood against the records around it. `full` is the number of utilities mapped as a network. */
export function measureHood(hood: Hood, streets: Street[], records: RefRecord[], missed: Iterable<HoodKind> = []): HoodResult {
  const unanswered = [...new Set(missed)], pts = alongStreets(streets, hood.rings), u = {} as Record<HoodKind, HoodUtility>;
  const uniq = [...new Map(records.map((r) => [r.id, r])).values()];
  for (const kind of HOOD_KINDS) {
    const mine = uniq.filter((r) => hoodKindOf(r.layer, r.noun) === kind);
    // Laterals and service lines run to the buildings: real records, but not the line in the street.
    const lines = mine.filter((r) => r.g.t === 'l' && !/lateral|service/i.test(r.noun)), near = new Near(hood.lat);
    lines.forEach((r, i) => near.add(r.g.c as P[], i));
    const hits = pts.filter((p) => near.within(p.at, ALONG)).length, share = pts.length ? hits / pts.length : 0;
    const local = lines.map((r, i) => ({ c: r.g.c as P[], i })).filter(({ c }) => c.some((p) => inside(p, hood.rings)));
    const ends = local.flatMap(({ c, i }) => [c[0], c[c.length - 1]].filter((p) => inside(p, hood.rings)).map((p) => near.within(p, 1, i)));
    const points = mine.filter((r) => r.g.t === 'p' && inside(r.g.c as P, hood.rings)).length;
    u[kind] = { level: levelOf(share, hits || local.length, points, unanswered.includes(kind)), share: Math.round(share * 1000) / 1000, lines: local.length, points, joined: ends.length ? Math.round((ends.filter(Boolean).length / ends.length) * 100) / 100 : 0 };
  }
  const used = new Set(pts.map((p) => p.street));
  return { id: hood.id, streets: new Set([...used].map((i) => streets[i].name || `#${i}`)).size, km: Math.round((pts.length * STEP) / 100) / 10, full: HOOD_KINDS.filter((k) => u[k].level === 'network').length, unanswered, cut: [], u };
}

const TIGER = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb';
type Feats = { features?: { attributes: Record<string, unknown>; geometry?: { rings?: P[][]; paths?: P[][] } }[]; count?: number; error?: { message?: string } };
const ask = async (layer: string, q: Record<string, string>): Promise<Feats> => {
  const d = await fetchJson(`${TIGER}/${layer}/query?${new URLSearchParams({ outSR: '4326', geometryPrecision: '6', f: 'json', ...q })}`, {}, 20_000_000, 30_000, 2) as Feats;
  if (d.error || (!d.features && d.count === undefined)) throw new Error(d.error?.message ?? 'The Census map service did not answer.');
  return d;
};
const hoodOf = (f: NonNullable<Feats['features']>[number]): Hood => ({ id: String(f.attributes.GEOID), rings: f.geometry?.rings ?? [], lat: Number(f.attributes.INTPTLAT), lng: Number(f.attributes.INTPTLON) });
const LAND = { outFields: 'GEOID,INTPTLAT,INTPTLON', returnGeometry: 'true', orderByFields: 'GEOID' };
/** The neighborhoods of one county, in order (water-only block groups end in 0 and have no streets). */
export const hoodsOfCounty = async (fips: string): Promise<Hood[]> =>
  (await ask('Tracts_Blocks/MapServer/1', { ...LAND, where: `STATE='${fips.slice(0, 2)}' AND COUNTY='${fips.slice(2, 5)}' AND BLKGRP<>'0'` })).features!.map(hoodOf);
export const hoodById = async (id: string): Promise<Hood | null> => {
  const f = (await ask('Tracts_Blocks/MapServer/1', { ...LAND, where: `GEOID='${id.replace(/\D/g, '')}'` })).features?.[0];
  return f ? hoodOf(f) : null;
};
export const boxOf = (rings: P[][]): [number, number, number, number] => {
  const b: [number, number, number, number] = [180, 90, -180, -90];
  for (const r of rings) for (const [x, y] of r) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  return b;
};
/** Streets people live and work on: local, secondary, service and private roads; never trails, ramps, alleys or parking aisles. */
const STREET = new Set(['S1200', 'S1400', 'S1640', 'S1740']);
export async function streetsOf(hood: Hood): Promise<Street[]> {
  const q = { geometry: boxOf(hood.rings).join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', where: '1=1', outFields: 'NAME,MTFCC', returnGeometry: 'true' };
  const got = await Promise.all(['Transportation/MapServer/8', 'Transportation/MapServer/6'].map((l) => ask(l, q)));
  return got.flatMap((d) => d.features!).filter((f) => STREET.has(String(f.attributes.MTFCC))).flatMap((f) => (f.geometry?.paths ?? []).map((path) => ({ name: String(f.attributes.NAME ?? ''), path })));
}

/** Large rural block groups are measured on an even spread of their street tiles, so one never takes the whole run. */
export const MAX_TILES = 24;
export async function evaluateHood(hood: Hood, db: Db | null = null): Promise<{ result: HoodResult; records: RefRecord[]; streets: Street[]; sampled: boolean }> {
  let streets = await streetsOf(hood);
  const tiles = new Map<string, { x: number; y: number }>();
  for (const p of alongStreets(streets, hood.rings)) { const t = tileOf(p.at[1], p.at[0]); tiles.set(`${t.x}/${t.y}`, t); }
  let use = [...tiles.values()].sort((a, b) => a.y - b.y || a.x - b.x);
  const sampled = use.length > MAX_TILES;
  if (sampled) {
    use = Array.from({ length: MAX_TILES }, (_, i) => use[Math.floor(((i + 0.5) * use.length) / MAX_TILES)]);
    const boxes = use.map((t) => tileBBox(16, t.x, t.y));
    streets = boxes.flatMap((b) => clip(streets, b));
  }
  const missed = new Map<string, HoodKind | null>(), cut = new Set<string>(), records: RefRecord[] = [];
  for (let i = 0; i < use.length; i += 4) records.push(...(await Promise.all(use.slice(i, i + 4).map((t) => recordsOfTile(t.x, t.y, db, (id, layer, noun, why) => { if (why === 'cut') cut.add(id); else missed.set(id, hoodKindOf(layer, noun)); })))).flat().filter((r) => !r.community).map((r) => r.r));
  return { result: { ...measureHood(hood, streets, records, [...missed.values()].filter((k): k is HoodKind => !!k)), cut: [...cut] }, records, streets, sampled };
}
/** The stretches of streets inside a box, cut where they leave it. */
function clip(streets: Street[], b: number[]): Street[] {
  const ring: P[][] = [[[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]];
  return streets.flatMap((s) => {
    const out: Street[] = []; let run: P[] = [];
    for (let i = 1; i < s.path.length; i++) {
      const a = s.path[i - 1], z = s.path[i], [kx, ky] = scale(a[1]), n = Math.max(1, Math.ceil(Math.hypot((z[0] - a[0]) * kx, (z[1] - a[1]) * ky) / 10));
      for (let j = i === 1 ? 0 : 1; j <= n; j++) { const p: P = [a[0] + ((z[0] - a[0]) * j) / n, a[1] + ((z[1] - a[1]) * j) / n]; if (inside(p, ring)) run.push(p); else { if (run.length > 1) out.push({ name: s.name, path: run }); run = []; } }
    }
    if (run.length > 1) out.push({ name: s.name, path: run });
    return out;
  });
}
/** How many neighborhoods a state has, and the one at a position in its list (for random samples). */
export const hoodCount = async (state: string): Promise<number> => (await ask('Tracts_Blocks/MapServer/1', { where: `STATE='${state}' AND BLKGRP<>'0'`, returnCountOnly: 'true' })).count ?? 0;
export const hoodsAt = async (state: string, n: number): Promise<Hood | null> => {
  const f = (await ask('Tracts_Blocks/MapServer/1', { ...LAND, where: `STATE='${state}' AND BLKGRP<>'0'`, resultOffset: String(n), resultRecordCount: '1' })).features?.[0];
  return f ? hoodOf(f) : null;
};
