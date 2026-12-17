/**
 * Candidate services named for a whole state or region (rural water files, state water plans, highway drainage), which
 * a search by county or city misses. Saves addresses only; scan-us-utilities.mts then checks each one.
 *   npx tsx scripts/find-state-candidates.mts <candidates.json>
 */
import fs from 'node:fs';
import { US_STATES } from '../api/_lib/engine/states.js';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';

const WHAT = ['water lines', 'water mains', 'rural water', 'water distribution', 'sewer lines', 'sewer mains', 'sanitary sewer', 'wastewater lines', 'storm sewer', 'storm drain', 'stormwater pipes', 'culverts', 'hydrants', 'utility lines', 'pipelines'];
const TITLE = /water|sewer|storm|drain|culvert|hydrant|manhole|utilit|pipe|sanitary|rws|wris|infrastructure|main|gravity|electric|gas/i;
const NOT = /water(shed|bod|ways?|fowl)|flood|quality|well|aquifer|parcel|zoning|survey123|_form\b|impair|wetland|fish|lake|boundar|planning (area|unit)/i;
const base = (u: string) => u.replace(/\/\d+\/?$/, '').replace(/\/+$/, '');
const listed = new Set(US_ROWS.map((r) => base(r[1]).toLowerCase()));
const found = new Map<string, object>();
const jobs = US_STATES.flatMap((s) => WHAT.map((w) => `"${s.name}" ${w}`));
async function ask(q: string) {
  for (const type of ['Feature Service', 'Map Service']) {
    const u = `https://www.arcgis.com/sharing/rest/search?${new URLSearchParams({ q: `${q} type:"${type}"`, num: '100', f: 'json' })}`;
    const d = await fetch(u, { signal: AbortSignal.timeout(30_000) }).then((r) => r.json()).catch(() => ({})) as { results?: Record<string, string | null>[] };
    for (const r of d.results ?? []) {
      if (!r.url || !/^https:\/\//i.test(r.url) || !TITLE.test(r.title ?? '') || NOT.test(r.title ?? '')) continue;
      const url = base(r.url);
      if (listed.has(url.toLowerCase()) || found.has(url.toLowerCase())) continue;
      found.set(url.toLowerCase(), { url, id: r.id, title: r.title, owner: r.owner, orgId: r.orgId ?? null, licenseInfo: r.licenseInfo ?? '', snippet: r.snippet ?? '', source: r.accessInformation ?? '' });
    }
  }
}
let i = 0;
await Promise.all(Array.from({ length: 8 }, async () => { while (i < jobs.length) await ask(jobs[i++]); }));
fs.writeFileSync(process.argv[2], JSON.stringify([...found.values()]));
console.log(jobs.length, 'searches', found.size, 'services not listed yet');
