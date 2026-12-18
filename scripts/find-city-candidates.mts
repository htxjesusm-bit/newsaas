/**
 * The land-gap search by city: every place of 25,000+ residents under half of Houston's standard (the comparison on
 * the coverage page), largest first, searched on ArcGIS Online by its own name and state for utility services of all
 * 13 categories. Only services centred within 0.25° of the place's Census centre are kept, so a namesake elsewhere
 * is never taken. Links only; they go through scan-us-utilities.mts like every other find.
 *   npx tsx scripts/find-city-candidates.mts <folder>     resumes from <folder>/city-search.jsonl; writes <folder>/city-cands.json
 */
import fs from 'node:fs';
import { fetchJson } from '../api/_lib/publicGis.js';
import { GAP_TERMS, localServices } from '../api/_lib/engine/gaps.js';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { PLACES } from '../api/_lib/usCoverage.data.js';
import { BENCHMARK_ID, FIPS, vsBenchmark } from '../api/_lib/usCoverage.js';
import { US_STATES } from '../api/_lib/engine/states.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';

type J = Record<string, any>; // publisher JSON
const dir = process.argv[2];
const log = `${dir}/city-search.jsonl`;
const read = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as J) : []);
const done = new Set(read().map((r) => r.id));
const service = (u: string) => u.toLowerCase().replace(/\/$/, '').replace(/\/\d+$/, '');
const known = new Set([...US_ROWS.map((r) => service(r[1])), ...SOURCES.flatMap((s) => s.layers.map((l) => service(l.url ?? '')))]);
const states = new Map(US_STATES.map((s) => [s.abbr, s.name]));
const bench = PLACES.find((r) => r[0] === BENCHMARK_ID)!;
const list = PLACES.filter((r) => r[2] >= 25_000 && r[0] !== BENCHMARK_ID && (vsBenchmark(r[3], r[2], bench) ?? 0) < 0.5 && !done.has(r[0])).sort((a, b) => b[2] - a[2]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// "Indianapolis city (balance)", "Nashville-Davidson metropolitan government (balance)", "Louisville/Jefferson County
// metro government (balance)": the part before the kind of government, then the first name of a joined one.
const bare = (name: string) => { const joined = / government|\(balance\)/.test(name); const s = name.replace(/ \(balance\)$/i, '').replace(/ (city|town|village|borough|municipality|CDP|city and borough|(consolidated|metropolitan|metro|unified) government|urban county)$/i, '').replace(/^Urban (?=Honolulu)/, '').replace(/"/g, '').trim(); return joined ? s.split(/[-/]/)[0] : s; };
async function centre(geoid: string): Promise<[number, number] | null> {
  for (const layer of [4, 5]) {
    const j = await fetchJson(`https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/${layer}/query?${new URLSearchParams({ where: `GEOID='${geoid}'`, outFields: 'CENTLAT,CENTLON', returnGeometry: 'false', f: 'json' })}`, {}, 1_000_000, 30_000, 2).catch(() => null) as J | null;
    const a = j?.features?.[0]?.attributes; if (a) return [Number(a.CENTLON), Number(a.CENTLAT)];
  }
  return null;
}
console.log('places left', list.length);
let n = 0, hold = 0;
await Promise.all(Array.from({ length: 2 }, async () => {
  for (let p = list.shift(); p; p = list.shift()) {
    const abbr = FIPS[p[0].slice(0, 2)] ?? '', items: J[] = []; let total = 0;
    try {
      const c = await centre(p[0]); if (!c) throw new Error('no Census centre');
      const near = (e: number[][]) => Math.abs((e[0][0] + e[1][0]) / 2 - c[0]) <= 0.25 && Math.abs((e[0][1] + e[1][1]) / 2 - c[1]) <= 0.25;
      for (let start = 1; start > 0 && start <= 201;) {
        while (Date.now() < hold) await sleep(2000);
        const q = `("${bare(p[1])}") AND ("${states.get(abbr) ?? abbr}" OR ${abbr}) AND ${GAP_TERMS}`;
        const d = await fetchJson(`https://www.arcgis.com/sharing/rest/search?${new URLSearchParams({ q, num: '100', start: String(start), f: 'json' })}`, {}, 12_000_000, 40_000, 3) as J;
        if (/too many requests/i.test(d.error?.message ?? '')) { hold = Date.now() + 90_000; continue; }
        if (!Array.isArray(d.results)) throw new Error(d.error?.message ?? 'no results');
        total = d.total; start = d.nextStart;
        const local = (d.results as J[]).filter((r) => r.extent?.length && near(r.extent));
        for (const s of localServices(local, known)) { const r = local.find((x) => String(x.url ?? '').replace(/^http:/, 'https:').replace(/\/$/, '') === s.url)!; items.push({ url: s.url, id: r.id, title: r.title, owner: r.owner, orgId: r.orgId ?? null, licenseInfo: String(r.licenseInfo ?? '').slice(0, 300), place: p[0] }); }
        await sleep(300);
      }
      fs.appendFileSync(log, `${JSON.stringify({ id: p[0], name: p[1], total, items })}\n`);
    } catch (e) { console.log('failed', p[0], p[1], (e as Error).message); }
    if (++n % 100 === 0) console.log(n, new Date().toISOString());
  }
}));
const cands = new Map<string, J>();
for (const r of read()) for (const i of r.items as J[]) if (!known.has(service(i.url))) cands.set(service(i.url), { ...i, source: 'city gap search' });
fs.writeFileSync(`${dir}/city-cands.json`, JSON.stringify([...cands.values()]));
console.log('done; candidates', cands.size);
process.exit(0);
