/**
 * Audit of the nationwide catalog, step 1: asks every listed layer for its definition and record count, so broken
 * layers, fields (depth, inverts, size, material, dates), coordinate system and last edit are known from the source.
 *   npx tsx scripts/audit-us-catalog.mts <out.jsonl> [<layer ids .json>]        (appends; run it again to ask only the layers without an answer)
 *   npx tsx scripts/audit-us-catalog.mts <out.jsonl> report [<out folder>]      (writes gone.json: the publisher deleted the layer or put it behind a
 *     login, silent.json: no answer, which takes nothing away, and changed.json: the address now holds something else. A publisher that renumbers its
 *     layers turns water mains into storm culverts without any error)
 * Use --scan=results.jsonl as the second argument to inspect newly screened links before the catalog is built.
 * Definitions and counts only. No records are downloaded.
 */
import fs from 'node:fs';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { fetchJson } from '../api/_lib/publicGis.js';
import { isSocrata, socrataCount } from '../api/_lib/socrata.js';

const out = process.argv[2], report = process.argv[3] === 'report', onlyFile = report ? undefined : process.argv[3];
type J = Record<string, any>; // publisher JSON, read field by field
// The last answer counts, and an answer counts before a silence.
const heard = new Map<string, J>(); if (fs.existsSync(out)) for (const l of fs.readFileSync(out, 'utf8').split('\n')) if (l) { const r = JSON.parse(l) as J; if (r.ok || !heard.get(r.id)?.ok) heard.set(r.id, r); }
if (report) {
  const plain = (s: unknown) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ''), gone: J[] = [], silent: J[] = [], changed: J[] = []; let good = 0, unasked = 0;
  const GONE = /token required|does not exist|not found|invalid url/i;
  for (const [id, url, title, , , layer, , g, , n] of US_ROWS) {
    const r = heard.get(id); if (!r) { unasked++; continue; }
    if (!r.ok) { (GONE.test(r.err ?? '') ? gone : silent).push({ id, url, title, layer, n, why: r.err ?? 'no count' }); continue; }
    good++; if (!r.g) continue; // Socrata: one address is one dataset
    if ((g === 'l') !== /Polyline/.test(r.g) || (r.name && !plain(r.name).startsWith(plain(title)))) changed.push({ id, url, title, layer, g, n, now: r.name, shape: r.g, count: r.n });
  }
  const to = process.argv[4]; if (to) for (const [f, l] of Object.entries({ gone, silent, changed })) fs.writeFileSync(`${to}/${f}.json`, JSON.stringify(l));
  console.log({ good, gone: gone.length, silent: silent.length, changed: changed.length, unasked });
  for (const [what, l] of [['gone:', gone], ['silent:', silent]] as const) for (const d of l) console.log(what, d.id, d.layer, d.title, d.n, '|', String(d.why).slice(0, 60), '|', d.url);
  for (const c of changed) console.log('other name or shape:', c.id, c.layer, `"${c.title}" -> "${c.now}"`, c.shape, c.n, '->', c.count, '|', c.url);
  process.exit(0);
}
const scan = onlyFile?.startsWith('--scan=') ? onlyFile.slice(7) : '';
const only = onlyFile && !scan ? new Set(JSON.parse(fs.readFileSync(onlyFile, 'utf8')) as string[]) : null;
const done = new Set([...heard.values()].filter((r) => r.ok).map((r) => r.id as string));
const queues = new Map<string, string[][]>();
const candidates = scan ? fs.readFileSync(scan, 'utf8').split('\n').filter(Boolean).flatMap((l) => (JSON.parse(l) as { layers: { id: string; url: string; review?: string }[] }).layers.filter((a) => a.review).map((a) => [a.id, a.url])) : US_ROWS;
for (const r of candidates) if (!done.has(r[0]) && (!only || only.has(r[0]))) { const h = new URL(r[1]).hostname; queues.set(h, [...(queues.get(h) ?? []), [r[0], r[1]]]); }
const get = (u: string) => fetchJson(u, {}, 3_000_000, 20_000, 1) as Promise<J>;
let n = 0;

async function one(id: string, url: string) {
  const t0 = Date.now();
  let row: J;
  try {
    if (isSocrata(url)) { row = { id, ok: true, n: await socrataCount(url, undefined, 20_000), ms: Date.now() - t0 }; fs.appendFileSync(out, `${JSON.stringify(row)}\n`); return; }
    const d = await get(`${url}?f=json`);
    if (d.error || !Array.isArray(d.fields)) throw new Error(d.error?.message || d.error?.details?.[0] || 'no fields');
    const c = await get(`${url}/query?where=1%3D1&returnCountOnly=true&f=json`).catch((e: Error) => ({ error: { message: e.message } }) as J);
    const sr = d.extent?.spatialReference ?? d.sourceSpatialReference ?? {};
    row = { id, ok: typeof c.count === 'number', name: d.name, err: c.error?.message, n: c.count, g: d.geometryType, z: d.hasZ || undefined, wkid: d.sourceSpatialReference?.latestWkid ?? d.sourceSpatialReference?.wkid ?? sr.latestWkid ?? sr.wkid, vcs: sr.latestVcsWkid ?? sr.vcsWkid, wkt: sr.wkid ? undefined : String(sr.wkt ?? '').slice(0, 120) || undefined,
      edit: d.editingInfo?.dataLastEditDate ?? d.editingInfo?.lastEditDate, f: d.fields.map((f: J) => [f.name, f.alias === f.name ? 0 : f.alias, String(f.type).replace('esriFieldType', '')]), fmt: d.supportedQueryFormats };
  } catch (e) { row = { id, ok: false, err: (e as Error).message }; }
  row.ms = Date.now() - t0;
  fs.appendFileSync(out, `${JSON.stringify(row)}\n`);
  if (++n % 500 === 0) console.log(n, new Date().toISOString());
}
// At most 6 requests at a time to one ArcGIS Online host, 2 to an agency's own server and 60 in all: with a connection to every
// server at once this machine's own network gave up, and 8,000 good layers looked dead (2026-12-22).
const lanes = [...queues].flatMap(([h, q]) => Array.from({ length: /arcgis\.com$/.test(h) ? 6 : 2 }, () => q)).sort((a, b) => b.length - a.length);
await Promise.all(Array.from({ length: 60 }, async () => { for (let q = lanes.shift(); q; q = lanes.shift()) for (let x = q.shift(); x; x = q.shift()) await one(x[0], x[1]); }));
console.log('done', n);
