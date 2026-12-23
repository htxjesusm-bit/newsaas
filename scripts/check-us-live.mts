/**
 * Live check in every state: for a large, a middle-sized and a small city with records, runs the map's own steps
 * (find the layers for the area, load one map tile from each publisher) and checks what comes back. Nothing is mocked.
 *   npx tsx scripts/check-us-live.mts <coverage work folder> <out.json>
 */
import fs from 'node:fs';
import { discoverCell, cellOf, type TileResult } from '../api/_lib/gisFetch.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { tileAction } from '../api/_lib/tileAction.js';
import { PLACES } from '../api/_lib/usCoverage.data.js';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { isSocrata } from '../api/_lib/socrata.js';

const [dir, outFile] = process.argv.slice(2);
type Ring = [number, number][];
const shape = new Map((JSON.parse(fs.readFileSync(`${dir}/places.json`, 'utf8')) as { id: string; rings: Ring[] }[]).map((p) => [p.id, p.rings]));
const url = new Map(US_ROWS.filter((r) => r[7] === 'l' && !isSocrata(r[1])).map((r) => [r[0], r[1]]));
const best = new Map<string, [string, number]>();
for (const l of fs.readFileSync(`${dir}/places.jsonl`, 'utf8').split('\n').filter(Boolean)) { const { k, n } = JSON.parse(l) as { k: string; n: number }; const [id, a] = k.split('|'); if (n > 20 && url.has(id) && n > (best.get(a)?.[1] ?? 0)) best.set(a, [id, n]); }
const picks: typeof PLACES = [];
for (const f of new Set(PLACES.map((p) => p[0].slice(0, 2)))) { const has = PLACES.filter((p) => p[0].startsWith(f) && best.has(p[0])).sort((a, b) => b[2] - a[2]); for (const i of new Set([0, Math.floor(has.length / 4), Math.floor(has.length * 0.75)])) if (has[i]) picks.push(has[i]); }
const rows: Record<string, unknown>[] = []; let i = 0;
async function one(p: (typeof PLACES)[number]) {
  const [id] = best.get(p[0])!;
  const q = await (await fetch(`${url.get(id)}/query`, { method: 'POST', body: new URLSearchParams({ where: '1=1', geometry: JSON.stringify({ rings: shape.get(p[0]), spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryPolygon', inSR: '4326', outSR: '4326', returnGeometry: 'true', outFields: '*', f: 'json' }), signal: AbortSignal.timeout(40_000) })).json() as { features?: { geometry?: { paths?: number[][][] } }[] };
  const pts = (q.features ?? []).flatMap((f) => f.geometry?.paths?.[0]?.slice(0, 1) ?? []); const at = pts[Math.floor(pts.length / 2)];
  if (!at) return { place: p[1], fips: p[0], pop: p[2], ok: false, why: 'no record returned' };
  const z = 16, k = 2 ** z, x = Math.floor(((at[0] + 180) / 360) * k), r = (at[1] * Math.PI) / 180, y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * k);
  const t0 = Date.now(); const layers = await discoverCell(cellOf(at[1], at[0])); const find = Date.now() - t0; let first = 0;
  const reg = SOURCES.filter((s) => s.class === 'official_record').flatMap((s) => s.layers.filter((l) => at[0] >= l.coverage[0] && at[0] <= l.coverage[2] && at[1] >= l.coverage[1] && at[1] <= l.coverage[3]).map((l) => l.id)).slice(0, 20);
  const res = await tileAction({ z, x, y, layers: reg, discovered: layers }, null, (_id, t: TileResult) => { if (!first && t.records.length) first = Date.now() - t0 - find; });
  const n: Record<string, number> = {}; let badGeom = 0, err = 0, noAgency = 0; const ids = new Set<string>(); let dup = 0;
  for (const [lid, t] of Object.entries(res.results)) { if (t.error) err++; for (const rec of t.records) {
    n[rec.layer] = (n[rec.layer] ?? 0) + 1; if (ids.has(rec.id)) dup++; ids.add(rec.id);
    const c = (rec.g.t === 'p' ? [rec.g.c] : rec.g.t === 'l' ? rec.g.c : []) as number[][]; if (!c.length || !c.every((v) => Math.abs(v[0] - at[0]) < 1.5 && Math.abs(v[1] - at[1]) < 1.5)) badGeom++; }
    if (layers.find((l) => l.id === lid && !l.owner && !l.url)) noAgency++; }
  const total = ids.size;
  return { place: p[1], fips: p[0], pop: p[2], at: [at[1], at[0]].map((v) => Math.round(v * 1e5) / 1e5), ok: total > 0 && !badGeom && !dup, layers: layers.length, records: total, n, badGeom, dup, failedLayers: err, noAgency, findMs: find, firstMs: first, allMs: Date.now() - t0 };
}
await Promise.all(Array.from({ length: 6 }, async () => { while (i < picks.length) { const p = picks[i++]; rows.push(await one(p).catch((e) => ({ place: p[1], fips: p[0], pop: p[2], ok: false, why: (e as Error).message }))); } }));
fs.writeFileSync(outFile, JSON.stringify(rows, null, 1));
const good = rows.filter((r) => r.ok), med = (k: string) => good.map((r) => r[k] as number).sort((a, b) => a - b)[Math.floor(good.length / 2)];
console.log(`${good.length} of ${rows.length} places ok, in ${new Set(good.map((r) => String(r.fips).slice(0, 2))).size} states/territories; first records after ${med('firstMs')} ms, all after ${med('allMs')} ms (median)`);
for (const r of rows.filter((x) => !x.ok)) console.log('NOT OK', JSON.stringify(r));
for (const l of ['water', 'sewer', 'storm']) console.log(l, good.filter((r) => ((r.n as Record<string, number>)[l] ?? 0) > 0).length);
process.exit(0);
