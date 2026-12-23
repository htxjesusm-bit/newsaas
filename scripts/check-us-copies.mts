/**
 * Whether a layer the catalog builder would drop as a copy really is one: takes up to 6 records spread through it and asks
 * the layer that stands in for it for a record within about 10 m of each. Fewer than half found means a different network.
 *   npx tsx scripts/build-us-catalog.mts --pairs=<pairs.json> --apart=<checked.jsonl> ...
 *   npx tsx scripts/check-us-copies.mts <pairs.json> <checked.jsonl>        (appends; resumes)
 * Run both again until no new pair is found apart. A layer that does not answer is left as a copy and asked next time.
 */
import fs from 'node:fs';
import { isSocrata } from '../api/_lib/socrata.js';
import { whereOf } from '../api/_lib/layerFilter.js';

type Pair = { k: string; from: string; to: string; n: number; m: number; line: boolean; title: string; by: string };
const [inFile, outFile] = process.argv.slice(2);
const done = new Set(fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as Pair).k) : []);
const todo = (JSON.parse(fs.readFileSync(inFile, 'utf8')) as Pair[]).filter((p) => !done.has(p.k) && !isSocrata(p.from) && !isSocrata(p.to) && p.from !== p.to);
type J = Record<string, any>; // publisher JSON
const ask = async (url: string, p: Record<string, string>): Promise<J> => {
  for (let i = 0; ; i++) try { const r = await fetch(`${url}/query`, { method: 'POST', signal: AbortSignal.timeout(25_000), body: new URLSearchParams({ where: whereOf(url), f: 'json', ...p }) }); return await r.json() as J; } catch { if (i) return { error: 'no answer' }; }
};
const hostOf = (u: string) => { const x = new URL(u); return /\.arcgis\.com$/i.test(x.hostname) ? x.hostname + x.pathname.split('/')[1] : x.hostname; };
const queues = new Map<string, Pair[]>(); for (const p of todo) (queues.get(hostOf(p.from)) ?? queues.set(hostOf(p.from), []).get(hostOf(p.from))!).push(p);
const list = [...queues.values()].flatMap((q) => [q, q, q]), out = fs.createWriteStream(outFile, { flags: 'a' });
let n = 0, apart = 0, silent = 0, qi = 0; const t0 = Date.now(), E = 0.0001;
console.log(todo.length, 'pairs');
await Promise.all(Array.from({ length: 40 }, async () => {
  while (qi < list.length) {
    const q = list[qi++]; let fails = 0;
    for (let p = q.shift(); p; p = q.shift()) {
      const pts: [number, number][] = [];
      let ids: number[] | null = null; // an older server cannot page: its records are asked for by number
      for (const at of [0.02, 0.2, 0.4, 0.6, 0.8, 0.97]) {
        const one = { outFields: '*', returnGeometry: 'true', outSR: '4326' };
        let d = ids ? {} : await ask(p.from, { ...one, resultRecordCount: '1', resultOffset: String(Math.floor(at * p.n)) });
        if (!ids && /pagination/i.test(d.error?.message ?? '')) ids = (await ask(p.from, { returnIdsOnly: 'true' })).objectIds ?? [];
        if (ids?.length) d = await ask(p.from, { ...one, objectIds: String(ids[Math.floor(at * ids.length)]) });
        if (d.error) break;
        const g = d.features?.[0]?.geometry, path = g?.paths?.[0] as [number, number][] | undefined;
        const c = path?.length ? path[Math.floor(path.length / 2)] : g?.points?.[0] ?? (typeof g?.x === 'number' ? [g.x, g.y] : null);
        if (c) pts.push([c[0], c[1]]);
      }
      let found = 0, answered = 0;
      for (const [x, y] of pts) { const d = await ask(p.to, { geometry: [x - E, y - E, x + E, y + E].join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true' }); if (typeof d.count === 'number') { answered++; if (d.count) found++; } }
      n++;
      if (answered < Math.min(3, p.n)) { silent++; if (++fails > 8) break; continue; }
      fails = 0; const differs = found < answered / 2; if (differs) apart++;
      out.write(`${JSON.stringify({ k: p.k, apart: differs, found, answered, n: p.n, m: p.m, title: p.title, by: p.by, from: p.from, to: p.to })}\n`);
      if (n % 250 === 0) console.log(`${n}/${todo.length}, ${apart} apart, ${silent} silent, ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  }
}));
out.end(() => { console.log(`done ${n}, ${apart} apart, ${silent} silent, ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(0); });
