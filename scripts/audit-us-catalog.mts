/**
 * Audit of the nationwide catalog, step 1: asks every listed layer for its definition and record count, so broken
 * layers, fields (depth, inverts, size, material, dates), coordinate system and last edit are known from the source.
 *   npx tsx scripts/audit-us-catalog.mts <out.jsonl> [<layer ids .json>]        (appends; an interrupted audit resumes)
 * Use --scan=results.jsonl as the second argument to inspect newly screened links before the catalog is built.
 * Definitions and counts only. No records are downloaded.
 */
import fs from 'node:fs';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { fetchJson } from '../api/_lib/publicGis.js';

const out = process.argv[2], onlyFile = process.argv[3];
const scan = onlyFile?.startsWith('--scan=') ? onlyFile.slice(7) : '';
const only = onlyFile && !scan ? new Set(JSON.parse(fs.readFileSync(onlyFile, 'utf8')) as string[]) : null;
const done = new Set(fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).id as string) : []);
const queues = new Map<string, string[][]>();
const candidates = scan ? fs.readFileSync(scan, 'utf8').split('\n').filter(Boolean).flatMap((l) => (JSON.parse(l) as { layers: { id: string; url: string; review?: string }[] }).layers.filter((a) => a.review).map((a) => [a.id, a.url])) : US_ROWS;
for (const r of candidates) if (!done.has(r[0]) && (!only || only.has(r[0]))) { const h = new URL(r[1]).hostname; queues.set(h, [...(queues.get(h) ?? []), [r[0], r[1]]]); }
type J = Record<string, any>; // publisher JSON, read field by field
const get = (u: string) => fetchJson(u, {}, 3_000_000, 20_000, 1) as Promise<J>;
let n = 0;

async function one(id: string, url: string) {
  const t0 = Date.now();
  let row: J;
  try {
    const d = await get(`${url}?f=json`);
    if (d.error || !Array.isArray(d.fields)) throw new Error(d.error?.message || 'no fields');
    const c = await get(`${url}/query?where=1%3D1&returnCountOnly=true&f=json`).catch((e: Error) => ({ error: { message: e.message } }) as J);
    const sr = d.extent?.spatialReference ?? d.sourceSpatialReference ?? {};
    row = { id, ok: typeof c.count === 'number', err: c.error?.message, n: c.count, g: d.geometryType, z: d.hasZ || undefined, wkid: d.sourceSpatialReference?.latestWkid ?? d.sourceSpatialReference?.wkid ?? sr.latestWkid ?? sr.wkid, vcs: sr.latestVcsWkid ?? sr.vcsWkid, wkt: sr.wkid ? undefined : String(sr.wkt ?? '').slice(0, 120) || undefined,
      edit: d.editingInfo?.dataLastEditDate ?? d.editingInfo?.lastEditDate, f: d.fields.map((f: J) => [f.name, f.alias === f.name ? 0 : f.alias, String(f.type).replace('esriFieldType', '')]), fmt: d.supportedQueryFormats };
  } catch (e) { row = { id, ok: false, err: (e as Error).message }; }
  row.ms = Date.now() - t0;
  fs.appendFileSync(out, `${JSON.stringify(row)}\n`);
  if (++n % 500 === 0) console.log(n, new Date().toISOString());
}
// At most 6 requests at a time to one ArcGIS Online host, 2 to an agency's own server.
await Promise.all([...queues].flatMap(([h, q]) => Array.from({ length: /arcgis\.com$/.test(h) ? 6 : 2 }, async () => { for (let x = q.shift(); x; x = q.shift()) await one(x[0], x[1]); })));
console.log('done', n);
