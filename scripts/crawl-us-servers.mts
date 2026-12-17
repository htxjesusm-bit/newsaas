/**
 * Looks through the public service directories of agency map servers for utility layers the ArcGIS Hub search misses.
 * Only anonymous, openly listed services are read; anything asking for a login is skipped. Output has the same form
 * as scripts/find-us-candidates.mjs, so scan-us-utilities.mts applies the same publisher, terms and content checks.
 *   npx tsx scripts/crawl-us-servers.mts <hosts.json> <already-scanned.jsonl> <candidates.json>
 */
import fs from 'node:fs';
import { assertPublicHost, fetchJson } from '../api/_lib/publicGis.js';
import { NOT_FOR_PUBLIC, officialPublisher } from '../api/_lib/usApproval.js';

type J = Record<string, any>;
const [hostsFile, doneFile, outFile] = process.argv.slice(2);
const { hosts, orgs } = JSON.parse(fs.readFileSync(hostsFile, 'utf8')) as { hosts: [string, string][]; orgs: [string, string][] };
const done = new Set(fs.readFileSync(doneFile, 'utf8').split('\n').filter(Boolean).map((l) => String(JSON.parse(l).svc).toLowerCase().replace(/\/\d+$/, '')));
const get = (u: string) => fetchJson(u, {}, 6_000_000, 20_000, 1) as Promise<J>;
const UTIL = /electric|power_?line|gas_?main|water|catch.?basin|inlet|culvert|sewer|storm|sanit|drain|hydrant|utilit|manhole|wastewater|\bww|\bss_|\bsd_|public.?works|infrastructure|dpw|open.?data|gravity|main/i;
const SKIP = /watershed|waterfront|waterway|water_?bod|flood|test|backup|_old|edit|collector|cityworks|workorder|survey|inspection|domain/i;
const out = new Map<string, J>(); const stats = { servers: 0, noAnswer: 0, notOfficial: 0, locked: 0 };
const push = (url: string, owner: string, orgId: string | null) => { const k = url.toLowerCase(); if (!NOT_FOR_PUBLIC.test(url) && !done.has(k) && !out.has(k)) out.set(k, { url, id: '0', title: decodeURIComponent(url.split('/').slice(-2)[0]).replace(/_/g, ' '), owner, orgId, source: '', licenseInfo: '', snippet: '' }); };

async function server(base: string, owner: string) {
  const host = new URL(base).hostname;
  // The owner of one listed item does not vouch for a server: only the server's own web address does.
  if (!officialPublisher({ host }).official) { stats.notOfficial++; return; }
  try {
    await assertPublicHost(host);
    const root = await get(`${base}?f=json`);
    if (root.error) { stats.locked++; return; }
    stats.servers++;
    const lists: J[] = [root];
    for (const f of ((root.folders ?? []) as string[]).filter((f) => !/^(system|utilities)$/i.test(f) || f === 'Utilities').slice(0, 60)) await get(`${base}/${encodeURIComponent(f)}?f=json`).then((d) => lists.push({ ...d, folder: f })).catch(() => null);
    for (const d of lists) {
      const names = new Set(((d.services ?? []) as J[]).filter((s) => s.type === 'MapServer').map((s) => s.name));
      for (const s of (d.services ?? []) as J[]) {
        if (!/^(MapServer|FeatureServer)$/.test(s.type) || !UTIL.test(s.name) || SKIP.test(s.name)) continue;
        if (s.type === 'FeatureServer' && names.has(s.name)) continue; // the same layers, served twice
        push(`${base}/${s.name}/${s.type}`, owner, null);
      }
    }
  } catch { stats.noAnswer++; }
}
async function org(key: string, owner: string) {
  const [host, id] = key.split('/');
  const p = await get(`https://www.arcgis.com/sharing/rest/portals/${id}?f=json`).catch(() => ({}) as J);
  if ((p.region && p.region !== 'US') || !officialPublisher({ host, orgName: p.name ?? null, account: owner }).official) { stats.notOfficial++; return; }
  try {
    const d = await get(`https://${host}/${id}/arcgis/rest/services?f=json`);
    if (d.error) { stats.locked++; return; }
    stats.servers++;
    for (const s of (d.services ?? []) as J[]) if (s.type === 'FeatureServer' && UTIL.test(s.name) && !SKIP.test(s.name)) push(`https://${host}/${id}/arcgis/rest/services/${s.name}/FeatureServer`, owner, id);
  } catch { stats.noAnswer++; }
}
const jobs = [...hosts.map(([h, o]) => () => server(h, o)), ...orgs.map(([k, o]) => () => org(k, o))];
let i = 0;
await Promise.all(Array.from({ length: 40 }, async () => { while (i < jobs.length) { await jobs[i++](); if (i % 500 === 0) console.log(i, '/', jobs.length, out.size, stats); } }));
fs.writeFileSync(outFile, JSON.stringify([...out.values()]));
console.log('done', jobs.length, 'services to check', out.size, stats);
process.exit(0);
