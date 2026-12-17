/**
 * Coverage audit: how many public records each US county and city really has, per utility, by asking every listed layer
 * for its count inside the Census boundary. Resumable. Counts are records found, not a share of what is in the ground.
 *   npx tsx scripts/audit-us-coverage.mts <work folder> bounds|counties|places
 * Then: npx tsx scripts/build-us-coverage.mts <work folder>
 */
import { whereOf } from '../api/_lib/layerFilter.js';
import fs from 'node:fs';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { isSocrata } from '../api/_lib/socrata.js';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';

const [dir, what] = process.argv.slice(2) as [string, 'bounds' | 'counties' | 'places'];
type Ring = [number, number][];
export interface Area { id: string; name: string; st: string; b: [number, number, number, number]; rings: Ring[]; pop?: number }
const TIGER = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb';
const UA = { 'User-Agent': 'Ractify/1.0' };
const get = async (url: string, body?: URLSearchParams, ms = 45_000) => { const r = await fetch(url, { method: body ? 'POST' : 'GET', body, headers: UA, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json() as Record<string, any>; };

async function areas(kind: 'counties' | 'places'): Promise<Area[]> {
  const file = `${dir}/${kind}.json`;
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')) as Area[];
  const url = kind === 'counties' ? `${TIGER}/State_County/MapServer/1/query` : `${TIGER}/Places_CouSub_ConCity_SubMCD/MapServer/4/query`;
  const out: Area[] = [];
  for (let st = 1; st <= 78; st++) {
    const s2 = String(st).padStart(2, '0');
    for (let off = 0; ; off += 200) {
      const d = await get(url, new URLSearchParams({ where: `STATE='${s2}'`, outFields: 'GEOID,NAME,STATE', outSR: '4326', returnGeometry: 'true', maxAllowableOffset: kind === 'counties' ? '0.002' : '0.0005', geometryPrecision: '4', resultOffset: String(off), resultRecordCount: '200', orderByFields: 'GEOID', f: 'json' }), 120_000);
      if (d.error) throw new Error(JSON.stringify(d.error));
      for (const f of d.features ?? []) {
        const rings = (f.geometry?.rings ?? []).filter((r: Ring) => r.length > 3) as Ring[]; if (!rings.length) continue;
        const p = rings.flat(); let b: Area['b'] = [180, 90, -180, -90]; for (const [x, y] of p) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
        out.push({ id: f.attributes.GEOID, name: f.attributes.NAME, st: f.attributes.STATE, b, rings });
      }
      if ((d.features ?? []).length < 200) break;
    }
    console.log(kind, s2, out.length);
  }
  fs.writeFileSync(file, JSON.stringify(out));
  return out;
}

const hits = (a: number[], b: number[]) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const counties = await areas('counties');
if (what === 'bounds') { await areas('places'); process.exit(0); }
const list = what === 'places' ? await areas('places') : counties;
const layers = [
  ...US_ROWS.map((r) => ({ id: r[0], url: r[1], layer: r[5] as string, noun: US_TEXT[r[6]], line: r[7] === 'l', extent: r[8] as number[] })),
  ...SOURCES.filter((s) => s.class === 'official_record').flatMap((s) => s.layers.filter((l) => l.url && /(Feature|Map)Server\/\d+$/i.test(l.url)).map((l) => ({ id: l.id, url: l.url!, layer: l.layer as string, noun: l.noun, line: l.geometry === 'line', extent: l.coverage as number[] }))),
].filter((l) => ['water', 'sewer', 'storm'].includes(l.layer));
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
async function count(url: string, a: Area): Promise<number> {
  if (isSocrata(url)) {
    const u = new URL(url), g = u.searchParams.get('geom')!;
    const d = await get(`${u.origin}${u.pathname}.json`.concat('?', new URLSearchParams({ $select: 'count(*) as n', $where: `intersects(${g},'POLYGON((${a.b[0]} ${a.b[1]},${a.b[2]} ${a.b[1]},${a.b[2]} ${a.b[3]},${a.b[0]} ${a.b[3]},${a.b[0]} ${a.b[1]}))')` }).toString())) as unknown as { n: string }[];
    return Number(d[0].n);
  }
  const d = await get(`${url}/query`, new URLSearchParams({ where: whereOf(url), geometry: JSON.stringify({ rings: a.rings, spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryPolygon', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true', returnGeometry: 'false', f: 'json' }));
  if (typeof d.count !== 'number') throw new Error(JSON.stringify(d.error ?? d).slice(0, 100));
  return d.count;
}
// At most 2 questions at a time per publisher, 40 in all.
let n = 0, bad = 0; const t0 = Date.now();
const queues = [...jobs.values()].flatMap((q) => [q, q]);
console.log(what, total, 'questions to', jobs.size, 'publishers');
let qi = 0;
await Promise.all(Array.from({ length: 40 }, async () => {
  while (qi < queues.length) {
    const q = queues[qi++]; let fails = 0;
    for (let j = q.shift(); j; j = q.shift()) {
      try { out.write(`${JSON.stringify({ k: j.k, n: await count(j.url, j.a) })}\n`); fails = 0; }
      catch { bad++; if (++fails > 15) { q.length = 0; break; } }
      if (++n % 1000 === 0) console.log(`${n}/${total}, ${bad} unanswered, ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  }
}));
out.end(() => { console.log(`done ${n}/${total}, ${bad} unanswered, ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(0); });
