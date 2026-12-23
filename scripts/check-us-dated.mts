/**
 * Dated or copied layers ("Water_2021", "Hydrants_export") may only fill a gap: this asks the current layers of the same
 * kind that reach over them whether they already hold a record near six places spread through the dated one. Half or more
 * found, or no clear answer, means the dated layer stays out.
 *   npx tsx scripts/check-us-dated.mts <fills.json> <checked.jsonl> <results.jsonl>...     (appends; resumes)
 * The ids in fills.json go to build-us-catalog.mts as --fills=<fills.json>.
 */
import fs from 'node:fs';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { whereOf } from '../api/_lib/layerFilter.js';
import { isSocrata } from '../api/_lib/socrata.js';

type J = Record<string, any>; // publisher JSON
type L = { id: string; url: string; layer: string; geometry: string; noun: string; n: number; extent: number[]; dated?: true };
const [outFile, logFile, ...inFiles] = process.argv.slice(2);
const all = new Map<string, L>(US_ROWS.filter((r) => !isSocrata(r[1])).map((r) => [r[0], { id: r[0], url: r[1], layer: r[5], geometry: r[7] === 'l' ? 'line' : 'point', noun: '', n: r[9], extent: r[8] as number[] }]));
for (const f of inFiles) for (const l of fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)) for (const y of (JSON.parse(l) as { layers: J[] }).layers) if (y.review) all.set(y.id, y as L);
const current = [...all.values()].filter((l) => !l.dated), dated = [...all.values()].filter((l) => l.dated);
const log = new Map<string, boolean>(fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { id: string; fills: boolean }).map((d) => [d.id, d.fills]) : []);
const out = fs.createWriteStream(logFile, { flags: 'a' });
const ask = async (url: string, p: Record<string, string>, tries = 2, ms = 15_000): Promise<J> => {
  for (let i = 1; ; i++) try { const r = await fetch(`${url}/query`, { method: 'POST', signal: AbortSignal.timeout(ms), body: new URLSearchParams({ where: whereOf(url), f: 'json', ...p }) }); return await r.json() as J; } catch { if (i >= tries) return { error: 'no answer' }; }
};
const E = 0.0004; // about 40 m: the same street
const todo = dated.filter((d) => !log.has(d.id)); let at = 0, n = 0; const t0 = Date.now();
console.log(dated.length, 'dated,', todo.length, 'to check');
await Promise.all(Array.from({ length: 60 }, async () => {
  for (let d = todo[at++]; d; d = todo[at++]) {
    const pts = (await Promise.all([0.02, 0.2, 0.4, 0.6, 0.8, 0.97].map(async (s) => {
      const g = (await ask(d.url, { outFields: '*', returnGeometry: 'true', outSR: '4326', resultRecordCount: '1', resultOffset: String(Math.floor(s * d.n)) })).features?.[0]?.geometry, path = g?.paths?.[0] as number[][] | undefined;
      return path?.length ? path[Math.floor(path.length / 2)] : g?.points?.[0] ?? (typeof g?.x === 'number' ? [g.x, g.y] : null);
    }))).filter(Boolean) as number[][];
    if (pts.length < Math.min(3, d.n)) { // a server that cannot page: its first records, spread out
      const fs6 = ((await ask(d.url, { outFields: '*', returnGeometry: 'true', outSR: '4326', maxAllowableOffset: '0.0001', geometryPrecision: '5' }, 1)).features ?? []) as J[];
      for (let i = 0; i < 6 && fs6.length; i++) { const g = fs6[Math.floor(((i + 0.5) / 6) * fs6.length)].geometry, q = g?.paths?.[0]?.[0] ?? g?.points?.[0] ?? (typeof g?.x === 'number' ? [g.x, g.y] : null); if (q) pts.push(q as number[]); }
    }
    if (pts.length < Math.min(3, d.n)) continue; // no answer: asked again next time
    let found = 0, unclear = 0;
    await Promise.all(pts.map(async ([x, y]) => {
      const over = current.filter((c) => c.layer === d.layer && c.geometry === d.geometry && c.url !== d.url && x >= c.extent[0] && x <= c.extent[2] && y >= c.extent[1] && y <= c.extent[3]);
      // The first current layer with a record here settles it; the others are not waited for.
      let silent = 0;
      const near = await new Promise<boolean>((yes) => { let left = over.length; if (!left) yes(false); for (const c of over) void ask(c.url, { geometry: [x - E, y - E, x + E, y + E].join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true' }, 1, 8000).then((g) => { if (Number(g.count) > 0) yes(true); else if (typeof g.count !== 'number') silent++; if (!--left) yes(false); }); });
      if (near) found++; else if (silent) unclear++;
    }));
    const fills = found + unclear < pts.length / 2; log.set(d.id, fills);
    out.write(`${JSON.stringify({ id: d.id, fills, found, unclear, of: pts.length, n: d.n, url: d.url })}\n`);
    if (++n % 200 === 0) console.log(`${n}/${todo.length}, ${Math.round((Date.now() - t0) / 1000)} s`);
  }
}));
const fills = dated.filter((d) => log.get(d.id)).map((d) => d.id);
fs.writeFileSync(outFile, JSON.stringify(fills));
out.end(() => { console.log(`done: ${fills.length} of ${dated.length} dated layers fill a gap, ${dated.filter((d) => !log.has(d.id)).length} without an answer, ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(0); });
