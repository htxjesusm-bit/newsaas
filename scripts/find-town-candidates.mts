/**
 * Searches ArcGIS Online by name for every US place where the coverage report found no water, sewer or storm record,
 * whatever its size (all 50 states, cities to census-designated places), several names of one state per question.
 *   npx tsx scripts/find-town-candidates.mts <folder>
 * Writes <folder>/town-cands.json for scan-us-utilities.mts and town-orgs.json. Resumes from town-search.jsonl. Links only.
 */
import fs from 'node:fs';
import { US_STATES } from '../api/_lib/engine/states.js';
import { fetchJson } from '../api/_lib/publicGis.js';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { PLACES } from '../api/_lib/usCoverage.data.js';
import { FIPS, levelOf } from '../api/_lib/usCoverage.js';

type J = Record<string, any>;
const dir = process.argv[2], PER = 6;
const WHAT = '(water OR sewer OR storm OR stormwater OR sanitary OR wastewater OR hydrant OR hydrants OR manhole OR culvert OR culverts OR "catch basin" OR drainage OR utilities OR electric OR "gas main") AND (type:"Feature Service" OR type:"Map Service") AND -title:(watershed OR flood OR quality OR wetland OR precipitation OR census)';
const stateName = new Map(US_STATES.map((s) => [s.abbr, s.name]));
const clean = (n: string) => n.replace(/ (city|town|village|borough|municipality|CDP|township|plantation|comunidad|urban county|\(balance\)).*$/i, '').replace(/[^\w .'-]/g, ' ').trim();
const byState = new Map<string, Set<string>>();
for (const p of PLACES) if (levelOf(p[3], p[2]) === 'none' && FIPS[p[0].slice(0, 2)] && p[0].slice(0, 2) !== '72') { const s = p[0].slice(0, 2); (byState.get(s) ?? byState.set(s, new Set()).get(s)!).add(clean(p[1])); }
const jobs: { k: string; q: string }[] = [];
for (const [st, names] of byState) { const l = [...names]; for (let i = 0; i < l.length; i += PER) { const part = l.slice(i, i + PER); const ab = FIPS[st]; jobs.push({ k: `${st}:${part.join('|')}`, q: `(${part.map((n) => `"${n}"`).join(' OR ')}) AND ("${stateName.get(ab)}" OR ${ab}) AND ${WHAT}` }); } }
const log = `${dir}/town-search.jsonl`;
const read = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as J) : []);
const done = new Set(read().map((r) => r.k)), todo = jobs.filter((j) => !done.has(j.k));
console.log([...byState.values()].reduce((n, s) => n + s.size, 0), 'names,', jobs.length, 'questions,', todo.length, 'to ask');
let n = 0, hold = 0; const t0 = Date.now(); const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let j = todo.shift(); j; j = todo.shift()) {
    const items: J[] = [];
    try {
      for (let start = 1; start > 0 && start <= 101;) {
        while (Date.now() < hold) await sleep(1000);
        const d = await fetchJson(`https://www.arcgis.com/sharing/rest/search?${new URLSearchParams({ q: j.q, num: '100', start: String(start), f: 'json' })}`, {}, 12_000_000, 40_000, 3) as J;
        if (/too many requests/i.test(d.error?.message ?? '')) { hold = Date.now() + 60_000; continue; }
        if (!Array.isArray(d.results)) throw new Error(d.error?.message ?? 'no results');
        start = d.nextStart;
        for (const r of d.results as J[]) if (r.url) items.push({ url: String(r.url).replace(/\/$/, ''), id: r.id, title: r.title, owner: r.owner, orgId: r.orgId ?? null, licenseInfo: String(r.licenseInfo ?? '').slice(0, 1500), snippet: String(r.snippet ?? '').slice(0, 200) });
      }
      fs.appendFileSync(log, `${JSON.stringify({ k: j.k, items })}\n`);
    } catch (e) { console.log('failed', j.k.slice(0, 60), (e as Error).message); }
    await sleep(120);
    if (++n % 250 === 0) console.log(n, Math.round((Date.now() - t0) / 1000), 's');
  }
}));
const service = (u: string) => u.toLowerCase().replace(/^http:/, 'https:').replace(/\/\d+$/, '');
const known = new Set(US_ROWS.map((r) => service(r[1])));
const cands = new Map<string, J>(), orgs = new Map<string, string>();
for (const r of read()) for (const i of r.items as J[]) {
  const org = /^https?:\/\/(services[\w-]*\.arcgis\.com)\/(\w+)\//i.exec(i.url);
  if (org) orgs.set(`${org[1]}/${org[2]}`, i.owner);
  if (/\/(FeatureServer|MapServer)(\/\d+)?$/i.test(i.url) && !known.has(service(i.url))) cands.set(service(i.url), { ...i, url: i.url.replace(/^http:/, 'https:'), source: 'town search' });
}
fs.writeFileSync(`${dir}/town-cands.json`, JSON.stringify([...cands.values()]));
fs.writeFileSync(`${dir}/town-orgs.json`, JSON.stringify([...orgs]));
console.log('new services', cands.size, 'organizations', orgs.size, Math.round((Date.now() - t0) / 1000), 's');
