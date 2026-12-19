/**
 * Finds tables that hold more than one system under one name: sewer lines that also carry the storm drains, or the
 * other way round. Each storm and sewer layer with a column naming its system is asked how many records it has of each.
 *   npx tsx scripts/check-us-mixed.mts <defs.jsonl> <out.jsonl>        (appends; carries on where it stopped)
 */
import fs from 'node:fs';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { whereOf } from '../api/_lib/layerFilter.js';

const [defs, out] = process.argv.slice(2);
const COL = /^(watertype|system|system_?type|sys_?type|sewer_?type|utility_?type|utiltype|network_?type|waste_?type|type_?of_?(sewer|system))$/i;
const cols = new Map<string, string>();
for (const l of fs.readFileSync(defs, 'utf8').split('\n')) if (l) { const d = JSON.parse(l) as { id: string; f?: [string][] }; const c = d.f?.find((f) => COL.test(f[0])); if (c) cols.set(d.id, c[0]); }
const done = new Set(fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { id: string }).id) : []);
const queues = new Map<string, typeof US_ROWS[number][]>();
for (const r of US_ROWS) if ((r[5] === 'storm' || r[5] === 'sewer') && cols.has(r[0]) && !done.has(r[0])) { const u = new URL(r[1]), k = /arcgis\.com$/.test(u.hostname) ? u.hostname + u.pathname.split('/')[1] : u.hostname; (queues.get(k) ?? queues.set(k, []).get(k)!).push(r); }
const lists = [...queues.values()]; let n = 0, silent = 0;
console.log(lists.reduce((s, l) => s + l.length, 0), 'layers to ask');
await Promise.all(Array.from({ length: 40 }, async () => { for (let l = lists.shift(); l; l = lists.shift()) for (const r of l) {
  const c = cols.get(r[0])!;
  try {
    const d = await (await fetch(`${r[1]}/query`, { method: 'POST', signal: AbortSignal.timeout(15_000), body: new URLSearchParams({ where: whereOf(r[1]), groupByFieldsForStatistics: c, outStatistics: JSON.stringify([{ statisticType: 'count', onStatisticField: c, outStatisticFieldName: 'n_of' }]), returnGeometry: 'false', f: 'json' }) })).json() as { features?: { attributes: Record<string, unknown> }[] };
    if (!d.features) throw new Error('no answer');
    const by = d.features.map((f) => { const e = Object.entries(f.attributes); return [String(e.find(([k]) => k.toLowerCase() === c.toLowerCase())?.[1] ?? ''), Number(e.find(([k]) => k.toLowerCase() === 'n_of')?.[1] ?? 0)] as [string, number]; });
    fs.appendFileSync(out, `${JSON.stringify({ id: r[0], url: r[1], layer: r[5], title: r[2], col: c, n: r[9], by })}\n`); n++;
  } catch { silent++; }
} }));
console.log('done:', n, 'answered,', silent, 'without an answer'); process.exit(0);
