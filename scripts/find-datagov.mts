/**
 * Utility datasets in the federal catalog (catalog.data.gov), which also carries what state and city portals publish
 * there: the links to their live map services, for scan-us-utilities.mts.
 *   npx tsx scripts/find-datagov.mts <folder>        → datagov.jsonl, datagov-cands.json
 * Links only. Datasets offered only as a file or a web page are counted, not read.
 */
import fs from 'node:fs';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';

const dir = process.argv[2];
const QUERIES = ['water mains', 'water lines', 'water distribution system', 'water utility', 'fire hydrants', 'water valves', 'water service lines', 'storm sewer', 'storm drains', 'stormwater pipes', 'stormwater infrastructure', 'catch basins', 'storm inlets', 'storm manholes', 'stormwater outfalls', 'MS4 outfalls', 'culverts', 'drainage infrastructure', 'sanitary sewer', 'sewer mains', 'sewer lines', 'sewer manholes', 'wastewater collection', 'utility lines', 'utility poles', 'underground utilities', 'gas mains', 'natural gas distribution', 'electric distribution lines', 'power lines', 'fiber optic', 'conduit', 'street light conduit', 'telecommunications lines'];
interface Hit { title?: string; identifier?: string; publisher?: string; spatial?: unknown; dcat?: { title?: string; publisher?: { name?: string }; license?: string; accessLevel?: string; landingPage?: string; distribution?: { accessURL?: string; downloadURL?: string; format?: string; mediaType?: string }[] } }
const seen = new Map<string, { t: string; p: string; l: string; u: string[] }>(); let asked = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
await Promise.all(Array.from({ length: 4 }, async () => { for (let q = QUERIES.shift(); q; q = QUERIES.shift()) {
  let after = '', pages = 0, n = 0;
  do {
    let d: { after?: string; results?: Hit[] } = {};
    for (let i = 0; i < 4; i++) try { asked++; d = await (await fetch(`https://catalog.data.gov/search?${new URLSearchParams({ q, per_page: '100', ...(after ? { after } : {}) })}`, { signal: AbortSignal.timeout(30_000) })).json() as typeof d; break; } catch { await sleep(2000 * (i + 1)); }
    for (const r of d.results ?? []) { const c = r.dcat; if (!c || (c.accessLevel ?? 'public') !== 'public') continue; n++;
      const u = (c.distribution ?? []).flatMap((x) => [x.accessURL, x.downloadURL]).filter((x): x is string => !!x); seen.set(`${c.title}|${c.publisher?.name}|${u[0] ?? ''}`, { t: c.title ?? '', p: c.publisher?.name ?? '', l: c.license ?? '', u }); }
    after = d.results?.length ? d.after ?? '' : '';
  } while (after && ++pages < 12);
  console.log(q, n, 'read,', seen.size, 'different');
} }));
fs.writeFileSync(`${dir}/datagov.jsonl`, [...seen.values()].map((r) => JSON.stringify(r)).join('\n'));
const service = (u: string) => u.toLowerCase().replace(/\/$/, '').replace(/\/\d+$/, '');
const judged = JSON.parse(fs.readFileSync(`${dir}/svcwhy.json`, 'utf8')) as Record<string, string>;
const known = new Set([...US_ROWS.map((r) => service(r[1])), ...SOURCES.flatMap((s) => s.layers.map((l) => service(l.url ?? '')))]);
const cands = new Map<string, object>(); let live = 0;
for (const r of seen.values()) for (const raw of r.u) {
  const m = /^https?:\/\/[^?#]+\/(FeatureServer|MapServer)(\/\d+)?/i.exec(raw.trim()); if (!m) continue; live++;
  const url = m[0].replace(/^http:/, 'https:').replace(/\/\d+$/, ''), k = service(url);
  if (known.has(k) || cands.has(k) || judged[k] === 'inspected' || judged[k] === 'outside the US') continue;
  cands.set(k, { url, id: '', title: r.t, owner: r.p, org: null, license: r.l, source: 'data.gov' });
}
fs.writeFileSync(`${dir}/datagov-cands.json`, JSON.stringify([...cands.values()]));
console.log({ asked, datasets: seen.size, liveLinks: live, new: cands.size, before: Object.fromEntries(Object.entries([...cands.keys()].reduce((o, k) => { const w = judged[k] ?? 'never seen'; o[w] = (o[w] ?? 0) + 1; return o; }, {} as Record<string, number>))) });
