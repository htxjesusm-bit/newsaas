/**
 * Are published records actually shown? For sample layers in every state, one real record is taken from the publisher,
 * then Ractify's own map pipeline is asked for that spot exactly as the browser asks (discoverCell for the area, then
 * tileAction for the street-level tile) and the result is classified:
 *   shown            the layer is offered for the area and the tile returns its records
 *   not offered      discoverCell left the layer out (with the reason: not asked, counted 0, a city's own source, the cap)
 *   past tile cap    offered, but past the layers one tile request reads (MAX_DISCOVERED)
 *   tile empty       offered and asked, but the tile came back without records (error text kept)
 *   no sample        the publisher returned no record to test with (not counted against Ractify)
 *
 *   npx tsx scripts/audit-us-visible.mts <work dir> [per state]     resumable: <work dir>/visible.jsonl
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { discoverCell, cellOf, MAX_DISCOVERED, tileBBox } from '../api/_lib/gisFetch.js';
import { tileAction } from '../api/_lib/tileAction.js';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';
import { US_STATES } from '../api/_lib/engine/states.js';

const [dir, perArg] = process.argv.slice(2);
if (!dir) throw new Error('usage: audit-us-visible.mts <work dir> [per state]');
const PER = Number(perArg ?? 4);
const out = `${dir}/visible.jsonl`;
const done = new Set(existsSync(out) ? readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).id as string) : []);

// A fixed pseudo-random order, so a rerun samples the same layers.
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const center = (e: number[]) => [(e[0] + e[2]) / 2, (e[1] + e[3]) / 2];
const inState = (s: (typeof US_STATES)[number], lng: number, lat: number) => lng >= s.bbox[0] && lng <= s.bbox[2] && lat >= s.bbox[1] && lat <= s.bbox[3];
// Local street networks: a layer covering at most about a county, with real records, not hosted on a test server.
const local = US_ROWS.filter((r) => r[1].startsWith('https://') && /(Feature|Map)Server\/\d+$/.test(r[1]) && r[9] >= 50 && (r[8][2] - r[8][0]) < 1.2 && (r[8][3] - r[8][1]) < 1.2 && ['water', 'sewer', 'storm', 'electric', 'gas', 'telecom'].includes(r[5]));
const picks: typeof local = [];
for (const s of US_STATES.filter((x) => x.abbr.length === 2 && !['PR', 'GU', 'VI', 'AS', 'MP'].includes(x.abbr))) {
  // Smallest state box first claims a layer, so a layer near a border counts for the state it is in.
  const mine = local.filter((r) => { const [x, y] = center(r[8]); return inState(s, x, y); }).sort((a, b) => hash(a[0]) - hash(b[0]));
  // One layer of each utility first, then the rest in the fixed order, up to PER per state.
  const chosen: typeof local = [];
  for (const r of mine) if (chosen.length < PER && !chosen.some((c) => c[5] === r[5])) chosen.push(r);
  for (const r of mine) if (chosen.length < PER && !chosen.includes(r)) chosen.push(r);
  for (const r of chosen) if (!picks.includes(r)) picks.push(r);
}
const stateOf = (lng: number, lat: number) => US_STATES.filter((s) => inState(s, lng, lat)).sort((a, b) => (a.bbox[2] - a.bbox[0]) * (a.bbox[3] - a.bbox[1]) - (b.bbox[2] - b.bbox[0]) * (b.bbox[3] - b.bbox[1]))[0]?.abbr ?? '?';

const get = async (url: string) => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 25_000);
  try { return await (await fetch(url, { signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; utility-map-check)' } })).json() as Record<string, any>; } finally { clearTimeout(t); }
};
/** One real record's position, from the middle of the layer's area outward. */
async function sample(url: string, ext: number[]): Promise<[number, number] | null> {
  const [cx, cy] = center(ext);
  for (const d of [0.01, 0.05, 0.25, 2]) {
    const q = new URLSearchParams({ where: '1=1', geometry: [cx - d, cy - d, cx + d, cy + d].join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outSR: '4326', returnGeometry: 'true', outFields: '*', resultRecordCount: '1', f: 'json' });
    const j = await get(`${url}/query?${q}`).catch(() => null);
    const g = j?.features?.[0]?.geometry;
    if (!g) continue;
    if (typeof g.x === 'number') return [g.y, g.x];
    const p = g.paths?.[0]; if (p?.length) { const m = p[Math.floor(p.length / 2)]; return [m[1], m[0]]; }
  }
  return null;
}
const tileAt = (lat: number, lng: number, z: number) => { const n = 2 ** z; return { x: Math.floor((lng + 180) / 360 * n), y: Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n) }; };
const near = (a: number[], b: number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

async function check(r: (typeof local)[number]) {
  const base = { id: r[0], title: r[2], owner: US_TEXT[r[4]], layer: r[5] };
  const at = await sample(r[1], r[8]).catch(() => null);
  if (!at) return { ...base, result: 'no sample' };
  const [lat, lng] = at, state = stateOf(lng, lat);
  const offered = await discoverCell(cellOf(lat, lng), null);
  const i = offered.findIndex((l) => l.id === r[0]);
  if (i < 0) return { ...base, state, at, result: 'not offered', offered: offered.length };
  const z = 16, { x, y } = tileAt(lat, lng, z), bb = tileBBox(z, x, y);
  // As the browser does: every offered layer whose area touches this tile, in one request.
  const inTile = offered.filter((l) => !l.extent || near(l.extent, bb));
  const pos = inTile.findIndex((l) => l.id === r[0]);
  if (pos >= MAX_DISCOVERED) return { ...base, state, at, result: 'past tile cap', inTile: inTile.length, pos };
  const t = await tileAction({ z, x, y, layers: [], discovered: inTile } as never, null);
  const res = t.results[r[0]];
  return { ...base, state, at, inTile: inTile.length, result: res?.records?.length ? 'shown' : 'tile empty', records: res?.records?.length ?? 0, error: res?.error };
}

const todo = picks.filter((r) => !done.has(r[0]));
console.log(`${picks.length} sample layers, ${todo.length} to check`);
let k = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (k < todo.length) {
    const r = todo[k++];
    const v = await check(r).catch((e) => ({ id: r[0], title: r[2], result: 'error', error: String(e).slice(0, 120) }));
    appendFileSync(out, `${JSON.stringify(v)}\n`);
  }
}));
const all = readFileSync(out, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { result: string });
const by: Record<string, number> = {};
for (const v of all) by[v.result] = (by[v.result] ?? 0) + 1;
console.log(by);
process.exit(0);
