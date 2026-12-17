/**
 * Public ArcGIS servers run by US governments, from the official .gov domain list (github.com/cisagov/dotgov-data,
 * current-full.csv). Only host names that exist in DNS are asked, once per usual address, for their public directory.
 * Folders that need a sign-in are left alone. An open server is not the same as a published one: a service is kept only
 * when a public ArcGIS Online item points to it, or its own name says it is for the public, and never when its name says
 * it is a staff tool. The rest is counted, not used. Saves candidates for scan-us-utilities.mts.
 *   npx tsx scripts/find-gov-servers.mts <current-full.csv> <candidates.json>
 */
import { Resolver } from 'node:dns/promises';
import fs from 'node:fs';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';

const NAMES = ['gis', 'maps', 'gisweb', 'arcgis', 'gismaps', 'gisportal', 'portal', 'geo', 'map', 'webgis', 'gisserver', 'maps2', 'gis2', 'webmaps', 'geoweb'];
const PATHS = ['/arcgis/rest/services', '/server/rest/services'];
const UTILITY = /water|sewer|storm|drain|culvert|hydrant|manhole|utilit|pipe|sanitary|infrastructure|public.?works|dpw|dpu|electric|\bgas\b|engineering|asset|operational/i;
const NOT = /water(shed|bod|ways?|fowl)|flood|quality|aquifer|secure|internal|private|_test|test_|editing|survey123|geocode|locator|printing/i;
const PUBLIC_NAME = /public(?!.?(works|util|safety|affair))|(^|[^a-z])hub([^a-z]|$)|agol|open_?data|external|\/internet\//i;
const STAFF_NAME = /edit|itpipes|cityworks|vueworks|accela|customer|prediction|probable|review|checks?([^a-z]|$)|risk|test|reference|_dev|staging/i;
type J = Record<string, any>;
const [csv, out] = process.argv.slice(2);
const listed = new Set(US_ROWS.map((r) => new URL(r[1]).hostname.toLowerCase()));
const domains = fs.readFileSync(csv, 'utf8').split('\n').slice(1).map((l) => l.split(',')).filter((c) => /^(City|County|State|Special|Tribal|Interstate)/.test(c[1] ?? '')).map((c) => ({ d: c[0].toLowerCase(), who: c[2].replace(/"/g, ''), st: c.find((x) => /^[A-Z]{2}$/.test(x)) ?? '' }));
const pool = async <T,>(items: T[], n: number, f: (x: T) => Promise<void>) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await f(items[i++]); })); };

const dns = new Resolver({ timeout: 3000, tries: 2 });
const ip = (h: string) => dns.resolve4(h).then((a) => a[0] ?? '').catch(() => '');
const hosts: { h: string; who: string; st: string }[] = [];
await pool(domains, 60, async ({ d, who, st }) => {
  // A domain that answers for any name at all says nothing about a map server.
  const any = await ip(`zz-no-such-host.${d}`);
  for (const n of NAMES) { const h = `${n}.${d}`; if (listed.has(h)) continue; const a = await ip(h); if (a && a !== any) hosts.push({ h, who, st }); }
});
console.log(domains.length, 'domains', hosts.length, 'map host names not listed yet');

const get = (u: string) => fetch(u, { signal: AbortSignal.timeout(12_000), headers: { 'User-Agent': 'gis-coverage-audit/1.0' } }).then((r) => r.json() as Promise<J>).catch(() => null);
const found: J[] = []; const open: string[] = [];
await pool(hosts, 40, async ({ h, who, st }) => {
  for (const p of PATHS) {
    const base = `https://${h}${p}`, root = await get(`${base}?f=json`);
    if (!root || root.error || !Array.isArray(root.services)) continue;
    open.push(base);
    const services: J[] = [...root.services];
    for (const f of (root.folders ?? []).filter((x: string) => !NOT.test(x) && !/^(system|utilities)$/i.test(x) || /^utilities$/i.test(x)).slice(0, 40)) services.push(...(((await get(`${base}/${encodeURIComponent(f)}?f=json`))?.services ?? []) as J[]));
    const names = new Map<string, string>();
    for (const s of services) if (/^(Map|Feature)Server$/.test(s.type) && UTILITY.test(s.name) && !NOT.test(s.name) && !(names.get(s.name) === 'FeatureServer')) names.set(s.name, s.type);
    for (const [name, type] of names) found.push({ url: `${base}/${name}/${type}`, id: '', title: name.split('/').at(-1)!.replace(/_/g, ' '), owner: who, orgId: null, state: st, licenseInfo: '', snippet: '', source: who });
    break;
  }
});
// Addresses of every public ArcGIS Online item on one server, without the layer number.
const baseOf = (u: string) => u.toLowerCase().split('://')[1].split('?')[0].replace(/%20/g, ' ').split(/\/(?:map|feature)server/)[0];
async function listedOn(host: string) {
  const bases = new Set<string>();
  for (let start = 1; start > 0 && start < 1500;) {
    const d = await get(`https://www.arcgis.com/sharing/rest/search?${new URLSearchParams({ q: `(url:https\\:\\/\\/${host}* OR url:http\\:\\/\\/${host}*)`, num: '100', start: String(start), f: 'json' })}`);
    for (const x of d?.results ?? []) if (x.url) bases.add(baseOf(x.url));
    start = d?.nextStart ?? -1;
  }
  return bases;
}
const listing = new Map<string, Set<string>>();
await pool([...new Set(found.map((f) => new URL(f.url).hostname))], 12, async (h) => { listing.set(h, await listedOn(h)); });
const used = found.filter((f) => { const path = new URL(f.url).pathname; return !STAFF_NAME.test(path) && (PUBLIC_NAME.test(path) || listing.get(new URL(f.url).hostname)!.has(baseOf(f.url))); });
fs.writeFileSync(out, JSON.stringify(used));
fs.writeFileSync(out.replace(/\.json$/, '.hosts.json'), JSON.stringify(open));
console.log(open.length, 'public servers', found.length, 'utility services,', used.length, 'of them published');
process.exit(0);
