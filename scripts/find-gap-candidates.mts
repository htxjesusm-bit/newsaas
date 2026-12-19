/**
 * The background land-gap search (api/_lib/engine/gaps.ts), run from a work folder so its finds can go straight
 * through scan-us-utilities.mts and build-us-catalog.mts instead of waiting for review one by one.
 *   npx tsx scripts/find-gap-candidates.mts <folder>
 * Resumes from <folder>/gap-search.jsonl; writes <folder>/gap-cands.json. Links only.
 */
import fs from 'node:fs';
import { fetchJson } from '../api/_lib/publicGis.js';
import { gapCounties, gapQuery, localServices } from '../api/_lib/engine/gaps.js';
import { shortAreas } from '../api/_lib/neighborhoods.js';
import { GRID } from '../api/_lib/usGrid.data.js';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { COUNTIES } from '../api/_lib/usCoverage.data.js';
import { FIPS } from '../api/_lib/usCoverage.js';
import { US_STATES } from '../api/_lib/engine/states.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';

type J = Record<string, any>; // publisher JSON
const dir = process.argv[2];
const log = `${dir}/gap-search.jsonl`;
const read = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as J) : []);
const done = new Set(read().map((r) => r.id));
const service = (u: string) => u.toLowerCase().replace(/\/$/, '').replace(/\/\d+$/, '');
const known = new Set([...US_ROWS.map((r) => service(r[1])), ...SOURCES.flatMap((s) => s.layers.map((l) => service(l.url ?? '')))]);
const names = new Map(COUNTIES.map((c) => [c[0], c[1]])), states = new Map(US_STATES.map((s) => [s.abbr, s.name]));
const list = gapCounties(GRID as never, shortAreas()).filter((c) => !done.has(c.id));
const inside = (e: number[][], b: number[]) => { const x = (e[0][0] + e[1][0]) / 2, y = (e[0][1] + e[1][1]) / 2; return x >= b[0] - 0.2 && x <= b[2] + 0.2 && y >= b[1] - 0.2 && y <= b[3] + 0.2; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
console.log('counties left', list.length);
let n = 0, hold = 0;
await Promise.all(Array.from({ length: 2 }, async () => {
  for (let c = list.shift(); c; c = list.shift()) {
    const abbr = FIPS[c.id.slice(0, 2)] ?? '', items: J[] = []; let total = 0;
    try {
      for (let start = 1; start > 0 && start <= 201;) {
        while (Date.now() < hold) await sleep(2000);
        const d = await fetchJson(`https://www.arcgis.com/sharing/rest/search?${new URLSearchParams({ q: gapQuery(names.get(c.id) ?? c.id, states.get(abbr) ?? abbr, abbr), num: '100', start: String(start), f: 'json' })}`, {}, 12_000_000, 40_000, 3) as J;
        if (/too many requests/i.test(d.error?.message ?? '')) { hold = Date.now() + 90_000; continue; }
        if (!Array.isArray(d.results)) throw new Error(d.error?.message ?? 'no results');
        total = d.total; start = d.nextStart;
        const local = (d.results as J[]).filter((r) => r.extent?.length && inside(r.extent, c.bbox));
        for (const s of localServices(local, known)) { const r = local.find((x) => String(x.url ?? '').replace(/^http:/, 'https:').replace(/\/$/, '') === s.url)!; items.push({ url: s.url, id: r.id, title: r.title, owner: r.owner, orgId: r.orgId ?? null, licenseInfo: String(r.licenseInfo ?? '').slice(0, 2000), snippet: String(r.snippet ?? '').slice(0, 300) }); }
        await sleep(300);
      }
      fs.appendFileSync(log, `${JSON.stringify({ id: c.id, total, items })}\n`);
    } catch (e) { console.log('failed', c.id, (e as Error).message); }
    if (++n % 200 === 0) console.log(n, new Date().toISOString());
  }
}));
const cands = new Map<string, J>();
for (const r of read()) for (const i of r.items as J[]) if (!known.has(service(i.url))) cands.set(service(i.url), { ...i, source: 'land gap search' });
fs.writeFileSync(`${dir}/gap-cands.json`, JSON.stringify([...cands.values()]));
console.log('done; candidates', cands.size);
