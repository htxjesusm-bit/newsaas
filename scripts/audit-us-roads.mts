/**
 * Roads and homes: which utility records does Ractify show beside real streets? Sample points are taken on Census
 * TIGER local roads (the streets homes front on), in every state: town streets (a random town or CDP, weighted by
 * residents) and rural roads (a random spot in the state). For each point, the map's own pipeline is asked exactly
 * as the browser asks it (discoverCell for the area, tileAction for each layer's street-level tile), and every
 * record within RADIUS metres is counted by utility and by kind of source:
 *   confirmed        official or utility records (agency, utility or connected official source)
 *   community only   only OpenStreetMap features
 *   none found       no record within RADIUS (not proof that nothing is buried there)
 * Transmission lines and pipelines are kept apart (`passing`) and never make a road "confirmed".
 *
 *   npx tsx scripts/audit-us-roads.mts <work dir> [points per state per kind]    resumable: <work dir>/roads.jsonl
 *   npx tsx scripts/audit-us-roads.mts <work dir> report
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { cellOf, discoverCell, tileBBox } from '../api/_lib/gisFetch.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { tileAction } from '../api/_lib/tileAction.js';
import { PLACES } from '../api/_lib/usCoverage.data.js';
import { FIPS } from '../api/_lib/usCoverage.js';
import { US_STATES } from '../api/_lib/engine/states.js';
import { homeKindOf } from '../api/_lib/engine/homes.js';

const [dir, arg] = process.argv.slice(2);
if (!dir) throw new Error('usage: audit-us-roads.mts <work dir> [n | report]');
const out = `${dir}/roads.jsonl`;
const RADIUS = 100;
type Row = { key: string; state: string; kind: 'town' | 'rural'; place?: string; at?: [number, number]; result: string; utilities?: Record<string, number>; community?: Record<string, number>; layers?: number; error?: string };
const rows = (): Row[] => (existsSync(out) ? readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Row) : []);

if (arg === 'report') {
  const all = rows().filter((r) => r.at);
  const by = (f: (r: Row) => string) => { const m = new Map<string, Row[]>(); for (const r of all) m.set(f(r), [...(m.get(f(r)) ?? []), r]); return m; };
  const line = (rs: Row[]) => { const n = rs.length, c = rs.filter((r) => r.result === 'confirmed').length, o = rs.filter((r) => r.result === 'community only').length; return `${n} points: ${c} confirmed (${Math.round((c / n) * 100)}%), ${o} community only, ${n - c - o} none found`; };
  console.log('All:', line(all));
  for (const [k, rs] of by((r) => r.kind)) console.log(`${k}:`, line(rs));
  const kinds = new Map<string, number>();
  for (const r of all) for (const k of Object.keys(r.utilities ?? {})) kinds.set(k, (kinds.get(k) ?? 0) + 1);
  console.log('Points with each utility (confirmed):', [...kinds].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
  console.log('By state (town streets):');
  for (const [s, rs] of [...by((r) => r.state)].sort()) { const t = rs.filter((r) => r.kind === 'town'), c = t.filter((r) => r.result === 'confirmed').length; console.log(`  ${s} ${c}/${t.length} town, ${rs.filter((r) => r.kind === 'rural' && r.result === 'confirmed').length}/${rs.filter((r) => r.kind === 'rural').length} rural`); }
  process.exit(0);
}

const PER = Number(arg ?? 3);
const done = new Set(rows().map((r) => r.key));
let seed = 20261218;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };
const get = async (url: string) => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 30_000);
  try { return await (await fetch(url, { signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; utility-map-check)' } })).json() as Record<string, any>; } finally { clearTimeout(t); }
};
const TIGER = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb';
/** The nearest local road to a spot, within d degrees: a point in the middle of that road segment. */
async function roadNear(lng: number, lat: number, d: number): Promise<[number, number] | null> {
  const q = new URLSearchParams({ geometry: [lng - d, lat - d, lng + d, lat + d].join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', where: '1=1', outFields: 'OBJECTID', returnGeometry: 'true', resultRecordCount: '20', f: 'json' });
  const j = await get(`${TIGER}/Transportation/MapServer/8/query?${q}`);
  let best: [number, number] | null = null, bd = Infinity;
  for (const f of j.features ?? []) { const p = f.geometry?.paths?.[0]; if (!p?.length) continue; const m = p[Math.floor(p.length / 2)]; const dd = (m[0] - lng) ** 2 + (m[1] - lat) ** 2; if (dd < bd) { bd = dd; best = [m[1], m[0]]; } }
  return best;
}
async function placeCenter(geoid: string): Promise<[number, number] | null> {
  for (const layer of [18, 19]) {
    const j = await get(`${TIGER}/Places_CouSub_ConCity_SubMCD/MapServer/${layer}/query?${new URLSearchParams({ where: `GEOID='${geoid}'`, outFields: 'CENTLAT,CENTLON', returnGeometry: 'false', f: 'json' })}`).catch(() => null);
    const a = j?.features?.[0]?.attributes;
    if (a) return [Number(a.CENTLAT), Number(a.CENTLON)];
  }
  return null;
}
async function stateAt(lat: number, lng: number): Promise<string> {
  const j = await get(`${TIGER}/State_County/MapServer/0/query?${new URLSearchParams({ geometry: `${lng},${lat}`, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'STUSAB', returnGeometry: 'false', f: 'json' })}`).catch(() => null);
  return String(j?.features?.[0]?.attributes?.STUSAB ?? '');
}

const tileAt = (lat: number, lng: number, z: number) => { const n = 2 ** z; return { x: Math.floor(((lng + 180) / 360) * n), y: Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n) }; };
const touches = (a: number[], b: number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const metres = (a: [number, number], lat: number, lng: number) => Math.hypot((a[0] - lng) * 111_320 * Math.cos((lat * Math.PI) / 180), (a[1] - lat) * 110_540);
/** Shortest distance from the point to a record (a point, or any segment of a line). */
function distance(g: { t: string; c: unknown }, lat: number, lng: number): number {
  if (g.t === 'p') return metres(g.c as [number, number], lat, lng);
  const c = g.c as [number, number][]; let best = Infinity;
  for (let i = 1; i < c.length; i++) {
    const [ax, ay] = c[i - 1], [bx, by] = c[i], kx = 111_320 * Math.cos((lat * Math.PI) / 180), ky = 110_540;
    const px = (lng - ax) * kx, py = (lat - ay) * ky, dx = (bx - ax) * kx, dy = (by - ay) * ky, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, (px * dx + py * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(px - t * dx, py - t * dy));
  }
  return best;
}
const REGISTRY = SOURCES.flatMap((s) => s.layers.map((l) => ({ id: l.id, z: l.tileZoom, coverage: l.coverage, community: s.class === 'community' })));

async function measure(lat: number, lng: number) {
  const offered = await discoverCell(cellOf(lat, lng), null);
  const utilities: Record<string, number> = {}, community: Record<string, number> = {}, passing: Record<string, number> = {};
  const add = (bag: Record<string, number>, layer: string) => { bag[layer] = (bag[layer] ?? 0) + 1; };
  // Registry layers at their own street-level zoom; nationwide layers at zoom 16, 40 per request (as the browser).
  for (const z of [...new Set(REGISTRY.map((l) => l.z))]) {
    const { x, y } = tileAt(lat, lng, z), bb = tileBBox(z, x, y);
    const reg = REGISTRY.filter((l) => l.z === z && (!l.coverage || touches(l.coverage, bb)));
    const disc = z === 16 ? offered.filter((l) => !l.extent || touches(l.extent, bb)) : [];
    for (let i = 0; i < Math.max(1, Math.ceil(disc.length / 40)); i++) {
      const t = await tileAction({ z, x, y, layers: i === 0 ? reg.map((l) => l.id) : [], discovered: disc.slice(i * 40, i * 40 + 40) } as never, null);
      for (const [id, r] of Object.entries(t.results)) for (const rec of r.records ?? []) {
        if (distance(rec.g, lat, lng) > RADIUS) continue;
        // Same rules as every home: transmission lines and pipelines pass by, they are not the street's network.
        const kind = homeKindOf(rec.layer, rec.noun);
        if (REGISTRY.find((l) => l.id === id)?.community) add(community, kind); else add(kind === 'transmission' ? passing : utilities, kind);
      }
    }
  }
  return { utilities, community, passing, layers: offered.length };
}

// Towns: weighted by residents, so the sample looks like where people live.
const towns = new Map<string, typeof PLACES>();
for (const p of PLACES) { const s = FIPS[p[0].slice(0, 2)]; if (s && p[2] >= 500 && p[0].length === 7) towns.set(s, [...(towns.get(s) ?? []), p]); }
const jobs: { key: string; state: string; kind: 'town' | 'rural' }[] = [];
for (const s of US_STATES.filter((x) => Object.values(FIPS).includes(x.abbr))) for (let i = 0; i < PER; i++) for (const kind of ['town', 'rural'] as const) jobs.push({ key: `${s.abbr}:${kind}:${i}`, state: s.abbr, kind });

async function run(j: (typeof jobs)[number]): Promise<Row> {
  const s = US_STATES.find((x) => x.abbr === j.state)!;
  for (let attempt = 0; attempt < 6; attempt++) {
    let at: [number, number] | null = null, place: string | undefined;
    if (j.kind === 'town') {
      const list = towns.get(j.state) ?? []; const total = list.reduce((a, p) => a + p[2], 0); let pick = rnd() * total;
      const p = list.find((x) => (pick -= x[2]) < 0) ?? list[0]; if (!p) break;
      const c = await placeCenter(p[0]); if (!c) continue;
      at = await roadNear(c[1] + (rnd() - 0.5) * 0.02, c[0] + (rnd() - 0.5) * 0.02, 0.01); place = p[1];
    } else {
      const lng = s.bbox[0] + rnd() * (s.bbox[2] - s.bbox[0]), lat = s.bbox[1] + rnd() * (s.bbox[3] - s.bbox[1]);
      if ((await stateAt(lat, lng)) !== j.state) continue;
      at = await roadNear(lng, lat, 0.05);
    }
    if (!at) continue;
    const m = await measure(at[0], at[1]);
    const result = Object.keys(m.utilities).length ? 'confirmed' : Object.keys(m.community).length ? 'community only' : 'none found';
    return { ...j, place, at, result, ...m };
  }
  return { ...j, result: 'no road found' };
}

const todo = jobs.filter((j) => !done.has(j.key));
console.log(`${jobs.length} points, ${todo.length} to measure`);
let k = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (k < todo.length) {
    const j = todo[k++];
    const r = await run(j).catch((e) => ({ ...j, result: 'error', error: String(e).slice(0, 120) }) as Row);
    appendFileSync(out, `${JSON.stringify(r)}\n`);
  }
}));
console.log('done');
process.exit(0);
