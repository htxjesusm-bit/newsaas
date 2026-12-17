/**
 * County-by-county search for public utility layers. Asks ArcGIS Online, inside every US county's bounding box
 * (Census TIGERweb), for water, sewer, storm and drainage services, and lists the ones the catalog does not have yet.
 *   npx tsx scripts/find-county-candidates.mts <folder>           every county, by its area
 *   npx tsx scripts/find-county-candidates.mts <folder> cities    by name: cities of 5,000 or more still missing water,
 *                                                                 sewer or storm lines in the coverage report
 * Writes <folder>/counties.json (the Census list), county-cands.json (for scan-us-utilities.mts) and county-orgs.json
 * (publishers' organizations, for crawl-us-servers.mts). Resumes from <folder>/county-search.jsonl. Links only.
 */
import fs from 'node:fs';
import { fetchJson } from '../api/_lib/publicGis.js';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { PLACES } from '../api/_lib/usCoverage.data.js';
import { FIPS, levelOf } from '../api/_lib/usCoverage.js';
import { US_STATES } from '../api/_lib/engine/states.js';

type J = Record<string, any>; // publisher JSON, read field by field
const dir = process.argv[2], byCity = process.argv[3] === 'cities', what = byCity ? 'city' : 'county';
const get = (u: string) => fetchJson(u, {}, 12_000_000, 40_000, 3) as Promise<J>;
interface County { id: string; name: string; st: string; bbox?: number[] }

async function counties(): Promise<County[]> {
  const f = `${dir}/counties.json`;
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const out: County[] = [];
  for (let off = 0; ; off += 500) {
    const d = await get(`https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/1/query?${new URLSearchParams({ where: '1=1', outFields: 'GEOID,NAME,STATE', returnGeometry: 'true', outSR: '4326', maxAllowableOffset: '0.02', geometryPrecision: '4', orderByFields: 'GEOID', resultOffset: String(off), resultRecordCount: '500', f: 'json' })}`);
    for (const x of d.features as J[]) { const p = (x.geometry.rings as number[][][]).flat().filter((q) => q[0] < 0 || Number(x.attributes.STATE) > 60); const a = p.map((q) => q[0]), b = p.map((q) => q[1]); out.push({ id: x.attributes.GEOID, name: x.attributes.NAME, st: x.attributes.STATE, bbox: [Math.min(...a), Math.min(...b), Math.max(...a), Math.max(...b)] }); }
    if ((d.features as J[]).length < 500) break;
  }
  fs.writeFileSync(f, JSON.stringify(out));
  return out;
}

const TERMS = '(water OR sewer OR storm OR stormwater OR sanitary OR wastewater OR hydrant OR manhole OR culvert OR "catch basin" OR drainage OR utilities) AND (type:"Feature Service" OR type:"Map Service") AND -title:(watershed OR flood OR quality OR wetland OR precipitation)';
const stateName = new Map(US_STATES.map((s) => [s.abbr, s.name]));
const list: County[] = byCity ? PLACES.filter((p) => p[2] >= 5000 && levelOf(p[3], p[2]) !== 'all').sort((a, b) => b[2] - a[2])
  .map((p) => ({ id: p[0], st: p[0].slice(0, 2), name: p[1].replace(/ (city|town|village|borough|municipality|urban county|\(balance\)|.{0,20}government).*$/i, '').replace(/[^\w .'-]/g, ' ') })) : await counties();
console.log(what, list.length);
const log = `${dir}/${what}-search.jsonl`;
const read = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as J) : []);
const done = new Set(read().map((r) => r.id));
const q = list.filter((c) => !done.has(c.id));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let n = 0, hold = 0;
await Promise.all(Array.from({ length: 2 }, async () => {
  for (let c = q.shift(); c; c = q.shift()) {
    const items: J[] = []; let total = 0;
    try {
      for (let start = 1; start > 0 && start <= 201;) {
        while (Date.now() < hold) await sleep(2000);
        const d = await get(`https://www.arcgis.com/sharing/rest/search?${new URLSearchParams({ ...(c.bbox ? { q: TERMS, bbox: c.bbox.join(',') } : { q: `"${c.name}" AND ("${stateName.get(FIPS[c.st])}" OR ${FIPS[c.st]} OR "city of ${c.name}" OR "${c.name} ${FIPS[c.st]}") AND ${TERMS}` }), num: '100', start: String(start), f: 'json' })}`);
        // ArcGIS Online asked to slow down: every worker waits, then the same page is asked again.
        if (/too many requests/i.test(d.error?.message ?? '')) { hold = Date.now() + 90_000; continue; }
        if (!Array.isArray(d.results)) throw new Error(d.error?.message ?? 'no results');
        total = d.total; start = d.nextStart;
        for (const r of d.results as J[]) {
          const e = r.extent as number[][]; // items spread over more than a few counties are not local networks
          if (!r.url || (c.bbox && !e?.length)) continue;
          if (c.bbox && (e[1][0] - e[0][0] > 4 || e[1][1] - e[0][1] > 4)) continue;
          items.push({ url: String(r.url).replace(/\/$/, ''), id: r.id, title: r.title, owner: r.owner, orgId: r.orgId ?? null, licenseInfo: String(r.licenseInfo ?? '').slice(0, 2000), snippet: String(r.snippet ?? '').slice(0, 300) });
        }
      }
      fs.appendFileSync(log, `${JSON.stringify({ id: c.id, total, items })}\n`);
    } catch (e) { console.log('failed', c.id, c.name, (e as Error).message); }
    await sleep(250);
    if (++n % 250 === 0) console.log(n, new Date().toISOString());
  }
}));
const service = (u: string) => u.toLowerCase().replace(/\/\d+$/, '');
const known = new Set(US_ROWS.map((r) => service(r[1])));
const cands = new Map<string, J>(), orgs = new Map<string, string>();
const rows = read();
for (const r of rows) for (const i of r.items as J[]) {
  const org = /^https?:\/\/(services[\w-]*\.arcgis\.com)\/(\w+)\//i.exec(i.url);
  if (org) orgs.set(`${org[1]}/${org[2]}`, i.owner);
  if (!/\/(FeatureServer|MapServer)(\/\d+)?$/i.test(i.url) || known.has(service(i.url))) continue;
  cands.set(service(i.url), { ...i, url: i.url.replace(/^http:/, 'https:'), source: `${what} search` });
}
fs.writeFileSync(`${dir}/${what}-cands.json`, JSON.stringify([...cands.values()]));
fs.writeFileSync(`${dir}/${what}-orgs.json`, JSON.stringify([...orgs]));
console.log('searched', rows.length, 'of', list.length, 'new services', cands.size, 'organizations', orgs.size);
