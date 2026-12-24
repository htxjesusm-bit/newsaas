/**
 * Every neighborhood in the United States, measured one by one: all Census block groups (they tile the whole country:
 * homes, shops, industry, farms), each with every TIGER street in it, against every water, storm, sewer, gas, electric
 * and telecom layer in the catalog. Not a sample. The standard is api/_lib/engine/neighborhoods.ts (share of street
 * length with the utility within 30 m); that module asks for one neighborhood at a time, this one reads each publisher's
 * records once per county, in the land squares where the land audit found them, and marks the streets they run along.
 * Geometry is used in memory only; what is kept is counts and shares.
 *
 *   npx tsx scripts/measure-us-neighborhoods.mts <work dir> run [k/n] [--state=XX] [--county=FIPS] [--seconds=N] [--retry]
 *   npx tsx scripts/measure-us-neighborhoods.mts <work dir> add <ids.json> <done file> [k/n]   only these new layers, in the counties
 *                                                they reach, added to the results already there
 *   npx tsx scripts/measure-us-neighborhoods.mts <work dir> run [k/n] --counties=<ids.json> --done=<file>   these counties again, whole
 *   npx tsx scripts/measure-us-neighborhoods.mts <work dir> queue        where the inventory stands
 *
 * The queue is <work dir>/hoods/<county>.json, one file per finished county: a run that stops carries on with the first
 * county without a file. --retry measures again the counties where a publisher did not answer. Needs counties.json and
 * grid.jsonl in the work dir (audit-us-coverage.mts bounds, audit-us-grid.mts count).
 */
import fs from 'node:fs';
import { whereOf } from '../api/_lib/layerFilter.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { isSocrata, querySocrata } from '../api/_lib/socrata.js';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';
import { FIPS } from '../api/_lib/usCoverage.js';
import { addTo, rank } from '../api/_lib/engine/hoodMerge.js';
import { blockGroups, columns, shapes, within, zip, type Bg } from './censusAreas.mjs';
import { localLine, snapshotLines } from './snapshotLines.mjs';
import { ALONG, HOOD_KINDS, hoodKindOf, STEP } from '../api/_lib/engine/neighborhoods.js';

const args = process.argv.slice(2), [dir, what] = args, out = `${dir}/hoods`;
const opt = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
fs.mkdirSync(out, { recursive: true });
interface County { id: string; name: string; st: string; b: [number, number, number, number] }
const counties = (JSON.parse(fs.readFileSync(`${dir}/counties.json`, 'utf8')) as County[]).filter((c) => FIPS[c.id.slice(0, 2)]).map(({ id, name, st, b }) => ({ id, name, st, b })).sort((a, b) => a.id.localeCompare(b.id));

/** One utility in one neighborhood: level, % of street length, streets mapped, lines, structures and service lines. */
export type Cell = [level: string, share: number, streets: number, lines: number, points: number];
export interface HoodRow { id: string; at: [number, number]; km: number; streets: number; u: Cell[] }
export interface CountyFile { id: string; on: string; hoods: HoodRow[]; km: number; layers: number; requests: number; records: number; bad: number; silent: string[]; seconds: number; /** Set where the Census server refused the 2025 street file and last year's edition was used. */ roads?: string }
const fileOf = (id: string) => `${out}/${id}.json`;
const read = (id: string): CountyFile | null => (fs.existsSync(fileOf(id)) ? JSON.parse(fs.readFileSync(fileOf(id), 'utf8')) as CountyFile : null);

if (what === 'queue') {
  let done = 0, hoods = 0, blocked = 0, km = 0, records = 0; const lv: Record<string, Record<string, number>> = {};
  for (const c of counties) { const f = read(c.id); if (!f) continue; done++; hoods += f.hoods.length; km += f.km; records += f.records; if (f.silent.length) blocked++; for (const h of f.hoods) h.u.forEach((x, i) => { const m = (lv[HOOD_KINDS[i]] ??= {}); m[x[0]] = (m[x[0]] ?? 0) + 1; }); }
  console.log(`${done} of ${counties.length} counties evaluated; ${hoods.toLocaleString()} neighborhoods, ${Math.round(km).toLocaleString()} km of streets, ${records.toLocaleString()} records read; ${blocked} counties with a publisher that did not answer`);
  console.log(lv); process.exit(0);
}


// ---------------------------------------------------------------- Layers, and the land squares that hold their records
interface Layer { minus?: boolean; id: string; url: string; where: string; kind: number; street: boolean; line: boolean; squares: string[] }
const squaresOf = new Map<string, { c: string[]; f?: number }>();
for (const l of fs.readFileSync(`${dir}/grid.jsonl`, 'utf8').split('\n')) if (l) { const d = JSON.parse(l) as { id: string; c: string[]; f?: number }; squaresOf.set(d.id, d); }
const all = [
  ...US_ROWS.map((r) => ({ id: r[0], url: r[1], where: whereOf(r[1], r[0]), layer: r[5] as string, noun: US_TEXT[r[6]], line: r[7] === 'l', b: r[8] as number[] })),
  ...SOURCES.filter((s) => s.class !== 'community').flatMap((s) => s.layers.filter((l) => l.adapter !== 'osm' && l.url).map((l) => ({ id: l.id, url: l.url!, where: l.where ?? whereOf(l.url!), layer: l.layer as string, noun: l.noun, line: l.geometry === 'line', b: l.coverage as number[] }))),
];
// --minus=<.json>: entries taken off the list because a fuller copy of the same records replaced them. `add` takes their
// counts back, so no record is counted twice; the streets stay marked, since the copy holds the same lines.
const gone = new Set<string>(), minusFile = opt('minus');
if (minusFile) for (const l of JSON.parse(fs.readFileSync(minusFile, 'utf8')) as (typeof all)[number][]) { gone.add(l.id); all.push(l); }
// `add`: only the layers listed, each county once; the counties finished are kept in <done file>.
const adding = what === 'add' ? new Set(JSON.parse(fs.readFileSync(args[2], 'utf8')) as string[]) : null;
for (const l of all) if (localLine(l.id) && (!adding || adding.has(l.id))) {
  squaresOf.set(l.id, { c: [...(await snapshotLines(l.id)).keys()] });
}
const layers: Layer[] = all.filter((l) => !adding || adding.has(l.id) || gone.has(l.id)).flatMap((l) => {
  const k = hoodKindOf(l.layer, l.noun); if (!k) return [];
  const g = squaresOf.get(l.id); let sq = g?.c ?? [];
  // Where the land audit had no full answer, every square of a local layer's own area is asked.
  if ((!g || g.f) && (l.b[2] - l.b[0]) * (l.b[3] - l.b[1]) < 4) { const s = new Set(sq); for (let x = Math.floor(l.b[0] * 10); x <= Math.floor(l.b[2] * 10); x++) for (let y = Math.floor(l.b[1] * 10); y <= Math.floor(l.b[3] * 10); y++) s.add(`${x},${y}`); sq = [...s]; }
  return [{ ...(gone.has(l.id) ? { minus: true } : {}), id: l.id, url: l.url, where: l.where, kind: HOOD_KINDS.indexOf(k), line: l.line, street: l.line && !/lateral|service/i.test(l.noun), squares: sq }];
});
const bySquare = new Map<string, Layer[]>();
for (const l of layers) for (const s of l.squares) (bySquare.get(s) ?? bySquare.set(s, []).get(s)!).push(l);

// ---------------------------------------------------------------- Publishers: a few questions at a time each, many side by side
const GLOBAL = 70, PER_HOST = 3, PER_HOSTED = 8; // a city's own server, and one publisher on Esri's shared hosting
 let busy = 0; const turn: (() => void)[] = [], hosts = new Map<string, { busy: number; wait: (() => void)[] }>();
/** Esri's shared hosting and its gateway (utility.arcgis.com) serve many publishers: each counts on its own. */
const hostOf = (u: string) => { const x = new URL(u); return /^services[\w-]*\.arcgis\.com$/i.test(x.hostname) ? x.pathname.split('/')[1] : /^utility\.arcgis\.com$/i.test(x.hostname) ? x.pathname.split('/').slice(1, 4).join('/') : x.hostname; };
/** Requests under way, for --watch: what a run that seems idle is waiting for. */
const open = new Map<number, [string, number]>(); let nth = 0;
if (args.includes('--watch')) setInterval(() => console.log(`${busy} open, ${[...hosts].filter(([, h]) => h.wait.length).map(([k, h]) => `${k} ${h.busy}+${h.wait.length}`).join(', ')} | ${requests} requests | longest ${[...open.values()].sort((a, b) => a[1] - b[1]).slice(0, 3).map(([u, t]) => `${u.slice(8, 110)} ${Math.round((Date.now() - t) / 1000)} s`).join('; ')}`), 15_000).unref();
async function slot<T>(url: string, f: () => Promise<T>): Promise<T> {
  const k = hostOf(url), h = hosts.get(k) ?? hosts.set(k, { busy: 0, wait: [] }).get(k)!;
  const most = /\/\/services[\w-]*\.arcgis\.com\//i.test(url) ? PER_HOSTED : PER_HOST;
  while (h.busy >= most) await new Promise<void>((r) => h.wait.push(r)); h.busy++;
  while (busy >= GLOBAL) await new Promise<void>((r) => turn.push(r)); busy++;
  // fetch's own time limit does not fire for an answer that stalls halfway through its body; this one always does.
  const me = nth++; open.set(me, [url, Date.now()]);
  let timer: NodeJS.Timeout | undefined; const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('aborted: answer stalled')), 60_000); });
  try { return await Promise.race([f(), late]); } finally { clearTimeout(timer); open.delete(me); busy--; h.busy--; turn.shift()?.(); h.wait.shift()?.(); }
}
type Geo = { x?: number; y?: number; points?: number[][]; paths?: number[][][] };
interface Part { features: { geometry?: Geo; attributes?: Record<string, unknown> }[]; more: boolean; oid?: string }
const CAPS = new Set([500, 1000, 2000, 3000, 4000, 5000, 10_000]);
let requests = 0;
/** A nationwide table of points read once (<work dir>/points-<layer id>.json, [lng, lat] each): asked square by square it would take its publisher 40,000 slow questions. */
const held = new Map(fs.readdirSync(dir).flatMap((f) => { const id = /^points-(.+)\.json$/.exec(f)?.[1]; return id ? [[id, (JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8')) as number[][]).sort((a, b) => a[0] - b[0])] as const] : []; }));
const inBox = (p: number[][], b: number[]) => { let lo = 0, hi = p.length; while (lo < hi) { const m = (lo + hi) >> 1; if (p[m][0] < b[0]) lo = m + 1; else hi = m; } const out: number[][] = []; for (; lo < p.length && p[lo][0] <= b[2]; lo++) if (p[lo][1] >= b[1] && p[lo][1] <= b[3]) out.push(p[lo]); return out; };
/** How many records the publisher itself says are in the box. */
async function countOf(l: Layer, b: number[]): Promise<number> {
  if (held.has(l.id)) return inBox(held.get(l.id)!, b).length;
  requests++;
  const r = await fetch(`${l.url}/query`, { method: 'POST', signal: AbortSignal.timeout(45_000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; utility-map-check)' }, body: new URLSearchParams({ where: l.where, geometry: b.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true', f: 'json' }) });
  const d = await r.json() as { count?: number }; if (typeof d.count !== 'number') throw new Error('no count'); return d.count;
}
/** `by` is the record number field: pages are only complete when asked for in its order (without one, servers repeat some records and leave others out). */
/** Hosted layers give five times their usual page when asked (maxRecordCountFactor); the few that refuse are listed here. */
const small = new Set<string>();
/** Many cities' own servers refuse a question for no fields at all ("Failed to execute query"): these are asked for every field. */
const whole = new Set<string>();
async function ask(l: Layer, b: number[], offset = 0, by?: string): Promise<Part> {
  if (held.has(l.id)) return { features: inBox(held.get(l.id)!, b).map(([x, y]) => ({ geometry: { x, y } })), more: false };
  const big = /\/\/services[\w-]*\.arcgis\.com\//i.test(l.url) && !small.has(l.id);
  requests++;
  if (isSocrata(l.url)) { const d = await querySocrata(l.url, b as never, 50_000); return { features: d.features as Part['features'], more: d.truncated }; }
  const r = await fetch(`${l.url}/query`, { method: 'POST', signal: AbortSignal.timeout(45_000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; utility-map-check)' }, body: new URLSearchParams({ where: l.where, geometry: b.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnGeometry: 'true', outFields: by ?? (whole.has(l.id) ? '*' : ''), ...(by ? { orderByFields: by } : {}), geometryPrecision: '6', ...(l.line ? { maxAllowableOffset: '0.00002' } : {}), ...(offset ? { resultOffset: String(offset) } : {}), ...(big ? { maxRecordCountFactor: '5' } : {}), f: 'json' }) });
  const d = await r.json() as { features?: Part['features']; exceededTransferLimit?: boolean; objectIdFieldName?: string; properties?: { exceededTransferLimit?: boolean }; error?: { message?: string } };
  if (!d.features && big && d.error) { small.add(l.id); return ask(l, b, offset, by); }
  if (!d.features && d.error && !by && !whole.has(l.id)) { whole.add(l.id); return ask(l, b, offset, by); }
  if (!d.features) throw new Error(d.error?.message ?? `HTTP ${r.status}`);
  return { features: d.features, oid: d.objectIdFieldName, more: !!(d.exceededTransferLimit ?? d.properties?.exceededTransferLimit) || (d.exceededTransferLimit === undefined && CAPS.has(d.features.length)) };
}
const oids = new Map<string, Promise<string | undefined>>();
/** The record number field of a city's own server, if it can answer page by page. */
const oidOf = (l: Layer) => oids.get(l.id) ?? oids.set(l.id, slot(l.url, async () => {
  const d = await (await fetch(`${l.url}?f=json`, { signal: AbortSignal.timeout(30_000) })).json() as { objectIdField?: string; fields?: { name: string; type: string }[]; advancedQueryCapabilities?: { supportsPagination?: boolean } };
  return d.advancedQueryCapabilities?.supportsPagination ? d.objectIdField ?? d.fields?.find((f) => f.type === 'esriFieldTypeOID')?.name : undefined;
}).catch(() => undefined)).get(l.id)!;
/** Servers whose connections fail one after another: down for this run, their areas blocked, after 8 in a row. */
const down = new Map<string, number>(), isDown = (u: string) => (down.get(hostOf(u)) ?? 0) >= 8;
const failing = new Map<string, number>(); // layers that failed several times running are left for --retry

async function measure(c: County): Promise<CountyFile> {
  const t0 = Date.now(), r0 = requests, bgs = (await blockGroups(c.id.slice(0, 2))).get(c.id) ?? [];
  const res: CountyFile = { id: c.id, on: new Date().toISOString().slice(0, 10), hoods: [], km: 0, layers: 0, requests: 0, records: 0, bad: 0, silent: [], seconds: 0 };
  if (!bgs.length) return res;
  const lat0 = (c.b[1] + c.b[3]) / 2, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_540;
  // Block groups by 0.02° square, to find the one a point is in.
  const G = 50, index = new Map<number, number[]>(), gk = (x: number, y: number) => (x + 20_000) * 100_000 + y + 5000;
  bgs.forEach((g, i) => { for (let x = Math.floor(g.b[0] * G); x <= Math.floor(g.b[2] * G); x++) for (let y = Math.floor(g.b[1] * G); y <= Math.floor(g.b[3] * G); y++) { const k = gk(x, y), a = index.get(k); if (a) a.push(i); else index.set(k, [i]); } });
  let last = 0;
  const hoodAt = (x: number, y: number): number => { if (within(x, y, bgs[last])) return last; for (const i of index.get(gk(Math.floor(x * G), Math.floor(y * G))) ?? []) if (i !== last && within(x, y, bgs[i])) return (last = i); return -1; };

  // Every street, a point each STEP metres.
  const roads = await zip(`ROADS/tl_2025_${c.id}_roads.zip`).catch(async (e) => { const r = await zip(`../TIGER2024/ROADS/tl_2024_${c.id}_roads.zip`).catch(() => { throw e; }); res.roads = '2024'; return r; }), col = columns(roads.dbf, ['MTFCC', 'FULLNAME']), USE = new Set(['S1200', 'S1400', 'S1640', 'S1740']);
  let n = 0, X = new Float64Array(1 << 16), Y = new Float64Array(1 << 16), B = new Int32Array(1 << 16), S = new Int32Array(1 << 16); const streetIds = new Map<string, number>(), streetHood: number[] = [], squares = new Set<string>();
  const grow = <T extends Float64Array | Int32Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a as never); return b; };
  for (const { i, parts } of shapes(roads.shp)) {
    const [cls, name] = col(i); if (!USE.has(cls)) continue;
    for (const p of parts) for (let k = 2, carry = STEP / 2; k < p.length; k += 2) {
      const ax = p[k - 2], ay = p[k - 1], dx = p[k] - ax, dy = p[k + 1] - ay, len = Math.hypot(dx * kx, dy * ky);
      for (; carry <= len; carry += STEP) {
        const t = carry / (len || 1), x = ax + dx * t, y = ay + dy * t, h = hoodAt(x, y); if (h < 0) continue;
        if (n === X.length) { X = grow(X); Y = grow(Y); B = grow(B); S = grow(S); }
        const key = `${h}|${name || `#${i}`}`; let s = streetIds.get(key); if (s === undefined) { s = streetIds.size; streetIds.set(key, s); streetHood.push(h); }
        X[n] = x * kx; Y[n] = y * ky; B[n] = h; S[n] = s; n++; squares.add(`${Math.floor(x * 10)},${Math.floor(y * 10)}`);
      }
      carry -= len;
    }
  }
  // Street points filed by 60 m squares.
  const C = 60, ck = (x: number, y: number) => (x + 400_000) * 1_000_000 + y + 10_000, cells = new Map<number, number[]>();
  for (let i = 0; i < n; i++) { const k = ck(Math.floor(X[i] / C), Math.floor(Y[i] / C)), a = cells.get(k); if (a) a.push(i); else cells.set(k, [i]); }
  const mark = new Uint8Array(n), K = HOOD_KINDS.length, lines = new Int32Array(bgs.length * K), points = new Int32Array(bgs.length * K);
  const along = (ax: number, ay: number, bx: number, by: number, bit: number) => {
    const len = Math.hypot(bx - ax, by - ay), m = Math.max(1, Math.ceil(len / 240));
    for (let q = 0; q < m; q++) {
      const x0 = ax + ((bx - ax) * q) / m, y0 = ay + ((by - ay) * q) / m, x1 = ax + ((bx - ax) * (q + 1)) / m, y1 = ay + ((by - ay) * (q + 1)) / m, dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy;
      for (let cx = Math.floor((Math.min(x0, x1) - ALONG) / C); cx <= Math.floor((Math.max(x0, x1) + ALONG) / C); cx++) for (let cy = Math.floor((Math.min(y0, y1) - ALONG) / C); cy <= Math.floor((Math.max(y0, y1) + ALONG) / C); cy++) {
        const a = cells.get(ck(cx, cy)); if (!a) continue;
        for (const i of a) { if (mark[i] & bit) continue; const px = X[i] - x0, py = Y[i] - y0, t = L ? Math.max(0, Math.min(1, (px * dx + py * dy) / L)) : 0, ex = px - t * dx, ey = py - t * dy; if (ex * ex + ey * ey <= ALONG * ALONG) mark[i] |= bit; }
      }
    }
  };
  const okay = (p: number[] | undefined) => !!p && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
  const take = (l: Layer, part: Part, box: number[]) => {
    const bit = 1 << l.kind, one = l.minus ? -1 : 1;
    for (const f of part.features) {
      const g = f.geometry; if (!g) continue;
      // A record is counted once: in the box its middle is in.
      const count = (x: number, y: number, into: Int32Array) => { if (x < box[0] || x >= box[2] || y < box[1] || y >= box[3]) return; res.records += one; const h = hoodAt(x, y); if (h >= 0) into[h * K + l.kind] += one; };
      if (g.paths) {
        const path = g.paths[0], mid = path?.[path.length >> 1]; if (!okay(mid)) { res.bad++; continue; }
        count(mid[0], mid[1], l.street ? lines : points);
        if (l.street && !l.minus) for (const p of g.paths) for (let i = 1; i < p.length; i++) if (okay(p[i - 1]) && okay(p[i])) along(p[i - 1][0] * kx, p[i - 1][1] * ky, p[i][0] * kx, p[i][1] * ky, bit);
      } else { const p = g.points?.[0] ?? (g.x === undefined ? undefined : [g.x, g.y!]); if (okay(p)) count(p![0], p![1], points); else res.bad++; }
    }
  };
  const failed = new Map<string, Set<number>>(), silent = new Set<string>(), used = new Set<string>();
  const pad = ALONG / ky;
  /** Reads a box page by page in record order, each record once, and checks the total against the publisher's own count. */
  const paged = async (l: Layer, asked: number[], box: number[], oid: string): Promise<boolean> => {
    const seen = new Set<unknown>();
    const want = await slot(l.url, () => countOf(l, asked)).catch(() => slot(l.url, () => countOf(l, asked))).catch(() => -1); if (want < 0) return false;
    for (let at = 0; at < 1_000_000;) {
      let next: Part | null = null; for (let i = 0; i < 2 && !next; i++) next = await slot(l.url, () => ask(l, asked, at, oid)).catch(() => null);
      if (!next) return false;
      const fresh = next.features.filter((f) => { const k = f.attributes?.[oid]; if (seen.has(k)) return false; seen.add(k); return true; });
      take(l, { ...next, features: fresh }, box); at += next.features.length; if (!next.more || !next.features.length) break;
    }
    return seen.size >= want * 0.999;
  };
  const visit = async (l: Layer, box: number[], depth: number): Promise<boolean> => {
    if ((failing.get(l.id) ?? 0) >= 6 || isDown(l.url)) return false;
    const asked = [box[0] - pad * 1.5, box[1] - pad, box[2] + pad * 1.5, box[3] + pad].map((v) => Math.round(v * 1e6) / 1e6);
    let part: Part | null = null;
    for (let i = 0; i < 2 && !part; i++) part = await slot(l.url, () => {
      if (isDown(l.url)) throw new Error('server down');
      return ask(l, asked).then((r) => { down.delete(hostOf(l.url)); return r; }, (e: Error) => { if (/fetch failed|aborted|not valid JSON|HTTP 5/.test(e.message)) down.set(hostOf(l.url), (down.get(hostOf(l.url)) ?? 0) + 1); throw e; });
    }).catch(() => null);
    if (part) {
      failing.delete(l.id); take(l, part, box);
      if (!part.more) return true;
      // Hosted services are read again page by page in record order, and checked against their own count; others are asked for each quarter.
      if (/\/\/services[\w-]*\.arcgis\.com\//i.test(l.url) && part.oid) {
        untake(l, part, box); return paged(l, asked, box, part.oid);
      }
      // Over a page of records at nearly one spot (the meters of a tower): smaller squares do not help, pages do.
      if (depth >= 6) { const oid = await oidOf(l); if (!oid) return false; untake(l, part, box); return paged(l, asked, box, oid); }
    } else { failing.set(l.id, (failing.get(l.id) ?? 0) + 1); if (depth >= 2 || isDown(l.url)) return false; }
    const mx = (box[0] + box[2]) / 2, my = (box[1] + box[3]) / 2;
    // The first answer's records are already marked; counting starts again in the quarters, so take its counts back.
    if (part) untake(l, part, box);
    const r = await Promise.all([[box[0], box[1], mx, my], [mx, box[1], box[2], my], [box[0], my, mx, box[3]], [mx, my, box[2], box[3]]].map((b) => visit(l, b, depth + 1)));
    return r.every(Boolean);
  };
  const untake = (l: Layer, part: Part, box: number[]) => { const into = l.street ? lines : points, one = l.minus ? -1 : 1; for (const f of part.features) { const g = f.geometry, p = g?.paths ? g.paths[0]?.[g.paths[0].length >> 1] : g?.points?.[0] ?? (g?.x === undefined ? undefined : [g.x, g.y!]); if (!okay(p) || p![0] < box[0] || p![0] >= box[2] || p![1] < box[1] || p![1] >= box[3]) continue; res.records -= one; const h = hoodAt(p![0], p![1]); if (h >= 0) into[h * K + l.kind] -= one; } };
  await Promise.all([...squares].flatMap((s) => (bySquare.get(s) ?? []).map(async (l) => {
    const [x, y] = s.split(',').map(Number); used.add(l.id);
    const box = [x / 10, y / 10, (x + 1) / 10, (y + 1) / 10];
    if (localLine(l.id)) {
      take(l, { features: (await snapshotLines(l.id)).get(s) ?? [], more: false }, box);
      return;
    }
    if (!(await visit(l, box, 0)) && !l.minus) { silent.add(l.id); (failed.get(s) ?? failed.set(s, new Set()).get(s)!).add(l.kind); }
  })));

  // Results.
  const total = new Int32Array(bgs.length), hit = new Int32Array(bgs.length * K), sTotal = new Int32Array(streetIds.size), sHit = new Int32Array(streetIds.size * K), sil = new Uint8Array(bgs.length);
  for (let i = 0; i < n; i++) {
    total[B[i]]++; sTotal[S[i]]++;
    for (let k = 0; k < K; k++) if (mark[i] & (1 << k)) { hit[B[i] * K + k]++; sHit[S[i] * K + k]++; }
    if (failed.size) for (const k of failed.get(`${Math.floor(X[i] / kx * 10)},${Math.floor(Y[i] / ky * 10)}`) ?? []) sil[B[i]] |= 1 << k;
  }
  const streets = new Int32Array(bgs.length), mapped = new Int32Array(bgs.length * K);
  streetHood.forEach((h, s) => { streets[h]++; for (let k = 0; k < K; k++) if (sHit[s * K + k] >= 0.8 * sTotal[s]) mapped[h * K + k]++; });
  res.hoods = bgs.map((g, h) => ({
    id: g.id, at: g.at, km: Math.round((total[h] * STEP) / 100) / 10, streets: streets[h],
    u: HOOD_KINDS.map((_, k) => {
      const share = total[h] ? hit[h * K + k] / total[h] : 0, l = lines[h * K + k], p = points[h * K + k], shy = !!(sil[h] & (1 << k));
      const level = share >= 0.8 ? 'N' : share >= 0.2 ? 'P' : l > 0 || hit[h * K + k] ? 'S' : p > 0 ? 'o' : shy ? '?' : '-';
      return [shy && level !== 'N' && level !== '?' ? `${level}?` : level, Math.round(share * 100), mapped[h * K + k], l, p] as Cell;
    }),
  }));
  res.km = Math.round((n * STEP) / 1000); res.layers = used.size; res.requests = requests - r0; res.silent = [...silent]; res.seconds = Math.round((Date.now() - t0) / 1000);
  return res;
}

const listed = (k: string) => (opt(k) ? new Set(JSON.parse(fs.readFileSync(opt(k)!, 'utf8')) as string[]) : null);
/** --counties=<ids.json> --done=<file>: these counties again, whole, each once. --except=<ids.json>: `add` leaves these to such a run. */
const doneFile = opt('done'), again = new Set(doneFile && fs.existsSync(doneFile) ? fs.readFileSync(doneFile, 'utf8').split('\n').filter(Boolean) : []);
const only = listed('counties'), except = listed('except') ?? new Set<string>();
if (adding) {
  const log = args[3], [k, of] = (args[4] ?? '0/1').split('/').map(Number), ended = new Set(fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ')[0]) : []);
  // Counties by the squares their box touches; a square on a border belongs to both.
  const todo = counties.filter((c, i) => i % of === k && !except.has(c.id) && !ended.has(c.id) && read(c.id) && (() => { for (let x = Math.floor(c.b[0] * 10); x <= Math.floor(c.b[2] * 10); x++) for (let y = Math.floor(c.b[1] * 10); y <= Math.floor(c.b[3] * 10); y++) if (bySquare.has(`${x},${y}`)) return true; return false; })());
  console.log(`${todo.length} counties reached by ${layers.length} new layers`); let at = 0, n = 0, better = 0; const t0 = Date.now(), until = Date.now() + Number(opt('seconds') ?? 1e7) * 1000;
  await Promise.all(Array.from({ length: Number(opt('side') ?? 5) }, async () => { while (at < todo.length && Date.now() < until) {
    const c = todo[at++];
    try {
      const now = await measure(c), was = read(c.id)!, r = addTo(was, now);
      r.hoods.forEach((h, i) => { if (h.u.some((x, j) => rank(x[0]) < rank(was.hoods[i].u[j][0]))) better++; });
      fs.writeFileSync(`${fileOf(c.id)}.part`, JSON.stringify(r)); fs.renameSync(`${fileOf(c.id)}.part`, fileOf(c.id)); fs.appendFileSync(log, `${c.id} ${now.silent.length} ${now.records}\n`);
      if (++n % 50 === 0) console.log(`${n}/${todo.length} counties, ${better} neighborhoods better, ${requests} requests, ${Math.round((Date.now() - t0) / 1000)} s`);
    } catch (e) { console.log('left for the next run:', c.id, c.name, (e as Error).message.slice(0, 120)); }
  } }));
  console.log('stopped:', n, 'counties,', better, 'neighborhoods better,', Math.round((Date.now() - t0) / 1000), 's'); process.exit(0);
}
const [k, of] = (args[2]?.match(/^\d+\/\d+$/) ? args[2] : '0/1').split('/').map(Number), end = Date.now() + Number(opt('seconds') ?? 1e7) * 1000;
const todo = counties.filter((c, i) => only ? only.has(c.id) && i % of === k && !again.has(c.id) : (opt('county') ? c.id === opt('county') : (!opt('state') || FIPS[c.id.slice(0, 2)] === opt('state')) && i % of === k) && (opt('county') || (args.includes('--retry') ? !!read(c.id)?.silent.length : !fs.existsSync(fileOf(c.id)))));
if (args.includes('--reverse')) todo.reverse();
console.log(`${todo.length} counties to evaluate, ${layers.length} layers`);
let at = 0, done = 0, areas = 0; const t0 = Date.now();
await Promise.all(Array.from({ length: Number(opt('side') ?? 5) }, async () => {
  while (at < todo.length && Date.now() < end) {
    const c = todo[at++]; if (!only && !opt('county') && !args.includes('--retry') && fs.existsSync(fileOf(c.id))) continue; // finished by another run meanwhile
    try { const r = await measure(c), was = read(c.id);
      // A repeat on a bad day for the publishers never replaces a more complete result of the past week.
      if (only && was && r.silent.length) { // a publisher silent today: what it answered before stands beside today's new records
        const by = new Map(was.hoods.map((h) => [h.id, h])); for (const h of r.hoods) { const o = by.get(h.id); if (o) h.u = h.u.map((x, i) => { const y = o.u[i]; return (rank(y[0]) < rank(x[0]) || (rank(y[0]) === rank(x[0]) && x[0].endsWith('?')) ? [y[0], Math.max(x[1], y[1]), Math.max(x[2], y[2]), Math.max(x[3], y[3]), Math.max(x[4], y[4])] : x) as Cell; }); }
        const mute = new Set(was.silent); r.silent = r.silent.filter((l) => mute.has(l)); // silent both times
      } else if (was && was.hoods.length === r.hoods.length && was.silent.length < r.silent.length && Date.now() - Date.parse(was.on) < 7 * 864e5) { console.log(`kept the earlier result: ${c.id} ${c.name}, ${was.silent.length} silent then, ${r.silent.length} now`); continue; }
      fs.writeFileSync(`${fileOf(c.id)}.part`, JSON.stringify(r)); fs.renameSync(`${fileOf(c.id)}.part`, fileOf(c.id)); done++; if (doneFile) fs.appendFileSync(doneFile, `${c.id}\n`); areas += r.hoods.length; if (done % 20 === 0 || todo.length < 6) console.log(`${done}/${todo.length} counties, ${areas} neighborhoods, ${requests} requests, ${Math.round((Date.now() - t0) / 1000)} s; last ${c.name} ${c.st}: ${r.hoods.length} neighborhoods, ${r.km} km, ${r.records} records, ${r.silent.length} silent, ${r.seconds} s`); }
    catch (e) { console.log('left for the next run:', c.id, c.name, (e as Error).message.slice(0, 120), String(((e as Error).cause as { code?: string } | undefined)?.code ?? '')); }
  }
}));
console.log('stopped:', done, 'counties,', areas, 'neighborhoods,', Math.round((Date.now() - t0) / 1000), 's');
process.exit(0);
