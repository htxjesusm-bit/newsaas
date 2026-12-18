/**
 * The utility-by-utility search (api/_lib/engine/systems.ts), run from a work folder so its finds can go straight
 * through scan-us-utilities.mts and build-us-catalog.mts instead of waiting for review one by one.
 *   npx tsx scripts/find-system-candidates.mts <folder> [min people served, default 1000]
 * Water systems whose mains are missing or below the standard (api/_lib/waterSystems.data.ts), most people first, each
 * searched under its own name and state. Resumes from <folder>/system-search.jsonl; writes <folder>/system-cands.json.
 */
import fs from 'node:fs';
import { fetchJson } from '../api/_lib/publicGis.js';
import { localServices } from '../api/_lib/engine/gaps.js';
import { systemsToSearch } from '../api/_lib/engine/systems.js';
import { systemQuery } from '../api/_lib/waterSystems.js';
import { WS_ROWS } from '../api/_lib/waterSystems.data.js';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { US_STATES } from '../api/_lib/engine/states.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';

type J = Record<string, any>; // publisher JSON
const dir = process.argv[2], minPop = Number(process.argv[3] ?? 1000);
const log = `${dir}/system-search.jsonl`;
const read = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as J) : []);
const done = new Set(read().map((r) => r.id));
const service = (u: string) => u.toLowerCase().replace(/\/$/, '').replace(/\/\d+$/, '');
const known = new Set([...US_ROWS.map((r) => service(r[1])), ...SOURCES.flatMap((s) => s.layers.map((l) => service(l.url ?? '')))]);
const states = new Map(US_STATES.map((s) => [s.abbr, s.name]));
const list = systemsToSearch(WS_ROWS).filter((s) => s[3] >= minPop && !done.has(s[0]));
const inside = (e: number[][], b: number[]) => { const x = (e[0][0] + e[1][0]) / 2, y = (e[0][1] + e[1][1]) / 2; return x >= b[0] - 0.1 && x <= b[2] + 0.1 && y >= b[1] - 0.1 && y <= b[3] + 0.1; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
console.log('systems left', list.length);
let n = 0, hold = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let s = list.shift(); s; s = list.shift()) {
    const q = systemQuery(s[1], states.get(s[2]), s[2]); const items: J[] = []; let total = 0;
    try {
      if (q) for (let start = 1; start > 0 && start <= 101;) {
        while (Date.now() < hold) await sleep(2000);
        const d = await fetchJson(`https://www.arcgis.com/sharing/rest/search?${new URLSearchParams({ q, num: '100', start: String(start), f: 'json' })}`, {}, 12_000_000, 40_000, 3) as J;
        if (/too many requests/i.test(d.error?.message ?? '')) { hold = Date.now() + 90_000; continue; }
        if (!Array.isArray(d.results)) throw new Error(d.error?.message ?? 'no results');
        total = d.total; start = d.nextStart;
        const local = (d.results as J[]).filter((r) => r.extent?.length && inside(r.extent, s[4]));
        for (const x of localServices(local, known)) { const r = local.find((y) => String(y.url ?? '').replace(/^http:/, 'https:').replace(/\/$/, '') === x.url)!; items.push({ url: x.url, id: r.id, title: r.title, owner: r.owner, orgId: r.orgId ?? null, licenseInfo: String(r.licenseInfo ?? '').slice(0, 2000), snippet: String(r.snippet ?? '').slice(0, 300) }); }
        await sleep(300);
      }
      fs.appendFileSync(log, `${JSON.stringify({ id: s[0], name: s[1], st: s[2], q, total, items })}\n`);
    } catch (e) { console.log('failed', s[0], (e as Error).message); }
    if (++n % 200 === 0) console.log(n, new Date().toISOString());
  }
}));
const cands = new Map<string, J>();
for (const r of read()) for (const i of r.items as J[]) if (!known.has(service(i.url))) cands.set(service(i.url), { ...i, source: `water system ${r.id}` });
fs.writeFileSync(`${dir}/system-cands.json`, JSON.stringify([...cands.values()]));
console.log('done; candidates', cands.size);
