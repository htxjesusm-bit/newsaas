/**
 * Geographic audit: every 0.1 degree square of land in the 50 states, DC and Puerto Rico (about 6 by 7 miles), whether
 * anyone lives there or not, and which kinds of utility record publishers have inside it.
 *   npx tsx scripts/audit-us-grid.mts <work folder> count      asks every listed layer; resumes from grid.jsonl
 *   npx tsx scripts/audit-us-grid.mts <work folder> build      writes api/_lib/usGrid.data.ts
 * The work folder needs counties.json (audit-us-coverage.mts <folder> bounds). A layer is asked about its whole area
 * first and then only about the quarters that hold records, so empty land costs few questions. A square without a
 * record means none was found, never that nothing is there.
 */
import fs from 'node:fs';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { whereOf } from '../api/_lib/layerFilter.js';
import { isSocrata } from '../api/_lib/socrata.js';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';
import { FIPS } from '../api/_lib/usCoverage.js';
import { GRID_KINDS, gridKindOf } from '../api/_lib/usGrid.js';
import { snapshotCounts } from './snapshotCounts.mjs';
import { localLine, snapshotLines } from './snapshotLines.mjs';
import { asText } from './dataFile.mjs';

const [dir, what] = process.argv.slice(2);
type Ring = [number, number][];
interface County { id: string; st: string; b: number[]; rings: Ring[] }
const key = (x: number, y: number) => `${x},${y}`; // lower left corner in tenths of a degree

/** Every square whose center, or failing that any county vertex, is on US land, with the county it belongs to. */
function land(): Map<string, string> {
  const out = new Map<string, string>(), edge = new Map<string, string>();
  for (const c of JSON.parse(fs.readFileSync(`${dir}/counties.json`, 'utf8')) as County[]) {
    if (!FIPS[c.st]) continue;
    for (const r of c.rings) for (const [x, y] of r) edge.set(key(Math.floor(x * 10), Math.floor(y * 10)), c.id);
    for (let y = Math.floor(c.b[1] * 10); y <= Math.floor(c.b[3] * 10); y++) {
      const cy = y / 10 + 0.05, xs: number[] = [];
      for (const r of c.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [ax, ay] = r[i], [bx, by] = r[j]; if ((ay > cy) !== (by > cy)) xs.push(ax + ((cy - ay) * (bx - ax)) / (by - ay)); }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.ceil(xs[i] * 10 - 0.5); x + 0.5 <= xs[i + 1] * 10; x++) out.set(key(x, y), c.id);
    }
  }
  for (const [k, id] of edge) if (!out.has(k)) out.set(k, id);
  return out;
}
const cells = land();
const log = `${dir}/grid.jsonl`;

if (what === 'count') {
  const seen = new Set(fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { id: string; f?: number }).filter((d) => !d.f).map((d) => d.id) : []); // layers that failed are asked again
  const layers = [
    ...US_ROWS.map((r) => ({ id: r[0] as string, url: r[1] as string, where: whereOf(r[1], r[0]) as string | undefined, kind: gridKindOf(r[5] as string, US_TEXT[r[6]]), b: r[8] as number[], big: (r[9] as number) > 100_000 })),
    ...SOURCES.flatMap((s) => s.layers.filter((l) => l.url && /(Feature|Map)Server\/\d+$/i.test(l.url)).map((l) => ({ id: l.id, url: l.url!, where: l.where, kind: gridKindOf(l.layer, l.noun), b: l.coverage as number[], big: true }))),
  ].filter((l) => l.kind >= 0 && !localLine(l.id) && !seen.has(l.id));
  const out = fs.createWriteStream(log, { flags: 'a' });
  const post = async (url: string, b: number[], where = whereOf(url)) => {
    if (isSocrata(url)) {
      const u = new URL(url), g = u.searchParams.get('geom')!;
      const d = await (await fetch(`${u.origin}${u.pathname}.json?${new URLSearchParams({ $select: 'count(*) as n', $where: `within_box(${g},${b[3]},${b[0]},${b[1]},${b[2]})` })}`, { signal: AbortSignal.timeout(40_000) })).json() as { n: string }[];
      return Number(d[0].n);
    }
    const r = await fetch(`${url}/query`, { method: 'POST', signal: AbortSignal.timeout(40_000), body: new URLSearchParams({ where, geometry: b.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true', f: 'json' }) });
    const d = await r.json() as { count?: number; error?: unknown };
    if (typeof d.count !== 'number') throw new Error(JSON.stringify(d).slice(0, 100));
    return d.count;
  };
  const onLand = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (cells.has(key(x, y))) return true; return false; };
  let asked = 0, bad = 0, n = 0; const t0 = Date.now();
  /** A nationwide layer: its records are read once, coarsely, and traced through the squares they cross. */
  async function trace(l: (typeof layers)[number]) {
    const hit = new Set<string>(); let failed = 0, own = '*'; const ids: number[] = []; // an empty column list is an error on many servers
    const ask = async (p: Record<string, string>) => { for (let i = 0; ; i++) try { asked++; const d = await (await fetch(`${l.url}/query`, { method: 'POST', signal: AbortSignal.timeout(90_000), body: new URLSearchParams({ where: l.where ?? whereOf(l.url), f: 'json', ...p }) })).json() as Record<string, any>; if (d.error) throw new Error(JSON.stringify(d.error)); return d; } catch (e) { if (i > 2) throw e; } };
    try { const d = await ask({ returnIdsOnly: 'true' }); own = d!.objectIdFieldName ?? own; for (const id of d!.objectIds as number[]) ids.push(id); } catch { failed++; }
    for (let i = 0; i < ids.length; i += 500) try { // one page at a time: a nationwide layer is not worth a burst
      const d = await ask({ objectIds: ids.slice(i, i + 500).join(','), outFields: own, returnGeometry: 'true', outSR: '4326', maxAllowableOffset: '0.005', geometryPrecision: '4' });
      for (const f of d.features ?? []) if (typeof f.geometry?.x === 'number') { const c = key(Math.floor(f.geometry.x * 10), Math.floor(f.geometry.y * 10)); if (cells.has(c)) hit.add(c); }
      for (const f of d.features ?? []) for (const path of f.geometry?.paths ?? []) for (let j = 1; j < path.length; j++) {
        const [ax, ay] = path[j - 1], [bx, by] = path[j], n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / 0.01));
        for (let k = 0; k <= n; k++) { const c = key(Math.floor((ax + ((bx - ax) * k) / n) * 10), Math.floor((ay + ((by - ay) * k) / n) * 10)); if (cells.has(c)) hit.add(c); }
      }
    } catch { failed++; }
    if (failed) bad++;
    console.log('traced', l.id, ids.length, 'lines,', hit.size, 'squares,', failed, 'failed');
    out.write(`${JSON.stringify({ id: l.id, k: l.kind, c: [...hit], f: failed || undefined })}\n`); n++;
  }
  async function layer(l: (typeof layers)[number]) {
    if (l.b[2] - l.b[0] > 15 && SOURCES.some((s) => s.layers.some((x) => x.id === l.id))) return trace(l);
    let busy = 0; const wait: (() => void)[] = []; // at most 6 questions at a time for one layer
    const hit: string[] = []; let failed = 0, split = 0;
    const walk = async (x0: number, y0: number, x1: number, y1: number): Promise<void> => {
      if (!onLand(x0, y0, x1, y1) || failed > 6) return;
      let c: number;
      if (busy >= 6) await new Promise<void>((ok) => wait.push(ok)); busy++;
      asked++;
      try { c = await post(l.url, [x0 / 10, y0 / 10, x1 / 10, y1 / 10], l.where); } catch { try { c = await post(l.url, [x0 / 10, y0 / 10, x1 / 10, y1 / 10], l.where); } catch { c = -1; } } finally { busy--; wait.shift()?.(); }
      // A slow publisher connected by hand, or a table of a whole state, may refuse the whole area and still answer for a piece of it.
      if (c < 0 && !(l.big && x1 - x0 > 2 && ++split <= 60)) { failed++; return; }
      if (!c) return;
      if (x1 - x0 === 1 && y1 - y0 === 1) { hit.push(key(x0, y0)); return; }
      const mx = x1 - x0 > 1 ? Math.floor((x0 + x1) / 2) : x1, my = y1 - y0 > 1 ? Math.floor((y0 + y1) / 2) : y1;
      const parts = [[x0, y0, mx, my], [mx, y0, x1, my], [x0, my, mx, y1], [mx, my, x1, y1]].filter(([a, b, c2, d]) => c2 > a && d > b) as [number, number, number, number][];
      await Promise.all(parts.map((p) => walk(...p)));
    };
    await walk(Math.floor(l.b[0] * 10), Math.floor(l.b[1] * 10), Math.floor(l.b[2] * 10) + 1, Math.floor(l.b[3] * 10) + 1);
    if (failed) bad++;
    out.write(`${JSON.stringify({ id: l.id, k: l.kind, c: hit, f: failed || undefined })}\n`);
    if (++n % 500 === 0) console.log(`${n}/${layers.length} layers, ${asked} questions, ${bad} partly unanswered, ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  // Two layers at a time per publisher, 48 in all.
  const byHost = new Map<string, typeof layers>();
  for (const l of layers) { const u = new URL(l.url), h = /^services[\w-]*\.arcgis\.com$/i.test(u.hostname) ? u.pathname.split('/')[1] : u.hostname; (byHost.get(h) ?? byHost.set(h, []).get(h)!).push(l); }
  const queues = [...byHost.values()].flatMap((q) => [q, q]); let qi = 0;
  console.log(cells.size, 'squares of land,', layers.length, 'layers');
  await Promise.all(Array.from({ length: 48 }, async () => { while (qi < queues.length) { const q = queues[qi++]; for (let l = q.shift(); l; l = q.shift()) await layer(l); } }));
  out.end(() => { console.log(`done: ${asked} questions, ${bad} partly unanswered, ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(0); });
} else {
  // The kind comes from the catalog as it is now, so reclassified layers need no new questions.
  const mask = new Map<string, number>(), live = new Map<string, number>([...US_ROWS.map((r) => [r[0] as string, gridKindOf(r[5] as string, US_TEXT[r[6]])] as const), ...SOURCES.flatMap((s) => s.layers.map((l) => [l.id, gridKindOf(l.layer, l.noun)] as const))]); const state = new Map<string, 'ok' | 'partly' | 'silent'>(); // the last answer stands
  const latest = new Map<string, { id: string; c: string[]; f?: number }>();
  for (const l of fs.readFileSync(log, 'utf8').split('\n').filter(Boolean)) {
    const d = JSON.parse(l);
    latest.set(d.id, d);
  }
  for (const [id, kind] of live) {
    if (kind < 0) continue;
    const d = localLine(id) ? { c: [...(await snapshotLines(id)).keys()], f: 0 } : latest.get(id);
    if (!d) continue;
    state.set(id, !d.f ? 'ok' : d.c.length ? 'partly' : 'silent');
    for (const c of d.c) if (cells.has(c)) mask.set(c, (mask.get(c) ?? 0) | (1 << kind));
  }
  for (const { id, grid, k } of snapshotCounts(dir)) {
    if (k < 0) continue;
    state.set(id, 'ok');
    for (const c of grid) if (cells.has(c)) mask.set(c, (mask.get(c) ?? 0) | (1 << k));
  }
  const silent = [...state].filter(([, s]) => s === 'silent').map(([id]) => id), partly = [...state.values()].filter((s) => s === 'partly').length;
  // One row per line of latitude and county run: "x y county" is implied by order, so only runs are stored.
  const rows: [number, number, number, string, number][] = [];
  for (const [k, county] of [...cells].sort((a, b) => { const [ax, ay] = a[0].split(',').map(Number), [bx, by] = b[0].split(',').map(Number); return ay - by || ax - bx; })) {
    const [x, y] = k.split(',').map(Number), m = mask.get(k) ?? 0, last = rows.at(-1);
    if (last && last[1] === y && last[0] + last[2] === x && last[3] === county && last[4] === m) last[2]++; else rows.push([x, y, 1, county, m]);
  }
  fs.writeFileSync('api/_lib/usGrid.data.ts', `// Generated by scripts/audit-us-grid.mts. Do not edit by hand.\nexport const GRID_ON = '${new Date().toISOString().slice(0, 10)}';\n/** Layers that answered only for part of their area. */\nexport const GRID_PARTLY = ${partly};\n/** Layers whose publisher did not answer at all on that day. */\nexport const GRID_SILENT: string[] = ${JSON.stringify(silent)};\n/** Runs of squares: x and y of the lower left corner in tenths of a degree, length eastward, county, kinds found (bits). */\nexport const GRID: [number, number, number, string, number][] = ${asText(JSON.stringify(rows))};\n`);
  const all = cells.size, any = [...mask.values()].filter(Boolean).length;
  console.log(all, 'squares;', any, 'with a record', `(${Math.round((100 * any) / all)}%)`, Math.round(fs.statSync('api/_lib/usGrid.data.ts').size / 1024), 'KB');
  GRID_KINDS.forEach((g, i) => console.log('  ', g, [...mask.values()].filter((m) => m & (1 << i)).length));
}
