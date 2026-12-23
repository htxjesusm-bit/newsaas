/**
 * Does every utility layer the neighborhood inventory counts really draw, flat and in 3D? For each layer: the tile around
 * one of its own records is fetched by the map's tile code, and every record in it goes through the map's own drawing
 * rules. A record that cannot become a drawn feature fails 2D; a line the 3D view leaves out, or puts above ground
 * without its record saying so, fails 3D. Inventory areas only count layers, so this covers each area's layers; the
 * real browser is tested in e2e/neighborhoods.spec.ts.
 *
 *   npx tsx scripts/check-us-layer-drawing.mts <work dir> [seconds]   continues where it stopped (<work dir>/drawing.jsonl)
 *   npx tsx scripts/check-us-layer-drawing.mts <work dir> report
 */
import fs from 'node:fs';
import { hoodKindOf } from '../api/_lib/engine/neighborhoods.js';
import { tileOf } from '../api/_lib/engine/homes.js';
import { isSocrata, querySocrata } from '../api/_lib/socrata.js';
import { tileAction } from '../api/_lib/tileAction.js';
import { whereOf } from '../api/_lib/layerFilter.js';
import type { RefRecord } from '../api/_lib/gisFetch.js';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';
import { toFeature, type RefOrigin } from '../src/core/gis/reference.js';
import { drawsIn3d, lineVertical, structure3d } from '../src/core/gis/stand3d.js';

const [dir, arg] = process.argv.slice(2), out = `${dir}/drawing.jsonl`;
interface Row { id: string; kind: string; title: string; n: number; flat: number; solid: number; error?: string }
const rows = new Map<string, Row>(); if (fs.existsSync(out)) for (const l of fs.readFileSync(out, 'utf8').split('\n')) if (l) { const r = JSON.parse(l) as Row; rows.set(r.id, r); }
const layers = US_ROWS.flatMap((r) => { const k = hoodKindOf(r[5], US_TEXT[r[6]]); return k ? [{ r, k }] : []; });
if (arg === 'report') {
  const all = [...rows.values()], ok = all.filter((r) => !r.error), n = (f: (r: Row) => boolean) => ok.filter(f).length;
  console.log(`${rows.size} of ${layers.length} layers checked; ${all.length - ok.length} did not answer; ${ok.reduce((s, r) => s + r.n, 0).toLocaleString()} records fetched`);
  for (const k of new Set(all.map((r) => r.kind))) { const m = ok.filter((r) => r.kind === k); console.log(k, m.length, 'layers; every record drawn in 2D:', m.filter((r) => r.n && r.flat === r.n).length, '; in 3D:', m.filter((r) => r.n && r.solid === r.n).length, '; empty tile:', m.filter((r) => !r.n).length); }
  console.log('not all drawn in 2D:', n((r) => r.flat < r.n), ' not all in 3D:', n((r) => r.solid < r.n));
  for (const r of ok.filter((x) => x.solid < x.n || !x.n).slice(0, 40)) console.log(' ', r.id, r.kind, r.title, `${r.n} records, ${r.flat} flat, ${r.solid} in 3D`);
  const why = new Map<string, number>(); for (const r of all) if (r.error) why.set(r.error.slice(0, 70), (why.get(r.error.slice(0, 70)) ?? 0) + 1); console.log([...why].sort((a, b) => b[1] - a[1]).slice(0, 8));
  process.exit(0);
}
const origin = { sourceId: 's', layerId: 'l', sourceName: 's', provider: 'p', class: 'official_record', confidence: 'recorded', license: '', accuracy: '', limitations: '' } as unknown as RefOrigin;
function draws(r: RefRecord): [flat: boolean, solid: boolean] {
  const f = toFeature(r as never, origin, '2026-01-01T00:00:00Z'), g = f.geometry, pts = g.kind === 'point' ? [g.at] : g.kind === 'line' ? g.path : [];
  if (!pts.length || (g.kind === 'line' && pts.length < 2) || pts.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[0]) > 85 || Math.abs(p[1]) > 180)) return [false, false];
  if (g.kind === 'point') {
    const body = structure3d(f);
    return [true, !!body && Number.isFinite(body.m) && (body.m > 0 || body.basis === 'marker')];
  }
  if (!drawsIn3d(f)) return [true, false];
  const v = lineVertical(f, []); if (!v) return [true, false];
  // The ground is level here, so elevations a record states (inverts, rims) cannot be compared with it: those lines are
  // drawn at their stated height, and utilities-3d.spec.ts checks them against the real terrain.
  return [true, !v.centerZ(pts.map(() => 100)).some((z) => z > 100) || ['overhead', 'surface', 'navd88', 'rim_invert'].includes(v.basis)];
}
const grid = new Map<string, string>(); for (const l of fs.readFileSync(`${dir}/grid.jsonl`, 'utf8').split('\n')) if (l) { const d = JSON.parse(l) as { id: string; c: string[] }; if (d.c.length) grid.set(d.id, d.c[d.c.length >> 1]); }
type G = { x?: number; y?: number; points?: number[][]; paths?: number[][][] };
async function spot(url: string, sq: string, id: string): Promise<number[]> {
  const [x, y] = sq.split(',').map(Number), box = [x / 10, y / 10, (x + 1) / 10, (y + 1) / 10]; let gs: G[];
  if (isSocrata(url)) gs = (await querySocrata(url, box as never, 5)).features.map((f) => f.geometry as G);
  else {
    const ask = (few: Record<string, string>) => fetch(`${url}/query`, { method: 'POST', signal: AbortSignal.timeout(40_000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; utility-map-check)' }, body: new URLSearchParams({ where: whereOf(url, id), geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', returnGeometry: 'true', ...few, f: 'json' }) });
    let r = await ask({ resultRecordCount: '5' }), d = await r.json() as { features?: { geometry?: G }[]; error?: { message?: string } };
    if (d.error && /pagination/i.test(d.error.message ?? '')) { r = await ask({}); d = await r.json() as typeof d; } // an older server cannot page
    if (!d.features) throw new Error(d.error?.message ?? `HTTP ${r.status}`); gs = d.features.map((f) => f.geometry ?? {});
  }
  const p = gs.map((g) => g.paths?.[0]?.[g.paths[0].length >> 1] ?? g.points?.[0] ?? (g.x === undefined ? undefined : [g.x, g.y!])).find((q) => q && Number.isFinite(q[0]) && Number.isFinite(q[1]));
  if (!p) throw new Error('no usable record in its square'); return p;
}
const end = Date.now() + Number(arg ?? 55) * 1000, todo = layers.filter(({ r }) => !rows.has(r[0])), host = new Map<string, number>(), hostOf = (u: string) => { const x = new URL(u); return /^services[\w-]*\.arcgis/i.test(x.hostname) ? x.pathname.split('/')[1] : x.hostname; };
let done = 0; console.log(todo.length, 'layers to check');
await Promise.all(Array.from({ length: 14 }, async () => {
  while (todo.length && Date.now() < end) {
    const i = todo.findIndex(({ r }) => (host.get(hostOf(r[1])) ?? 0) < 3); if (i < 0) { await new Promise((r) => setTimeout(r, 100)); continue; }
    const { r, k } = todo.splice(i, 1)[0], h = hostOf(r[1]); host.set(h, (host.get(h) ?? 0) + 1);
    const row: Row = { id: r[0], kind: k, title: String(r[2]), n: 0, flat: 0, solid: 0 };
    try {
      const sq = grid.get(r[0]); if (!sq) throw new Error('not in the land count');
      const [lng, lat] = await spot(r[1], sq, r[0]), t = tileOf(lat, lng);
      const d = await tileAction({ z: 16, x: t.x, y: t.y, discovered: [{ id: r[0], url: r[1], title: r[2], service: US_TEXT[r[3]], owner: US_TEXT[r[4]], layer: r[5], noun: US_TEXT[r[6]], geometry: r[7] === 'l' ? 'line' : 'point', extent: r[8], countInCell: 1 }] }, null);
      const a = Object.values(d.results)[0]; if (!a || a.error) throw new Error(a?.error ?? 'no answer');
      for (const x of a.records) { const [f, s] = draws(x); row.n++; if (f) row.flat++; if (s) row.solid++; }
    } catch (e) { row.error = (e as Error).message || 'failed'; }
    fs.appendFileSync(out, JSON.stringify(row) + '\n'); done++; host.set(h, host.get(h)! - 1);
  }
}));
console.log(done, 'checked;', todo.length, 'left'); process.exit(0);
