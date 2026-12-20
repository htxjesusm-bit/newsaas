/**
 * Water systems audit: for every community water system in EPA's service area dataset, how many real water main records
 * the catalog's layers hold inside its service area. Resumable; counts are records found, never a share of what is buried.
 *   npx tsx scripts/audit-us-water-systems.mts <work folder> fetch     EPA service areas → <folder>/water-systems.json
 *   npx tsx scripts/audit-us-water-systems.mts <work folder> count     main records per system → <folder>/water-systems.jsonl
 *   npx tsx scripts/audit-us-water-systems.mts <work folder> build     → api/_lib/waterSystems.data.ts
 * `count` asks a layer only for systems in counties where the coverage audit found its records (<folder>/counties.jsonl),
 * and a layer that audit has not counted for every system inside its own extent.
 */
import fs from 'node:fs';
import { whereOf } from '../api/_lib/layerFilter.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { kindOf } from '../api/_lib/usCoverage.js';
import { isSocrata } from '../api/_lib/socrata.js';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';
import { EPA_WATER_SYSTEMS, stateTotals, statusOf, type SystemRow } from '../api/_lib/waterSystems.js';
import { asText } from './dataFile.mjs';

const [dir, what] = process.argv.slice(2) as [string, 'fetch' | 'count' | 'build'];
type Ring = [number, number][];
interface Sys { id: string; name: string; st: string; pop: number; b: [number, number, number, number]; rings: Ring[]; modeled: boolean }
const UA = { 'User-Agent': 'gis-coverage-audit/1.0' };
const get = async (url: string, body?: URLSearchParams, ms = 60_000) => { const r = await fetch(url, { method: body ? 'POST' : 'GET', body, headers: UA, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json() as Record<string, any>; };
const sysFile = `${dir}/water-systems.json`;

if (what === 'fetch') {
  const out: Sys[] = [];
  for (let off = 0; ; off += 500) {
    let d: Record<string, any> | null = null;
    for (let tries = 0; !d; tries++) {
      try { d = await get(`${EPA_WATER_SYSTEMS}/query`, new URLSearchParams({ where: '1=1', outFields: 'PWSID,PWS_Name,Population_Served_Count,Data_Provider_Type,Model_Method', outSR: '4326', returnGeometry: 'true', maxAllowableOffset: '0.001', geometryPrecision: '4', orderByFields: 'OBJECTID', resultOffset: String(off), resultRecordCount: '500', f: 'json' })); }
      catch (e) { if (tries > 4) throw e; await new Promise((r) => setTimeout(r, 5000)); }
    }
    if (d.error) throw new Error(JSON.stringify(d.error));
    for (const f of d.features ?? []) {
      const a = f.attributes, rings = (f.geometry?.rings ?? []).filter((r: Ring) => r.length > 3) as Ring[];
      if (!rings.length || !a.PWSID) continue;
      let b: Sys['b'] = [180, 90, -180, -90]; for (const [x, y] of rings.flat()) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
      // EPA states for each area whether a state or utility supplied it or EPA modeled it from parcels or towns.
      // A model method (Random Forest, Decision Tree, Parcel, OSM) means EPA estimated the area; none means it was supplied.
      const modeled = !!String(a.Model_Method ?? '').trim();
      out.push({ id: String(a.PWSID), name: String(a.PWS_Name ?? '').trim(), st: /^\d\d/.test(String(a.PWSID)) ? `R${Number(String(a.PWSID).slice(0, 2))}` : String(a.PWSID).slice(0, 2), pop: Number(a.Population_Served_Count) || 0, b: b.map((v) => Math.round(v * 1e4) / 1e4) as Sys['b'], rings, modeled });
    }
    if ((d.features ?? []).length === 0) break;
    if (off % 5000 === 0) console.log('systems', out.length);
  }
  fs.writeFileSync(sysFile, JSON.stringify(out));
  console.log('systems', out.length, 'people', out.reduce((s, x) => s + x.pop, 0));
  process.exit(0);
}

const systems = JSON.parse(fs.readFileSync(sysFile, 'utf8')) as Sys[];
/** Federal range and forest water lines (livestock and wildlife pipelines) serve no community water system. */
const RANGE = /\/\/(gis\.blm\.gov|apps\.fs\.usda\.gov|[^/]*\.fs\.fed\.us)\//i;
const layers = [
  ...US_ROWS.map((r) => ({ id: r[0], url: r[1], layer: r[5] as string, noun: US_TEXT[r[6]], line: r[7] === 'l', extent: r[8] as number[] })),
  ...SOURCES.filter((s) => s.class === 'official_record').flatMap((s) => s.layers.filter((l) => l.url && /(Feature|Map)Server\/\d+$/i.test(l.url)).map((l) => ({ id: l.id, url: l.url!, layer: l.layer as string, noun: l.noun, line: l.geometry !== 'point', extent: l.coverage as number[] }))),
].filter((l) => kindOf(l.layer, l.noun, l.line) === 0 && !RANGE.test(l.url));
const log = `${dir}/water-systems.jsonl`;
const results = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x) as { k: string; n: number }) : []);

if (what === 'build') {
  const mains = new Map<string, { n: number; layers: number }>();
  const counted = new Set(layers.map((l) => l.id));
  for (const r of results()) { if (r.n <= 0 || !counted.has(r.k.split('|')[0])) continue; const id = r.k.split('|')[1]; const m = mains.get(id) ?? { n: 0, layers: 0 }; m.n += r.n; m.layers++; mains.set(id, m); }
  // Tribal systems are filed under their EPA region number ("01"…"10") instead of a state: written R1…R10.
  const all: SystemRow[] = systems.map((s) => [s.id, s.name, /^\d\d$/.test(s.st) ? `R${Number(s.st)}` : s.st, s.pop, s.b, mains.get(s.id)?.n ?? 0, mains.get(s.id)?.layers ?? 0, s.modeled ? 1 : 0]);
  // EPA lists a system with two separate areas twice (Xenia, IA): one system, its larger figure, a box around both.
  const one = new Map<string, SystemRow>();
  for (const r of all) { const had = one.get(r[0]); if (!had) { one.set(r[0], r); continue; } const [a, b] = had[3] >= r[3] ? [had, r] : [r, had]; one.set(r[0], [a[0], a[1], a[2], a[3], [Math.min(a[4][0], b[4][0]), Math.min(a[4][1], b[4][1]), Math.max(a[4][2], b[4][2]), Math.max(a[4][3], b[4][3])], a[5], a[6], a[7]]); }
  const rows = [...one.values()];
  // Every system counts in the state totals; the list itself keeps systems serving 1,000 or more people (about 17,000).
  const kept = rows.filter((r) => r[3] >= 1000).sort((a, b) => b[3] - a[3]);
  // Smaller systems keep only a main count above zero: one that is in neither list was counted and has none.
  const small = rows.filter((r) => r[3] < 1000 && r[5] > 0).map((r) => [r[0], r[5], r[6]]);
  const totals = stateTotals(rows);
  const asOf = new Date().toISOString().slice(0, 10);
  fs.writeFileSync('api/_lib/waterSystems.data.ts', `/* Generated by scripts/audit-us-water-systems.mts on ${asOf}. Do not edit. */\nimport type { SystemRow } from './waterSystems.js';\nexport const WS_AS_OF = '${asOf}';\nexport const WS_ROWS: SystemRow[] = ${asText(JSON.stringify(kept))};\n/** Systems serving fewer than 1,000 people with mains on record: id, main records, layers holding them. */\nexport const WS_SMALL: [string, number, number][] = ${asText(JSON.stringify(small))};\nexport const WS_STATES: ReturnType<typeof import('./waterSystems.js').stateTotals> = ${asText(JSON.stringify(totals))};\n`);
  const by = (s: string) => rows.filter((r) => statusOf(r[5], r[3]) === s);
  const pop = (r: SystemRow[]) => r.reduce((x, y) => x + y[3], 0);
  console.log('systems', rows.length, 'kept', kept.length, ...['mapped', 'partial', 'missing'].map((s) => `${s} ${by(s).length} (${Math.round((100 * pop(by(s))) / pop(rows))}% of people)`));
  process.exit(0);
}

// count
const counties = JSON.parse(fs.readFileSync(`${dir}/counties.json`, 'utf8')) as { id: string; b: number[] }[];
const countyBox = new Map(counties.map((c) => [c.id, c.b]));
const hits = (a: number[], b: number[]) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const where = new Map<string, number[][]>();
for (const x of fs.readFileSync(`${dir}/counties.jsonl`, 'utf8').split('\n').filter(Boolean)) {
  const r = JSON.parse(x) as { k: string; n: number }; if (r.n <= 0) continue;
  const [l, c] = r.k.split('|'); const b = countyBox.get(c); if (b) (where.get(l) ?? where.set(l, []).get(l)!).push(b);
}
const done = new Set(results().map((r) => r.k));
const jobs = new Map<string, { k: string; url: string; s: Sys }[]>(); let total = 0;
for (const l of layers) {
  // Counties where the coverage audit found the layer's records narrow the question; a layer it has not counted is asked
  // for every system inside its own extent.
  const boxes = where.get(l.id);
  for (const s of systems) {
    if (!hits(l.extent, s.b) || (boxes && !boxes.some((b) => hits(b, s.b)))) continue;
    const k = `${l.id}|${s.id}`; if (done.has(k)) continue;
    const h = /^services[\w-]*\.arcgis\.com$/i.test(new URL(l.url).hostname) ? new URL(l.url).pathname.split('/')[1] : new URL(l.url).hostname;
    (jobs.get(h) ?? jobs.set(h, []).get(h)!).push({ k, url: l.url, s }); total++;
  }
}
const out = fs.createWriteStream(log, { flags: 'a' });
async function count(url: string, s: Sys, id: string): Promise<number> {
  if (isSocrata(url)) {
    const u = new URL(url), g = u.searchParams.get('geom')!;
    const d = await get(`${u.origin}${u.pathname}.json?${new URLSearchParams({ $select: 'count(*) as n', $where: `intersects(${g},'POLYGON((${s.b[0]} ${s.b[1]},${s.b[2]} ${s.b[1]},${s.b[2]} ${s.b[3]},${s.b[0]} ${s.b[3]},${s.b[0]} ${s.b[1]}))')` })}`) as unknown as { n: string }[];
    return Number(d[0].n);
  }
  const ask = async (rings: Ring[]) => get(`${url}/query`, new URLSearchParams({ where: whereOf(url, id), geometry: JSON.stringify({ rings, spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryPolygon', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true', returnGeometry: 'false', f: 'json' }));
  let d = await ask(s.rings);
  // Some servers refuse EPA's generalized outline (hundreds of parcel rings); its convex hull is asked instead, which can
  // count a few records just outside the area.
  if (typeof d.count !== 'number' && d.error) d = await ask([hull(s.rings.flat())]);
  if (typeof d.count !== 'number') throw new Error(JSON.stringify(d.error ?? d).slice(0, 100));
  return d.count;
}
/** Convex hull, clockwise (the outer-ring order ArcGIS expects). */
function hull(pts: Ring): Ring {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Ring = [], upper: Ring = [];
  for (const x of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], x) <= 0) lower.pop(); lower.push(x); }
  for (const x of [...p].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], x) <= 0) upper.pop(); upper.push(x); }
  const ccw = [...lower.slice(0, -1), ...upper.slice(0, -1)];
  const cw = ccw.reverse();
  return [...cw, cw[0]];
}
// At most 2 questions at a time per publisher, 40 in all.
let n = 0, bad = 0; const t0 = Date.now();
const queues = [...jobs.values()].flatMap((q) => [q, q]);
console.log('count', total, 'questions to', jobs.size, 'publishers for', systems.length, 'systems');
if (process.env.LEFT) console.log(JSON.stringify(Object.fromEntries([...jobs].map(([h, q]) => [h, [q.length, q[0]?.url]]))));
let qi = 0;
await Promise.all(Array.from({ length: 40 }, async () => {
  while (qi < queues.length) {
    const q = queues[qi++]; let fails = 0;
    for (let j = q.shift(); j; j = q.shift()) {
      try { out.write(`${JSON.stringify({ k: j.k, n: await count(j.url, j.s, j.k.split('|')[0]) })}\n`); fails = 0; }
      catch { bad++; if (++fails > 15) { q.length = 0; break; } }
      if (++n % 1000 === 0) console.log(`${n}/${total}, ${bad} unanswered, ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  }
}));
const left: Record<string, number> = {}; for (const [h, q] of jobs) if (q.length) left[h] = q.length;
if (process.env.LEFT) console.log(JSON.stringify(left));
out.end(() => { console.log(`done ${n}/${total}, ${bad} unanswered, ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(0); });
