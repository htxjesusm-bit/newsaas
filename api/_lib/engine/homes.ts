/**
 * Every home: the worker walks all 118,889 land squares of the land audit (0.1°, each with its county), most
 * populous counties first. In each square it asks FEMA's USA Structures (public domain, FEMA and Oak Ridge National
 * Laboratory) for residential buildings, then asks Ractify's own map pipeline for the utility records around them,
 * one street-level tile at a time, exactly as the map does. Each home is classified per utility:
 *   nearby      a record of that utility within NEAR metres of the building's centre (a line in the street, a pole);
 *               transmission lines and pipelines are counted apart and never as the home's record
 *   service     a service line, lateral or meter within SERVICE metres (a record of a connection near this home)
 *   confirmed   a service record whose own address is the home's address (the record names this property)
 * Nothing is assumed: a main in the street is never counted as serving the home, and "core utilities" needs water,
 * sewer, electric and gas each present on its own record. Homes with nothing within NEAR are "no record found".
 *
 * Progress: one `homes_square` row per square and cycle (written as each square finishes), and one `homes_total` row
 * with the running totals by state and utility. A run that stops resumes at the next square (counted from the rows),
 * and inside a dense square at the next tile (kept in the job payload).
 */
import { fetchJson } from '../publicGis.js';
import { cellOf, discoverCell, tileBBox, type DiscoveredLayer, type RefRecord } from '../gisFetch.js';
import { SOURCES } from '../gisRegistry.js';
import type { Db } from '../gisStore.js';
import { tileAction } from '../tileAction.js';
import { FIPS } from '../usCoverage.js';
import type { Job, JobContext, JobOutcome } from './jobs.js';

export const STRUCTURES = 'https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0';
export const NEAR = 30;
export const SERVICE = 20;
const Z = 16;
/** Utilities reported for every home, in this order. "transmission" (high-voltage lines, transmission and interstate
 * pipelines) passes homes without serving them: it is reported apart and never counts as a home's record. */
export const HOME_KINDS = ['water', 'sewer', 'storm', 'electric', 'gas', 'fiber', 'telecom', 'conduit', 'pole', 'handhole', 'vault', 'cabinet', 'transmission', 'other'] as const;
type Kind = (typeof HOME_KINDS)[number];
const CORE: Kind[] = ['water', 'sewer', 'electric', 'gas'];
export function homeKindOf(layer: string, noun: string): Kind {
  if (layer === 'pipeline' || ((layer === 'electric' || layer === 'gas') && /transmission|interstate|pipeline/i.test(noun))) return 'transmission';
  if (layer === 'fiber_route' || (['telecom', 'aerial', 'splice_closure'].includes(layer) && /fiber|fibre/i.test(noun))) return 'fiber';
  if (layer === 'telecom' || layer === 'aerial' || layer === 'splice_closure') return 'telecom';
  if (layer === 'duct_bank' || layer === 'conduit' || /conduit|duct ?bank/i.test(noun)) return 'conduit';
  return (HOME_KINDS as readonly string[]).includes(layer) ? (layer as Kind) : 'other';
}

export interface Home { lat: number; lng: number; addr: string }
export interface HomeTotals { homes: number; anyRecord: number; none: number; communityOnly: number; core: number; service: number; confirmed: number; nearby: Record<string, number> }
export const emptyTotals = (): HomeTotals => ({ homes: 0, anyRecord: 0, none: 0, communityOnly: 0, core: 0, service: 0, confirmed: 0, nearby: Object.fromEntries(HOME_KINDS.map((k) => [k, 0])) });
export function addTotals(a: HomeTotals, b: HomeTotals): HomeTotals {
  const nearby = { ...a.nearby };
  for (const [k, v] of Object.entries(b.nearby)) nearby[k] = (nearby[k] ?? 0) + v;
  return { homes: a.homes + b.homes, anyRecord: a.anyRecord + b.anyRecord, none: a.none + b.none, communityOnly: a.communityOnly + b.communityOnly, core: a.core + b.core, service: a.service + b.service, confirmed: a.confirmed + b.confirmed, nearby };
}

export const tileOf = (lat: number, lng: number, z = Z) => { const n = 2 ** z; return { x: Math.floor(((lng + 180) / 360) * n), y: Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n) }; };
/** Homes grouped by the street-level tile they stand in, in a fixed order. */
export function tilesOfHomes(homes: Home[]): { x: number; y: number; homes: Home[] }[] {
  const by = new Map<string, { x: number; y: number; homes: Home[] }>();
  for (const h of homes) { const t = tileOf(h.lat, h.lng); const k = `${t.x}/${t.y}`; (by.get(k) ?? by.set(k, { ...t, homes: [] }).get(k)!).homes.push(h); }
  return [...by.values()].sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Metres from a point to a record (a point, or the nearest segment of a line). */
export function metresTo(g: RefRecord['g'], lat: number, lng: number): number {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180), ky = 110_540;
  if (g.t === 'p') return Math.hypot((g.c[0] - lng) * kx, (g.c[1] - lat) * ky);
  let best = Infinity;
  for (let i = 1; i < g.c.length; i++) {
    const [ax, ay] = g.c[i - 1], [bx, by] = g.c[i];
    const px = (lng - ax) * kx, py = (lat - ay) * ky, dx = (bx - ax) * kx, dy = (by - ay) * ky, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, (px * dx + py * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(px - t * dx, py - t * dy));
  }
  return best;
}
const SERVICE_NOUN = /lateral|service|meter|\btap\b|connection/i;
const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const addressOf = (a: Record<string, string>) => Object.entries(a).find(([k, v]) => /addr/i.test(k) && /^\s*\d+\s+\S/.test(v ?? ''))?.[1];

/**
 * Classifies homes against the records around them. `community` marks records from community sources
 * (OpenStreetMap): they are counted apart, never as an official record.
 */
export function classifyHomes(homes: Home[], records: { r: RefRecord; community: boolean }[]): HomeTotals {
  const t = emptyTotals();
  for (const h of homes) {
    const kinds = new Set<Kind>(); let community = false, service = false, confirmed = false;
    for (const { r, community: c } of records) {
      const d = metresTo(r.g, h.lat, h.lng);
      if (d > NEAR) continue;
      if (c) { community = true; continue; }
      kinds.add(homeKindOf(r.layer, r.noun));
      // An address in an inventory does not locate a connection to this building.
      if (d <= SERVICE && SERVICE_NOUN.test(r.noun) && !/inventory/i.test(r.noun)) {
        service = true;
        const a = addressOf(r.a ?? {});
        if (a && h.addr && norm(a) === norm(h.addr)) confirmed = true;
      }
    }
    t.homes++;
    const local = [...kinds].some((k) => k !== 'transmission');
    if (local) t.anyRecord++; else if (community) t.communityOnly++; else t.none++;
    if (CORE.every((k) => kinds.has(k))) t.core++;
    if (service) t.service++;
    if (confirmed) t.confirmed++;
    for (const k of kinds) t.nearby[k]++;
  }
  return t;
}

type Run = [number, number, number, string, number];
/** Every land square once, most populous counties first, then west to east and south to north. */
export function squaresOf(grid: Run[], population: Map<string, number>): { x: number; y: number; county: string }[] {
  const out: { x: number; y: number; county: string }[] = [];
  for (const [x, y, n, county] of grid) for (let i = 0; i < n; i++) out.push({ x: x + i, y, county });
  return out.sort((a, b) => (population.get(b.county) ?? 0) - (population.get(a.county) ?? 0) || a.county.localeCompare(b.county) || a.y - b.y || a.x - b.x);
}

/** Residential buildings in a box (not outbuildings), up to `max`, from FEMA's USA Structures. */
export async function homesIn(box: [number, number, number, number], max = 100_000): Promise<Home[]> {
  const out: Home[] = [];
  for (let offset = 0; offset < max; offset += 2000) {
    const q = new URLSearchParams({ where: "OCC_CLS='Residential' AND (OUTBLDG IS NULL OR OUTBLDG<>'Y')", geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'LATITUDE,LONGITUDE,PROP_ADDR', returnGeometry: 'false', resultOffset: String(offset), resultRecordCount: '2000', orderByFields: 'OBJECTID', f: 'json' });
    const d = await fetchJson(`${STRUCTURES}/query?${q}`, {}, 20_000_000, 30_000, 1) as { features?: { attributes: Record<string, unknown> }[]; exceededTransferLimit?: boolean; error?: { message?: string } };
    if (!Array.isArray(d.features)) throw new Error(d.error?.message ?? 'USA Structures did not answer');
    for (const f of d.features) { const a = f.attributes, lat = Number(a.LATITUDE), lng = Number(a.LONGITUDE); if (Number.isFinite(lat) && Number.isFinite(lng)) out.push({ lat, lng, addr: String(a.PROP_ADDR ?? '') }); }
    if (!d.exceededTransferLimit && d.features.length < 2000) break;
  }
  return out;
}

const REGISTRY = SOURCES.flatMap((s) => s.layers.map((l) => ({ id: l.id, layer: l.layer as string, noun: l.noun, z: l.tileZoom, coverage: l.coverage, community: s.class === 'community' })));
const touches = (a: number[], b: number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const offeredCache = new Map<string, DiscoveredLayer[]>();
const wideCache = new Map<string, { r: RefRecord; community: boolean }[]>();

/** The records one street tile holds, from the same pipeline as the map (registry and nationwide layers, 40 a request).
 * `missed` hears of each layer that did not answer, so its silence is not read as "no record", and of
 * each whose tile reached the record limit ("cut"). */
export async function recordsOfTile(x: number, y: number, db: Db | null = null, missed?: (id: string, layer: string, noun: string, why: 'silent' | 'cut') => void): Promise<{ r: RefRecord; community: boolean }[]> {
  const bb = tileBBox(Z, x, y), lat = (bb[1] + bb[3]) / 2, lng = (bb[0] + bb[2]) / 2;
  const cell = cellOf(lat, lng), key = cell.join(',');
  if (!offeredCache.has(key)) { if (offeredCache.size > 200) offeredCache.clear(); offeredCache.set(key, await discoverCell(cell, db)); }
  const disc = offeredCache.get(key)!.filter((l) => !l.extent || touches(l.extent, bb));
  const out: { r: RefRecord; community: boolean }[] = [];
  for (const z of [...new Set(REGISTRY.map((l) => l.z))]) {
    const { x: tx, y: ty } = z === Z ? { x, y } : tileOf(lat, lng, z);
    const reg = REGISTRY.filter((l) => l.z === z && (!l.coverage || touches(l.coverage, tileBBox(z, tx, ty))));
    const parts = z === Z ? Math.max(1, Math.ceil(disc.length / 40)) : 1;
    for (let i = 0; i < parts; i++) {
      const ids = i === 0 ? reg.map((l) => l.id) : [];
      const d = z === Z ? disc.slice(i * 40, i * 40 + 40) : [];
      if (!ids.length && !d.length) continue;
      // Wider tiles (zoom 10 to 14) hold many street tiles: asked once and kept, never once per street tile.
      const wide = z !== Z ? `${z}/${tx}/${ty}` : '';
      let got = wide ? wideCache.get(wide) : undefined;
      if (!got) {
        const t = await tileAction({ z, x: tx, y: ty, layers: ids, discovered: d } as never, db, undefined, { keep: false });
        if (missed) for (const id of [...ids, ...d.map((l) => l.id)]) if (!t.results[id] || t.results[id].error || t.results[id].truncated) { const l = d.find((m) => m.id === id) ?? REGISTRY.find((m) => m.id === id); if (l) missed(id, l.layer, l.noun, t.results[id]?.truncated && !t.results[id].error ? 'cut' : 'silent'); }
        got = Object.entries(t.results).flatMap(([id, res]) => (res.records ?? []).map((r) => ({ r, community: !!REGISTRY.find((l) => l.id === id)?.community })));
        if (wide) { if (wideCache.size > 400) wideCache.clear(); wideCache.set(wide, got); }
      }
      out.push(...got);
    }
  }
  return out;
}

export const quarterOf = (d = new Date()) => `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
type Cur = { sq: string; tile: number; totals: HomeTotals; homes: number };
type Totals = { all: HomeTotals; states: Record<string, HomeTotals>; squares: number; withHomes: number };

export async function sweepHomes(job: Job, ctx: JobContext): Promise<JobOutcome> {
  const { db } = ctx;
  const cycle = String(job.payload.cycle ?? quarterOf());
  const [{ GRID }, { COUNTIES }] = await Promise.all([import('../usGrid.data.js'), import('../usCoverage.data.js')]);
  const squares = squaresOf(GRID as Run[], new Map(COUNTIES.map((c) => [c[0], c[2]])));
  // Resume: the squares are walked in a fixed order, and the job keeps its place. After a failure or a timeout (a second
  // attempt) the finished rows say where to carry on; counting them reads the whole job table, so not in every run.
  let next = job.attempts <= 1 ? Number(job.payload.next ?? NaN) : NaN;
  if (!Number.isInteger(next)) {
    const { count, error } = await db.from('gis_jobs').select('id', { count: 'exact', head: true }).eq('kind', 'homes_square').like('dedupe_key', `homes:${cycle}:%`);
    if (error || count === null) throw new Error(error?.message || 'The finished squares could not be counted.'); // never start over because of it
    next = count;
  }
  const totalKey = `homestotal:${cycle}`;
  const { data: tot, error: noTotals } = await db.from('gis_jobs').select('id, result').eq('dedupe_key', totalKey).limit(1);
  if (noTotals) throw new Error(noTotals.message); // nor count the country again from zero
  const totals: Totals = (tot?.[0]?.result as Totals | undefined) ?? { all: emptyTotals(), states: {}, squares: 0, withHomes: 0 };
  let cur = (job.payload.cur as Cur | undefined) ?? null;
  const save = async () => {
    const now = new Date().toISOString();
    if (tot?.[0]?.id) await db.from('gis_jobs').update({ result: totals, finished_at: now }).eq('id', tot[0].id);
    else { const { data } = await db.from('gis_jobs').insert({ kind: 'homes_total', dedupe_key: totalKey, status: 'done', payload: { cycle }, result: totals, finished_at: now, created_by: 'homes' }).select('id').limit(1); if (data?.[0]) (tot as { id: string }[] | null)?.push?.(data[0]); }
  };
  let done = 0;
  while (next < squares.length) {
    if (Date.now() > ctx.deadline - 45_000) return { status: 'continue', payload: { cycle, cur, next }, result: { cycle, done, next, of: squares.length } };
    const s = squares[next], sq = `${s.x}:${s.y}`;
    const box: [number, number, number, number] = [s.x / 10, s.y / 10, (s.x + 1) / 10, (s.y + 1) / 10];
    if (!cur || cur.sq !== sq) cur = { sq, tile: 0, totals: emptyTotals(), homes: -1 };
    const homes = await homesIn(box);
    cur.homes = homes.length;
    const tiles = tilesOfHomes(homes);
    // Four street tiles at a time; the square is left mid-way when time runs out and resumed at the same tile.
    while (cur.tile < tiles.length) {
      if (Date.now() > ctx.deadline - 45_000) return { status: 'continue', payload: { cycle, cur, next }, result: { cycle, done, next, of: squares.length, inSquare: `${cur.tile}/${tiles.length}` } };
      const batch = tiles.slice(cur.tile, cur.tile + 4);
      const parts = await Promise.all(batch.map(async (t) => classifyHomes(t.homes, await recordsOfTile(t.x, t.y, db).catch(() => []))));
      for (const p of parts) cur.totals = addTotals(cur.totals, p);
      cur.tile += batch.length;
    }
    const state = FIPS[s.county.slice(0, 2)] ?? '';
    await db.from('gis_jobs').insert({ kind: 'homes_square', dedupe_key: `homes:${cycle}:${sq}`, status: 'done', payload: { cycle, square: sq, county: s.county, state }, result: { ...cur.totals, tiles: tiles.length }, finished_at: new Date().toISOString(), created_by: 'homes' });
    totals.all = addTotals(totals.all, cur.totals);
    if (state) totals.states[state] = addTotals(totals.states[state] ?? emptyTotals(), cur.totals);
    totals.squares++; if (cur.totals.homes) totals.withHomes++;
    await save();
    cur = null; next++; done++;
  }
  return { status: 'done', result: { cycle, done, finished: true } };
}

/** Progress for the operations center: totals so far, by state and utility, and the latest squares. */
export async function homesProgress(db: Db) {
  const cycle = quarterOf();
  const { GRID } = await import('../usGrid.data.js');
  const squares = (GRID as Run[]).reduce((n, r) => n + r[2], 0);
  const [{ data: tot }, { data: recent }] = await Promise.all([
    db.from('gis_jobs').select('result, finished_at').eq('dedupe_key', `homestotal:${cycle}`).limit(1),
    db.from('gis_jobs').select('payload, result, finished_at').eq('kind', 'homes_square').like('dedupe_key', `homes:${cycle}:%`).gt('result->>homes', '0').order('finished_at', { ascending: false }).limit(15),
  ]);
  const t = (tot?.[0]?.result as Totals | undefined) ?? null;
  const { HOMES_SAMPLE } = await import('../homes.data.js');
  return {
    cycle, squares, sample: HOMES_SAMPLE.squares ? HOMES_SAMPLE : null, kinds: HOME_KINDS, near: NEAR, service: SERVICE, scanned: t?.squares ?? 0, withHomes: t?.withHomes ?? 0, lastAt: tot?.[0]?.finished_at ?? null,
    all: t?.all ?? emptyTotals(), states: t?.states ?? {},
    recent: ((recent ?? []) as { payload: { county: string; state: string; square: string }; result: HomeTotals; finished_at: string }[]).map((r) => ({ county: r.payload.county, state: r.payload.state, square: r.payload.square, homes: r.result.homes, anyRecord: r.result.anyRecord, at: r.finished_at })),
  };
}
