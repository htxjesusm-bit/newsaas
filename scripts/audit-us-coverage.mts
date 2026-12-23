/**
 * Coverage audit: how many public records each US county and city really has, per utility, by asking every listed layer
 * for its count inside the Census boundary. Resumable. Counts are records found, not a share of what is in the ground.
 *   npx tsx scripts/audit-us-coverage.mts <work folder> bounds|counties|places [--only=<layer ids .json>]
 * Then: npx tsx scripts/build-us-coverage.mts <work folder>
 */
import { whereOf } from '../api/_lib/layerFilter.js';
import fs from 'node:fs';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { ELECTRIC_SOURCES } from '../api/_lib/electricSources.js';
import { kindOf } from '../api/_lib/usCoverage.js';
import { isSocrata } from '../api/_lib/socrata.js';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';

const [dir, what] = process.argv.slice(2) as [string, 'bounds' | 'counties' | 'places'];
type Ring = [number, number][];
export interface Area { id: string; name: string; st: string; b: [number, number, number, number]; rings: Ring[]; pop?: number }
const TIGER = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb';
const UA = { 'User-Agent': 'gis-coverage-audit/1.0' };
const get = async (url: string, body?: URLSearchParams, ms = 45_000) => { const r = await fetch(url, { method: body ? 'POST' : 'GET', body, headers: UA, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json() as Record<string, any>; };

/** CT, ME, MA, NH, NJ, NY, PA, RI, VT, WI. */
const TOWN_STATES = [9, 23, 25, 33, 34, 36, 42, 44, 50, 55];
async function areas(kind: 'counties' | 'places'): Promise<Area[]> {
  const file = `${dir}/${kind}.json`;
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')) as Area[];
  // Places: every incorporated city, town, village and borough (4), every census-designated place (5), and the towns and
  // townships with their own government (1) in the states where those are the municipalities and are not filed as places.
  const P = `${TIGER}/Places_CouSub_ConCity_SubMCD/MapServer`;
  const from: [string, string, number[] | null][] = kind === 'counties' ? [[`${TIGER}/State_County/MapServer/1/query`, '', null]]
    : [[`${P}/4/query`, '', null], [`${P}/5/query`, '', null], [`${P}/1/query`, " AND FUNCSTAT='A'", TOWN_STATES]];
  const out: Area[] = [];
  for (const [url, extra, only] of from) {
    for (let st = 1; st <= 78; st++) {
      const s2 = String(st).padStart(2, '0');
      if (only && !only.includes(st)) continue;
      for (let off = 0; ; off += 200) {
        const d = await get(url, new URLSearchParams({ where: `STATE='${s2}'${extra}`, outFields: 'GEOID,NAME,STATE', outSR: '4326', returnGeometry: 'true', maxAllowableOffset: kind === 'counties' ? '0.002' : '0.0005', geometryPrecision: '4', resultOffset: String(off), resultRecordCount: '200', orderByFields: 'GEOID', f: 'json' }), 120_000);
        if (d.error) throw new Error(JSON.stringify(d.error));
        for (const f of d.features ?? []) {
          const rings = (f.geometry?.rings ?? []).filter((r: Ring) => r.length > 3) as Ring[]; if (!rings.length) continue;
          const p = rings.flat(); let b: Area['b'] = [180, 90, -180, -90]; for (const [x, y] of p) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
          out.push({ id: f.attributes.GEOID, name: f.attributes.NAME, st: f.attributes.STATE, b, rings });
        }
        if ((d.features ?? []).length < 200) break;
      }
    }
    console.log(url.slice(-9), out.length);
  }
  fs.writeFileSync(file, JSON.stringify(out));
  return out;
}

const hits = (a: number[], b: number[]) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const counties = await areas('counties');
if (what === 'bounds') { await areas('places'); process.exit(0); }
const list = what === 'places' ? await areas('places') : counties;
const onlyFile = process.argv.find((x) => x.startsWith('--only='))?.slice(7);
/** Only these layers (new ones): build-us-coverage.mts --add joins their counts to the report already in the repo. */
const only = onlyFile ? new Set(JSON.parse(fs.readFileSync(onlyFile, 'utf8')) as string[]) : null;
const layers = [
  ...US_ROWS.map((r) => ({ id: r[0], url: r[1], layer: r[5] as string, noun: US_TEXT[r[6]], line: r[7] === 'l', extent: r[8] as number[] })),
  ...SOURCES.filter((s) => s.class === 'official_record' || s.id === 'coned-feeders' || ELECTRIC_SOURCES.includes(s)).flatMap((s) => s.layers.filter((l) => l.url && /(Feature|Map)Server\/\d+$/i.test(l.url)).map((l) => ({ id: l.id, url: l.url!, layer: l.layer as string, noun: l.noun, line: l.geometry === 'line', extent: l.coverage as number[] }))),
].filter((l) => kindOf(l.layer, l.noun, l.line) >= 0 && (!only || only.has(l.id)));
const log = `${dir}/${what}.jsonl`;
const done = new Set(fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((x) => (JSON.parse(x) as { k: string }).k) : []);
// Cities: only layers already found to have records in that county.
const inCounty = new Map<string, Set<string>>();
if (what === 'places') for (const x of fs.readFileSync(`${dir}/counties.jsonl`, 'utf8').split('\n').filter(Boolean)) { const r = JSON.parse(x) as { k: string; n: number }; if (r.n > 0) { const [l, c] = r.k.split('|'); (inCounty.get(l) ?? inCounty.set(l, new Set()).get(l)!).add(c); } }
const countyOf = new Map(counties.map((c) => [c.id, c]));

const jobs = new Map<string, { k: string; url: string; a: Area }[]>(); let total = 0;
for (const l of layers) {
  const within = what === 'places' ? [...(inCounty.get(l.id) ?? [])].map((c) => countyOf.get(c)!) : null;
  for (const a of list) {
    if (!hits(l.extent, a.b) || (within && !within.some((c) => c.st === a.st && hits(c.b, a.b)))) continue;
    const k = `${l.id}|${a.id}`; if (done.has(k)) continue;
    const h = /^services[\w-]*\.arcgis\.com$/i.test(new URL(l.url).hostname) ? new URL(l.url).pathname.split('/')[1] : new URL(l.url).hostname;
    (jobs.get(h) ?? jobs.set(h, []).get(h)!).push({ k, url: l.url, a }); total++;
  }
}
const out = fs.createWriteStream(log, { flags: 'a' });
/** Layers connected by hand may share one table, each with its own condition. */
const conditions = new Map(SOURCES.flatMap((x) => x.layers).flatMap((l) => (l.where ? [[l.id, l.where] as const] : [])));
const exacts = new Map<string, Promise<Ring[] | null>>();
/** The Census Bureau's own outline, not simplified. */
const exactRings = (geoid: string): Promise<Ring[] | null> => exacts.get(geoid) ?? exacts.set(geoid, (async () => {
  const layers = geoid.length === 5 ? ['State_County/MapServer/1'] : geoid.length === 7 ? ['Places_CouSub_ConCity_SubMCD/MapServer/4', 'Places_CouSub_ConCity_SubMCD/MapServer/5'] : ['Places_CouSub_ConCity_SubMCD/MapServer/1'];
  for (const l of layers) { const d = await get(`${TIGER}/${l}/query`, new URLSearchParams({ where: `GEOID='${geoid}'`, outFields: 'GEOID', outSR: '4326', returnGeometry: 'true', geometryPrecision: '7', f: 'json' })); const r = d.features?.[0]?.geometry?.rings as Ring[] | undefined; if (r?.length) return r; }
  return null;
})().catch(() => null)).get(geoid)!;
async function count(url: string, a: Area, id: string): Promise<number> {
  if (isSocrata(url)) {
    const u = new URL(url), g = u.searchParams.get('geom')!;
    const d = await get(`${u.origin}${u.pathname}.json`.concat('?', new URLSearchParams({ $select: 'count(*) as n', $where: `intersects(${g},'POLYGON((${a.b[0]} ${a.b[1]},${a.b[2]} ${a.b[1]},${a.b[2]} ${a.b[3]},${a.b[0]} ${a.b[3]},${a.b[0]} ${a.b[1]}))')` }).toString())) as unknown as { n: string }[];
    return Number(d[0].n);
  }
  const ask = (rings: Ring[]) => get(`${url}/query`, new URLSearchParams({ where: conditions.get(id) ?? whereOf(url, id), geometry: JSON.stringify({ rings, spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryPolygon', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true', returnGeometry: 'false', f: 'json' }));
  let d = await ask(a.rings);
  // A simplified outline can cross itself, and servers that keep their records in a database refuse it: ask with the exact one.
  if (typeof d.count !== 'number' && d.error?.code === 400) { const exact = await exactRings(a.id); if (exact) d = await ask(exact); }
  if (typeof d.count !== 'number') throw new Error(JSON.stringify(d.error ?? d).slice(0, 100));
  return d.count;
}
// At most 2 questions at a time per publisher, 40 in all.
let n = 0, bad = 0; const t0 = Date.now();
const queues = [...jobs.values()].flatMap((q) => [q, q]);
console.log(what, total, 'questions to', jobs.size, 'publishers');
if (process.env.LEFT) { console.log([...jobs].map(([h, q]) => `${h} ${q.length}`).sort((a, b) => Number(b.split(' ')[1]) - Number(a.split(' ')[1])).slice(0, 40).join(', ')); fs.writeFileSync(`${dir}/${what}.left.json`, JSON.stringify([...jobs.values()].flatMap((q) => q.map((j) => j.k)))); process.exit(0); } // LEFT=1: only says what is left, and lists it for build-us-coverage.mts
let qi = 0;
await Promise.all(Array.from({ length: 40 }, async () => {
  while (qi < queues.length) {
    const q = queues[qi++]; let fails = 0;
    for (let j = q.shift(); j; j = q.shift()) {
      try { out.write(`${JSON.stringify({ k: j.k, n: await count(j.url, j.a, j.k.split('|')[0]) })}\n`); fails = 0; }
      catch { bad++; if (++fails > 15) { q.length = 0; break; } }
      if (++n % 1000 === 0) console.log(`${n}/${total}, ${bad} unanswered, ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  }
}));
out.end(() => { console.log(`done ${n}/${total}, ${bad} unanswered, ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(0); });
