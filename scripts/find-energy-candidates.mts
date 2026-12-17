/**
 * Searches ArcGIS Online in every state for the networks that cross empty land as well as towns: electric, gas,
 * pipelines, fiber, conduit, poles, irrigation and rural water. Links only; scan-us-utilities.mts inspects and approves.
 *   npx tsx scripts/find-energy-candidates.mts <folder>      writes <folder>/energy-cands.json; resumes from energy-search.jsonl
 */
import fs from 'node:fs';
import { US_STATES } from '../api/_lib/engine/states.js';
import { fetchJson } from '../api/_lib/publicGis.js';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';

type J = Record<string, any>;
const dir = process.argv[2];
const WHAT = [
  '"power lines" OR powerlines OR "electric lines" OR "electric distribution" OR "primary lines" OR "secondary lines" OR "overhead electric" OR "underground electric" OR transformers',
  '"gas lines" OR "gas mains" OR "gas main" OR "natural gas" OR "gas distribution" OR "gas utility"',
  'pipelines OR pipeline OR flowlines OR "gathering lines"',
  '"fiber optic" OR fiber OR conduit OR conduits OR telecommunications OR handholes OR "communication lines"',
  '"utility poles" OR "power poles" OR "street lights" OR streetlights OR "light poles"',
  '"irrigation pipeline" OR "irrigation lines" OR "irrigation district" OR "rural water" OR "water district" OR "water association" OR "water authority"',
  '"utility lines" OR "underground utilities" OR "electric utility" OR "electric department" OR "public utilities" OR "municipal utilities" OR "utility map"',
  'vaults OR "utility vault" OR "splice closure" OR "splice points" OR "splice case" OR "fiber cabinet" OR "telecom cabinet" OR "traffic cabinet" OR "signal cabinet" OR "pull box" OR "pull boxes" OR "junction box" OR pedestals OR "hand holes"',
  '"duct bank" OR ductbank OR ducts OR "ITS fiber" OR "traffic fiber" OR "signal interconnect" OR "broadband network" OR "fiber network" OR "ITS assets" OR "traffic signal conduit"',
];
const log = `${dir}/energy-search.jsonl`, read = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as J) : []);
const done = new Set(read().map((r) => r.k)), todo = US_STATES.flatMap((s) => WHAT.map((w, i) => ({ k: `${s.abbr}:${i}`, q: `"${s.name}" AND (${w}) AND (type:"Feature Service" OR type:"Map Service") AND access:public` }))).filter((j) => !done.has(j.k));
let hold = 0, n = 0; const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
console.log(todo.length, 'questions');
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let j = todo.shift(); j; j = todo.shift()) {
    const items: J[] = [];
    try {
      for (let start = 1; start > 0 && start <= 901;) {
        while (Date.now() < hold) await sleep(1000);
        const d = await fetchJson(`https://www.arcgis.com/sharing/rest/search?${new URLSearchParams({ q: j.q, num: '100', start: String(start), f: 'json' })}`, {}, 12_000_000, 40_000, 3) as J;
        if (/too many requests/i.test(d.error?.message ?? '')) { hold = Date.now() + 60_000; continue; }
        if (!Array.isArray(d.results)) throw new Error(d.error?.message ?? 'no results');
        start = d.nextStart;
        for (const r of d.results as J[]) if (r.url) items.push({ url: String(r.url).replace(/\/$/, ''), id: r.id, title: r.title, owner: r.owner, orgId: r.orgId ?? null, licenseInfo: String(r.licenseInfo ?? '').slice(0, 1500), snippet: String(r.snippet ?? '').slice(0, 300), extent: r.extent });
      }
      fs.appendFileSync(log, `${JSON.stringify({ k: j.k, items })}\n`);
    } catch (e) { console.log('failed', j.k, (e as Error).message); }
    if (++n % 50 === 0) console.log(n);
  }
}));
const service = (u: string) => u.toLowerCase().replace(/^http:/, 'https:').replace(/\/\d+$/, ''), known = new Set(US_ROWS.map((r) => service(r[1]))), cands = new Map<string, J>();
for (const r of read()) for (const i of r.items as J[]) if (/\/(FeatureServer|MapServer)(\/\d+)?$/i.test(i.url) && !known.has(service(i.url))) cands.set(service(i.url), { ...i, url: i.url.replace(/^http:/, 'https:'), source: 'energy search' });
fs.writeFileSync(`${dir}/energy-cands.json`, JSON.stringify([...cands.values()]));
console.log('new services', cands.size);
