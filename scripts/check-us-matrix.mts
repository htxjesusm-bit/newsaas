/**
 * Nationwide street-level matrix. In every state, DC and Puerto Rico, neighborhoods of different kinds in different
 * counties are opened the way the map opens them (find the sources, load the street-level tile, build the map's
 * features) against the real publishers, and what comes back is checked. Nothing is mocked.
 *
 *   dense    closely spaced streets, with a water network on record     structures  hydrants or valves on record, no mains
 *   town     a small place with a water network on record         none        no water record found by the inventory
 *   rural    the longest streets with any record                  blocked     a publisher did not answer the inventory
 *
 * Checks, each reported by name, never skipped silently:
 *   place     every record lies in or crosses the tile asked for (no other city's data here)
 *   ids       no record id twice                kind     every record has a known map layer
 *   source    publisher and license are named   depth3d  nothing underground is placed above ground; unknown depth says so
 *   water     what the status chip says agrees with the records in hand and the inventory
 * A publisher that does not answer makes the row "external", not "pass".
 *
 *   npx tsx scripts/check-us-matrix.mts <out.jsonl> [--seconds=55] [--parallel=16] [--again]
 * Resumable: rows already in the file are kept; --again repeats the rows that did not pass. The table prints at the end.
 */
import fs from 'node:fs';
import { areasOf, COUNTY_ROWS, type Area } from '../api/_lib/neighborhoods.js';
import { cellOf, discoverCell, type TileResult } from '../api/_lib/gisFetch.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { tileAction } from '../api/_lib/tileAction.js';
import { tileOf } from '../api/_lib/engine/homes.js';
import { areaStatus, areaStatusText } from '../src/core/gis/areaStatus';
import { geometryPoints, geometryProblem } from '../src/core/gis/geo';
import { LAYER_BY_ID } from '../src/core/gis/meta';
import { intersects, originOf, originOfDiscovered, tileBBox, toFeature, type BBox, type CatalogSource, type DiscoveredLayer } from '../src/core/gis/reference';
import { lineVertical } from '../src/core/gis/stand3d';
import type { GisFeature } from '../src/core/gis/types';

const [file] = process.argv.slice(2), opt = (k: string, d: number) => Number(process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d);
interface Row { id: string; st: string; kind: string; at: [number, number]; result: 'pass' | 'fail' | 'external'; fails: string[]; silent: string[]; n: Record<string, number>; water: string; storm: string; inv: string; ms: number }
const rows = new Map<string, Row>((fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean) : []).map((l) => JSON.parse(l) as Row).map((r) => [`${r.id}|${r.kind}`, r]));

const picks: { st: string; kind: string; a: Area }[] = [];
for (const st of new Set(COUNTY_ROWS.map((r) => r[1]))) {
  const areas = (await areasOf(st)).filter((a) => a.km > 0), used = new Set<string>();
  const take = (kind: string, ok: (a: Area) => boolean, by: (a: Area) => number) => {
    const list = areas.filter(ok).sort((x, y) => by(y) - by(x) || x.id.localeCompare(y.id));
    const a = list.find((x) => !used.has(x.id.slice(0, 5))) ?? list[0]; // another county where there is one
    if (a) { used.add(a.id.slice(0, 5)); picks.push({ st, kind, a }); }
  };
  const w = (a: Area) => a.u[0].level, any = (a: Area) => a.u.some((c) => c.lines);
  take('dense', (a) => w(a) === 'N' && a.streets >= 20, (a) => a.streets / a.km);
  take('town', (a) => w(a) === 'N' && a.km > 4, (a) => -a.streets);
  take('rural', any, (a) => a.km / Math.max(1, a.streets));
  take('structures', (a) => w(a) === 'o', (a) => a.u[0].points);
  take('none', (a) => w(a) === '-', (a) => a.streets);
  take('blocked', (a) => a.status === 'blocked', (a) => a.streets);
}

async function check({ st, kind, a }: (typeof picks)[number]): Promise<Row> {
  const t0 = Date.now(), { x, y } = tileOf(a.lat, a.lng), box = tileBBox(16, x, y) as BBox, fails: string[] = [], silent: string[] = [];
  const found = await discoverCell(cellOf(a.lat, a.lng)) as unknown as DiscoveredLayer[];
  const reg = SOURCES.flatMap((s) => s.layers.filter((l) => s.class !== 'community' && intersects(l.coverage as BBox, box)).map((l) => ({ s, l })));
  const here = found.filter((d) => !d.extent || intersects(d.extent, box)), results: Record<string, TileResult> = {};
  const boxOf = new Map<string, BBox>();
  // Each layer by the tile size the map asks it in: street tiles, and larger ones for sparse national layers.
  await Promise.all([16, ...new Set(reg.map(({ l }) => l.tileZoom).filter((z) => z !== 16))].map(async (z) => {
    const t = tileOf(a.lat, a.lng, z), ids = reg.filter(({ l }) => l.tileZoom === z).map(({ l }) => l.id), disc = z === 16 ? here : [];
    for (let i = 0; i < Math.max(ids.length, disc.length); i += 40) { const r = (await tileAction({ z, x: t.x, y: t.y, layers: ids.slice(i, i + 40), discovered: disc.slice(i, i + 40) }, null)).results; for (const id of Object.keys(r)) boxOf.set(id, tileBBox(z, t.x, t.y) as BBox); Object.assign(results, r); }
  }));
  const origin = new Map([...reg.map(({ s, l }) => [l.id, originOf(s as unknown as CatalogSource, l.id)] as const), ...here.map((d) => [d.id, originOfDiscovered(d)] as const)]);
  const line = new Map([...reg.map(({ l }) => [l.id, { layer: l.layer as string, title: l.title, line: l.geometry !== 'point' }] as const), ...here.map((d) => [d.id, { layer: d.layer as string, title: d.title, line: d.geometry === 'line' }] as const)]);
  const fs: GisFeature[] = [], n: Record<string, number> = {}, ids = new Set<string>(), bad: Record<string, number> = {}, flag = (k: string) => { bad[k] = (bad[k] ?? 0) + 1; };
  for (const [id, t] of Object.entries(results)) {
    const own = boxOf.get(id)!, pad = 0.0005 + (own[2] - own[0]) * 0.02; // some servers include what lies just outside the box
    if (t.error) silent.push(`${line.get(id)?.title ?? id}: ${t.error}`.slice(0, 140));
    for (const r of t.records) {
      const f = toFeature(r as never, origin.get(id)!, t.fetchedAt), pts = geometryPoints(f.geometry);
      if (ids.has(f.id)) flag('ids'); ids.add(f.id);
      if (!LAYER_BY_ID[f.layer]) flag('kind');
      if (!f.reference?.provider || !f.reference.license) flag('source');
      const ys = pts.map((p) => p[0]), xs = pts.map((p) => p[1]);
      if (geometryProblem(f.geometry) || Math.min(...ys) > own[3] + pad || Math.max(...ys) < own[1] - pad || Math.min(...xs) > own[2] + pad || Math.max(...xs) < own[0] - pad) flag('place');
      n[f.layer] = (n[f.layer] ?? 0) + 1; fs.push(f);
    }
  }
  const points = fs.filter((f) => f.geometry.kind === 'point');
  for (const f of fs.filter((q) => q.geometry.kind === 'line').slice(0, 400)) {
    const v = lineVertical(f, points); if (!v) continue;
    if (['water', 'sewer', 'storm', 'gas'].includes(f.layer) && v.basis !== 'overhead' && v.basis !== 'surface' && v.basis !== 'unplaced' && typeof v.coverM === 'number' && v.coverM < -0.01) flag('depth3d');
    if (!v.note) flag('depth3d');
  }
  const s = areaStatus(fs, box, [{ name: 'X' }], false, [...line].map(([id, l]) => ({ ...l, state: results[id]?.error ? 'error' : 'ok' }))), text = areaStatusText(s);
  const mains = fs.filter((f) => f.layer === 'water' && f.geometry.kind === 'line' && !/service|lateral|supply|aqueduct|reclaimed|non-potable|raw|transmission|range/i.test(`${f.reference?.noun} ${f.name}`) && geometryPoints(f.geometry).some((p) => p[0] > box[1] && p[0] < box[3] && p[1] > box[0] && p[1] < box[2])).length;
  if ((s.water.mains > 0) !== (s.water.state === 'mapped') || (s.water.state !== 'mapped' && mains > 0) || /not published|unknown/i.test(text.water + text.storm)) flag('water');
  // The inventory has a main along 80% of these streets: the middle of the neighborhood must not come back without one.
  if (a.u[0].level === 'N' && a.u[0].share >= 95 && !mains && !silent.length) flag('water');
  for (const [k, c] of Object.entries(bad)) fails.push(`${k} ${c}`);
  return { id: a.id, st, kind, at: [a.lat, a.lng], result: fails.length ? 'fail' : silent.length ? 'external' : 'pass', fails, silent, n, water: text.water, storm: text.storm, inv: a.u.map((c) => c.level).join(''), ms: Date.now() - t0 };
}

const again = process.argv.includes('--again');
const todo = picks.filter((p) => { const r = rows.get(`${p.a.id}|${p.kind}`); return !r || (again && r.result !== 'pass'); });
// States take turns, so an interrupted run has looked everywhere rather than at the first states only.
todo.sort((p, q) => picks.filter((o) => o.st === p.st).indexOf(p) - picks.filter((o) => o.st === q.st).indexOf(q));
const end = Date.now() + opt('seconds', 55) * 1000; let i = 0;
await Promise.all(Array.from({ length: opt('parallel', 16) }, async () => {
  while (i < todo.length && Date.now() < end) {
    const p = todo[i++];
    const r = await check(p).catch((e): Row => ({ id: p.a.id, st: p.st, kind: p.kind, at: [p.a.lat, p.a.lng], result: 'fail', fails: [`error ${(e as Error).message}`], silent: [], n: {}, water: '', storm: '', inv: '', ms: 0 }));
    rows.set(`${r.id}|${r.kind}`, r); fs.appendFileSync(file, `${JSON.stringify(r)}\n`);
  }
}));
const now = picks.map((p) => rows.get(`${p.a.id}|${p.kind}`)), done = now.filter((r): r is Row => !!r), of = (k: string) => done.filter((r) => r.result === k);
console.log(`${done.length} of ${picks.length} places looked at in ${new Set(done.map((r) => r.st)).size} states and territories, ${new Set(done.map((r) => r.id.slice(0, 5))).size} counties: ${of('pass').length} pass, ${of('fail').length} fail, ${of('external').length} with a publisher that did not answer; ${done.reduce((s, r) => s + Object.values(r.n).reduce((x, y) => x + y, 0), 0).toLocaleString()} records`);
const ms = done.map((r) => r.ms).sort((x, y) => x - y); console.log(`time per place: median ${ms[ms.length >> 1]} ms, 95% within ${ms[Math.floor(ms.length * 0.95)]} ms`);
const quiet = new Map<string, number>(); for (const r of done) for (const s of r.silent) quiet.set(s, (quiet.get(s) ?? 0) + 1);
for (const [s, n] of [...quiet].sort((p, q) => q[1] - p[1]).slice(0, 12)) console.log('SILENT', n, s);
for (const r of of('fail')) console.log('FAIL', r.st, r.kind, r.id, r.at.join(','), r.fails.join('; '), '|', r.water, '|', r.silent.length, 'silent');
process.exit(0);
