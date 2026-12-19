/**
 * Second look at every gap, made another way. The first look (measure-us-neighborhoods.mts) reads records square by
 * square and lays them along the streets; this one uses neither: for each county it draws the exact outline of the
 * neighborhoods where a utility was not found, and asks every layer of that utility whose own extent reaches them how
 * many records lie inside that outline. An answer above zero is narrowed down to the neighborhood. So a wrong square, a
 * street that is not on the Census map or a record dropped on the way would show up here.
 *
 *   npx tsx scripts/check-us-gaps.mts <work dir> run [k/n] [--seconds=N]   <work dir>/gaps/<county>.json, resumable
 *   npx tsx scripts/check-us-gaps.mts <work dir> report
 *
 * Reasons, per neighborhood and utility:
 *   n  no public layer of this utility reaches the neighborhood
 *   h  public layers reach it, every one answered, and none holds a record inside it
 *   e  records lie inside or on its edge, but none along its streets
 *   s  a publisher whose layer reaches it did not answer either time
 */
import fs from 'node:fs';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { whereOf } from '../api/_lib/layerFilter.js';
import { isSocrata, socrataCount } from '../api/_lib/socrata.js';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';
import { HOOD_KINDS, hoodKindOf } from '../api/_lib/engine/neighborhoods.js';
import { blockGroups, within, type Bg } from './censusAreas.mjs';

const [dir, what, shard] = process.argv.slice(2), opt = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const out = `${dir}/gaps`; fs.mkdirSync(out, { recursive: true });
type Box = [number, number, number, number];
export interface GapFile { on: string; silent: string[]; /** Neighborhood → six letters, one per utility; "." where the first look found records. */ why: Record<string, string>; /** Records the second look counted, by neighborhood and utility. */ found: [string, number, number, string?][] }
interface Hood { id: string; km: number; u: [string, number, number, number, number][] }
if (what === 'report') {
  const n: Record<string, Record<string, number>> = {}; let counties = 0, areas = 0;
  for (const f of fs.readdirSync(out)) { const g = JSON.parse(fs.readFileSync(`${out}/${f}`, 'utf8')) as GapFile; counties++; for (const w of Object.values(g.why)) { areas++; [...w].forEach((c, i) => { const m = (n[HOOD_KINDS[i]] ??= {}); m[c] = (m[c] ?? 0) + 1; }); } }
  console.log(`${counties} counties, ${areas.toLocaleString()} neighborhoods with a gap looked at a second time`); console.table(n); process.exit(0);
}
interface Layer { id: string; url: string; where: string; kind: number; b: Box }
const layers: Layer[] = [
  ...US_ROWS.map((r) => ({ id: r[0] as string, url: r[1] as string, where: whereOf(r[1], r[0]), k: hoodKindOf(r[5], US_TEXT[r[6]]), b: r[8] as Box })),
  ...SOURCES.filter((s) => s.class !== 'community').flatMap((s) => s.layers.filter((l) => l.adapter === 'arcgis' && l.url).map((l) => ({ id: l.id, url: l.url!, where: l.where ?? whereOf(l.url!), k: hoodKindOf(l.layer, l.noun), b: l.coverage as Box }))),
].flatMap(({ k, ...l }) => (k ? [{ ...l, kind: HOOD_KINDS.indexOf(k) }] : []));
/** Layers by whole degree, so a county looks only at its own surroundings. */
const near = new Map<string, Layer[]>();
for (const l of layers) for (let x = Math.floor(l.b[0]); x <= Math.floor(l.b[2]); x++) for (let y = Math.floor(l.b[1]); y <= Math.floor(l.b[3]); y++) (near.get(`${x},${y}`) ?? near.set(`${x},${y}`, []).get(`${x},${y}`)!).push(l);
/** Nationwide tables read once: points-<id>.json, as the measurement uses them, and verts-<id>.json, lines as a point every 50 m. */
const pack = (p: number[][]) => { const f = new Float64Array(p.length * 2); for (let i = 0; i < p.length; i++) { f[2 * i] = p[i][0]; f[2 * i + 1] = p[i][1]; } return f; };
const held = new Map(fs.readdirSync(dir).flatMap((f) => { const id = /^(?:points|verts)-(.+)\.json$/.exec(f)?.[1]; return id ? [[id, pack((JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8')) as number[][]).sort((a, b) => a[0] - b[0]))] as const] : []; }));
/** The points inside a box, from a list sorted by longitude. */
const cut = (p: Float64Array, b: Box) => { let lo = 0, hi = p.length / 2; while (lo < hi) { const m = (lo + hi) >> 1; if (p[2 * m] < b[0]) lo = m + 1; else hi = m; } const got: [number, number][] = []; for (let i = 2 * lo; i < p.length && p[i] <= b[2]; i += 2) if (p[i + 1] >= b[1] && p[i + 1] <= b[3]) got.push([p[i], p[i + 1]]); return got; };

const hostOf = (u: string) => { const x = new URL(u); return /^services[\w-]*\.arcgis\.com$/i.test(x.hostname) ? x.pathname.split('/')[1] : x.hostname === 'utility.arcgis.com' ? x.pathname.split('/')[3] : x.hostname; };
/** `hold`: a wide layer with few records on an agency's own server is read once and compared here, instead of asked hundreds
 * of times by outline (some servers need a minute for each). Lines are kept as a point every 50 m. */
if (what === 'hold') {
  const named = opt('layers') ? new Set(JSON.parse(fs.readFileSync(opt('layers')!, 'utf8')) as string[]) : null; // --layers=<ids .json>: these, whatever their size
  const wide = layers.filter((l) => !held.has(l.id) && !isSocrata(l.url) && (named ? named.has(l.id) : !/arcgis\.com\//.test(l.url) && (l.b[2] - l.b[0]) * (l.b[3] - l.b[1]) > 3)), limit = Number(opt('most') ?? 40_000); let got = 0;
  console.log(wide.length, 'wide layers on their own servers');
  const ask = async (l: Layer, p: Record<string, string>) => { for (let i = 0; ; i++) try { const d = await (await fetch(`${l.url}/query`, { method: 'POST', signal: AbortSignal.timeout(45_000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; utility-map-check)' }, body: new URLSearchParams({ where: l.where, f: 'json', ...p }) })).json() as any; if (d.error) throw new Error(d.error.message); return d; } catch (e) { if (i >= 2) throw e; await new Promise((r) => setTimeout(r, 1500)); } };
  const byHost = new Map<string, Layer[]>(); for (const l of wide) { const h = new URL(l.url).hostname; (byHost.get(h) ?? byHost.set(h, []).get(h)!).push(l); }
  const queues = [...byHost.values()];
  await Promise.all(Array.from({ length: 24 }, async () => { for (let q = queues.shift(); q; q = queues.shift()) for (const l of q) try {
    const n = (await ask(l, { returnCountOnly: 'true' })).count as number; if (!n || n > limit) continue;
    const ids = ((await ask(l, { returnIdsOnly: 'true' })).objectIds ?? []) as number[]; if (Math.abs(ids.length - n) > n * 0.01) throw new Error(`${ids.length} of ${n} ids`);
    const pts: number[][] = []; let read = 0;
    for (let i = 0; i < ids.length; i += 400) {
      const d = await ask(l, { objectIds: ids.slice(i, i + 400).join(','), returnGeometry: 'true', outSR: '4326', geometryPrecision: '5' }); read += d.features.length;
      for (const { geometry: g } of d.features) {
        if (typeof g?.x === 'number') pts.push([g.x, g.y]); for (const x of g?.points ?? []) pts.push([x[0], x[1]]);
        for (const r of (g?.paths ?? []) as number[][][]) for (let j = 0; j < r.length; j++) { pts.push([r[j][0], r[j][1]]); if (j) { const [a, b] = r[j - 1], [c, e] = r[j], m = Math.min(5000, Math.floor(Math.hypot((c - a) * 0.8, e - b) / 0.0005)); for (let k = 1; k <= m; k++) pts.push([+(a + (c - a) * k / (m + 1)).toFixed(5), +(b + (e - b) * k / (m + 1)).toFixed(5)]); } }
      }
      if (pts.length > (named ? 8e6 : 3e6)) throw new Error('too long to keep');
    }
    if (read < n * 0.99) throw new Error(`${read} of ${n} records`); // a part is never kept as the whole
    fs.writeFileSync(`${dir}/verts-${l.id}.json`, JSON.stringify(pts)); got++; console.log(l.id, hostOf(l.url), n, 'records', pts.length, 'points');
  } catch (e) { console.log('asked as before:', l.id, hostOf(l.url), (e as Error).message.slice(0, 80)); } }));
  console.log('held:', got); process.exit(0);
}
const hosts = new Map<string, { busy: number; wait: (() => void)[]; bad: number }>(); let asked = 0;
async function slot<T>(url: string, f: () => Promise<T>): Promise<T> {
  const k = hostOf(url), h = hosts.get(k) ?? hosts.set(k, { busy: 0, wait: [], bad: 0 }).get(k)!;
  if (h.bad >= 5) throw new Error('server down'); // five failures in a row: not asked again in this run
  while (h.busy >= (/arcgis\.com\//.test(url) ? 20 : 3)) await new Promise<void>((r) => h.wait.push(r)); h.busy++;
  try { const r = await f(); h.bad = 0; return r; } catch (e) { h.bad++; throw e; } finally { h.busy--; h.wait.shift()?.(); }
}
if (process.argv.includes('--watch')) setInterval(() => console.log([...hosts].filter(([, h]) => h.wait.length).sort((x, y) => y[1].wait.length - x[1].wait.length).slice(0, 8).map(([k, h]) => `${k} ${h.busy}+${h.wait.length}`).join(', '), [...hosts.values()].reduce((n, h) => n + h.busy, 0), 'open'), 20_000).unref();
/** An outline keeps its shape to about 15 m; the question stays small enough for old servers. */
const outline = (g: Bg) => g.rings.map((r) => { const o: number[][] = [[r[0], r[1]]]; for (let i = 2; i < r.length - 2; i += 2) { const p = o[o.length - 1]; if (Math.abs(r[i] - p[0]) + Math.abs(r[i + 1] - p[1]) > 0.0002) o.push([+r[i].toFixed(5), +r[i + 1].toFixed(5)]); } o.push([r[0], r[1]]); return o; }).filter((o) => o.length > 3);
const shapes = new WeakMap<Bg, number[][][]>(), ringsOf = (g: Bg) => shapes.get(g) ?? shapes.set(g, outline(g)).get(g)!;
const boxOf = (gs: Bg[]): Box => gs.reduce((b, g) => [Math.min(b[0], g.b[0]), Math.min(b[1], g.b[1]), Math.max(b[2], g.b[2]), Math.max(b[3], g.b[3])], [180, 90, -180, -90] as Box);
const meets = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
/** A city portal's records inside one outline, kept to 250 corners so the address stays short enough. */
async function socrataInside(url: string, g: Bg): Promise<number> {
  const u = new URL(url), rings = ringsOf(g).filter((r) => r.length > 3), all = rings.reduce((n, r) => n + r.length, 0), step = Math.ceil(all / 250);
  const text = rings.map((r) => { const q = r.filter((_, i) => i % step === 0 || r.length < 12).map((p) => `${p[0]} ${p[1]}`); return q.length < 3 ? '' : `((${[...q, q[0]].join(',')}))`; }).filter(Boolean).join(',');
  const d = await (await fetch(`${u.origin}${u.pathname}.json?${new URLSearchParams({ $select: 'count(*) as n', $where: `intersects(${u.searchParams.get('geom')},'MULTIPOLYGON(${text})')` })}`, { signal: AbortSignal.timeout(20_000) })).json() as { n: string }[];
  if (!Array.isArray(d)) throw new Error('no count'); return Number(d[0]?.n ?? 0);
}
/** Some servers ignore the outline and always give their full total: a layer that also finds records in the open Atlantic is not believed. */
const honest = new Map<string, Promise<void>>();
const trust = (l: Layer) => honest.get(l.id) ?? honest.set(l.id, (async () => {
  if (held.has(l.id) || isSocrata(l.url)) return;
  const sea = { id: 'sea', at: [0, 0], b: [-40, 30, -39.99, 30.01], rings: [Float64Array.from([-40, 30, -40, 30.01, -39.99, 30.01, -39.99, 30, -40, 30])] } as unknown as Bg;
  if (await count(l, [sea]) > 0) throw new Error('ignores the outline');
})()).get(l.id)!;
async function count(l: Layer, gs: Bg[]): Promise<number> {
  const pts = held.get(l.id); if (pts) return cut(pts, boxOf(gs)).filter(([x, y]) => gs.some((g) => within(x, y, g))).length;
  for (let i = 0; ; i++) try {
    return await slot(l.url, async () => {
      asked++;
      if (isSocrata(l.url)) return gs.length > 1 ? socrataCount(l.url, boxOf(gs), 20_000) : socrataInside(l.url, gs[0]); // several together by box, each one by its outline
      const d = await (await fetch(`${l.url}/query`, { method: 'POST', signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; utility-map-check)' }, body: new URLSearchParams({ where: l.where, geometry: JSON.stringify({ rings: gs.flatMap(ringsOf), spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryPolygon', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true', f: 'json' }) })).json() as { count?: number };
      if (typeof d.count !== 'number') throw new Error('no count'); return d.count;
    });
  } catch (e) { if (i >= 1) throw e; }
}
/** Records in the box around them all: most layers hold none there, and one light question settles it. */
async function around(l: Layer, b: Box): Promise<number> {
  if (held.has(l.id) || isSocrata(l.url)) return 1;
  for (let i = 0; ; i++) try {
    return await slot(l.url, async () => {
      asked++;
      const d = await (await fetch(`${l.url}/query`, { method: 'POST', signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; utility-map-check)' }, body: new URLSearchParams({ where: l.where, geometry: b.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true', f: 'json' }) })).json() as { count?: number };
      if (typeof d.count !== 'number') throw new Error('no count'); return d.count;
    });
  } catch (e) { if (i >= 1) throw e; }
}
/** Which of these neighborhoods hold records of the layer: asked together first, then in halves. */
async function where(l: Layer, gs: Bg[], into: Map<string, number>, lost: Set<string>, total?: number): Promise<void> {
  const halves = async () => { const m = gs.length >> 1; await Promise.all([where(l, gs.slice(0, m), into, lost), where(l, gs.slice(m), into, lost)]); };
  if (gs.length > (/arcgis\.com\//.test(l.url) ? 60 : 30)) return halves();
  let n = total; // a question too big for the server is asked again in halves; only an area it cannot answer alone is lost
  if (n === undefined) try { n = await count(l, gs); } catch { if (gs.length > 1) return halves(); lost.add(gs[0].id); return; }
  if (!n) return;
  if (gs.length === 1) { await trust(l); into.set(gs[0].id, (into.get(gs[0].id) ?? 0) + (total === undefined || !isSocrata(l.url) ? n : await count(l, gs))); if (!into.get(gs[0].id)) into.delete(gs[0].id); return; }
  const m = gs.length >> 1, a = await count(l, gs.slice(0, m)).catch(() => undefined);
  await Promise.all([where(l, gs.slice(0, m), into, lost, a), where(l, gs.slice(m), into, lost, a === 0 ? n : undefined)]);
}
async function county(id: string): Promise<GapFile> {
  const was = JSON.parse(fs.readFileSync(`${dir}/hoods/${id}.json`, 'utf8')) as { hoods: Hood[] }, areas = new Map((await blockGroups(id.slice(0, 2))).get(id)?.map((g) => [g.id, g]) ?? []);
  const why = new Map<string, string[]>(), found: GapFile['found'] = [], silent = new Set<string>();
  for (const h of was.hoods) if (h.km > 0 && h.u.some((c) => /^[-?]/.test(c[0]))) why.set(h.id, h.u.map((c) => (/^[-?]/.test(c[0]) ? 'n' : '.')));
  await Promise.all(HOOD_KINDS.map(async (_, k) => {
    const gaps = [...why].filter(([, w]) => w[k] === 'n').map(([g]) => areas.get(g)).filter((g): g is Bg => !!g).sort((a, b) => a.at[1] - b.at[1]); if (!gaps.length) return;
    const b = boxOf(gaps), list = new Set<Layer>(); for (let x = Math.floor(b[0]); x <= Math.floor(b[2]); x++) for (let y = Math.floor(b[1]); y <= Math.floor(b[3]); y++) for (const l of near.get(`${x},${y}`) ?? []) if (l.kind === k && meets(l.b, b)) list.add(l);
    const hits = new Map<string, number>(); const top = new Map<string, [string, number]>(); // the layer that holds most of them
    await Promise.all([...list].map(async (l) => {
      const mine = gaps.filter((g) => meets(l.b, g.b)); if (!mine.length) return;
      for (const g of mine) { const w = why.get(g.id)!; if (w[k] === 'n') w[k] = 'h'; }
      const got = new Map<string, number>(), lost = new Set<string>();
      try { if (mine.length < 3 || await around(l, boxOf(mine))) await where(l, mine, got, lost); } catch { for (const g of mine) lost.add(g.id); }
      if (lost.size) { silent.add(l.id); for (const g of mine) if (lost.has(g.id)) { const w = why.get(g.id)!; if (w[k] !== 'e') w[k] = 's'; } }
      for (const [g, n] of got) { hits.set(g, (hits.get(g) ?? 0) + n); if (n > (top.get(g)?.[1] ?? 0)) top.set(g, [l.id, n]); }
    }));
    for (const [g, n] of hits) { why.get(g)![k] = 'e'; found.push([g, k, n, top.get(g)![0]]); }
  }));
  return { on: new Date().toISOString().slice(0, 10), silent: [...silent], why: Object.fromEntries([...why].map(([g, w]) => [g, w.join('')])), found };
}
// A share k/n takes whole states: a slow state server then holds up only its own share.
const [k, of] = (/^\d+\/\d+$/.test(shard ?? '') ? shard : '0/1').split('/').map(Number), until = Date.now() + Number(opt('seconds') ?? 1e7) * 1000;
// A county is looked at once its first look is finished, and again when that was repeated later.
const ready = opt('done') ? new Set(opt('done')!.split(',').flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').map((l) => l.split(' ')[0]))) : null; // --done=<files>: only counties whose first look these lists call finished
const again = process.argv.includes('--again'); // counties where a publisher was silent are asked once more; an answer is never replaced with silence
const badFound = process.argv.includes('--found'); // with --again: also the counties where this look found records the first did not
const silentIn = (c: string) => { if (!fs.existsSync(`${out}/${c}.json`)) return false; const g = JSON.parse(fs.readFileSync(`${out}/${c}.json`, 'utf8')) as GapFile; return g.silent.length > 0 || (badFound && g.found.length > 0); };
const stamp = (f: string) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0);
const todo = fs.readdirSync(`${dir}/hoods`).filter((f) => /^\d{5}\.json$/.test(f)).map((f) => f.slice(0, 5)).sort().filter((c) => Number(c.slice(0, 2)) % of === k && (!opt('county') || c === opt('county')) && (!ready || ready.has(c)) && (again ? silentIn(c) : stamp(`${out}/${c}.json`) < stamp(`${dir}/hoods/${c}.json`)));
console.log(todo.length, 'counties for a second look'); let n = 0; const t0 = Date.now();
await Promise.all(Array.from({ length: Number(opt('side') ?? 20) }, async () => { for (let c = todo.shift(); c && Date.now() < until; c = todo.shift()) try {
  const r = await county(c);
  if (again) { const was = JSON.parse(fs.readFileSync(`${out}/${c}.json`, 'utf8')) as GapFile; for (const [g, w] of Object.entries(r.why)) r.why[g] = [...w].map((x, i) => (x === 's' && /[nh]/.test(was.why[g]?.[i] ?? '') ? was.why[g][i] : x)).join(''); }
  fs.writeFileSync(`${out}/${c}.json`, JSON.stringify(r)); if (++n % 25 === 0) console.log(`${n} counties, ${asked} questions, ${Math.round((Date.now() - t0) / 1000)} s, ${todo.length} left`);
} catch (e) { console.log('left for the next run:', c, (e as Error).message.slice(0, 100)); } }));
console.log('stopped:', n, 'counties,', asked, 'questions,', Math.round((Date.now() - t0) / 1000), 's'); process.exit(0);
