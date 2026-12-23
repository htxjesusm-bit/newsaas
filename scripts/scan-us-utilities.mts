/**
 * Nationwide scan of public utility layers, step 2 of 2 (step 1 lists candidate services from the ArcGIS Hub catalog).
 * For each candidate: confirm the publisher is a public agency, read its terms, inspect every utility layer, measure
 * its real area, and load one real map tile through the same code the map uses. Saves links and facts only: no pipes.
 *
 *   npx tsx scripts/scan-us-utilities.mts <candidates.json> <results.json> [0/4]
 *
 * Results are appended to <results.json>.jsonl, so an interrupted scan resumes where it stopped.
 * --only=<urls.json> reads just these layers of the services (to read again what an earlier scan could not).
 */
import fs from 'node:fs';
import { assertPublicHost, fetchJson, parseLayerUrl } from '../api/_lib/publicGis.js';
import { classifyLayer, layerTile } from '../api/_lib/gisFetch.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { inspectLayer, layerIdFor } from '../api/_lib/engine/discovery.js';
import { statesIn } from '../api/_lib/engine/states.js';
import { areaOfRecords } from '../api/_lib/engine/strays.js';
import { decide, officialPublisher, termsOf, SENSITIVE, TEST_HOST, NOT_FOR_PUBLIC } from '../api/_lib/usApproval.js';

interface Cand { url: string; id: string; title: string; owner: string; orgId: string | null; source: string; licenseInfo: string; snippet: string }
const [inFile, outFile, shard] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
// Optional third argument "0/4": this run takes one quarter of the publishers, so four runs work side by side while each
// publisher is still asked by one run only.
const [part, parts] = (shard ?? '0/1').split('/').map(Number);
const hash = (t: string) => [...t].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
const mine = (u: string) => { try { const x = new URL(u); return hash(/^services[\w-]*\.arcgis\.com$/i.test(x.hostname) ? x.pathname.split('/')[1] : x.hostname) % parts === part; } catch { return false; } };
const assets = process.argv.includes('--assets');
const onlyFile = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const only = onlyFile ? new Set((JSON.parse(fs.readFileSync(onlyFile, 'utf8')) as string[]).map((u) => u.toLowerCase())) : null;
// Web maps often list dozens of unrelated basemaps and property/administrative layers.
const utility = /sew|wastewater|storm|lateral|main(?!e)|hydrant|telecom|cable|telco|circuit|wire|tuberi|alcantar|acueduct|potable|recolecc|agua|irrig|conduit|ductbank|interconnect|splice|transform|pipe|wtr|water|valve|hydro|drain|sanit|collec|light|broadband|manhole|handhole|pull.?box|poles?|pedestal|pwr|voltage|kilo.?volt|overhead|underground|electr|transmission|distribution|feeder|natural.?gas|gas(?!tro)|fiber|fibra|fibre|power|utility|utilit|lcrr?|service.?line|lsl|cso|culvert|infra|luminaire|alumbrado|outfall|catch.?basin|public.?works|\b(ms4|its|ss|ww|sw|sd|wm|wq|oh|ug|sli|lcr|el|ftth|fttp|kv|easements?)\b/i;
const cands = (JSON.parse(fs.readFileSync(inFile, 'utf8')) as Cand[]).filter((c) => mine(c.url) &&
  (!assets || utility.test(`${c.title} ${c.url.split('/services/').pop()} ${c.source === 'web map' ? '' : c.snippet}`.replaceAll('_', ' '))));
const log = `${outFile}${parts > 1 ? `.${part}` : ''}.jsonl`;
const seen = new Set(fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => (JSON.parse(l) as { svc: string }).svc) : []);
const curated = new Set(SOURCES.flatMap((s) => s.layers.map((l) => (l.url ?? '').toLowerCase())));
const NETWORK = /water ?(main|line|dist|system|util|net)|wtr|storm ?(water)? ?(sys|sewer|drain|net|util|infra)|sewer|sanitary|drainage|culvert|utilit/i;
type J = Record<string, any>; // publisher JSON, checked field by field
const get = (u: string, bytes = 4_000_000, ms = 20_000) => fetchJson(u, {}, bytes, ms, 1) as Promise<J>;

const orgs = new Map<string, Promise<J | null>>();
const orgOf = (id: string) => { if (!orgs.has(id)) orgs.set(id, get(`https://www.arcgis.com/sharing/rest/portals/${id}?f=json`).then((o) => (o.error ? null : { name: o.name, region: o.region })).catch(() => null)); return orgs.get(id)!; };

// At most 3 services at a time on one publisher's own server (12 on Esri's shared hosting).
const busy = new Map<string, number>();
async function onHost<T>(host: string, fn: () => Promise<T>): Promise<T> {
  while ((busy.get(host) ?? 0) >= (/\.arcgis\.com$/i.test(host) ? 12 : 3)) await new Promise((r) => setTimeout(r, 150));
  busy.set(host, (busy.get(host) ?? 0) + 1);
  try { return await fn(); } finally { busy.set(host, busy.get(host)! - 1); }
}

async function scan(c: Cand): Promise<{ why: string; layers: J[] }> {
  const target = parseLayerUrl(/\/\d+$/.test(c.url) ? c.url : c.url + '/0');
  const host = target.hostname;
  if (/[?#]/.test(c.url) || !host.includes('.') || TEST_HOST.test(host) || NOT_FOR_PUBLIC.test(decodeURIComponent(c.url)) ||
    SENSITIVE.test(c.title) || /\b(internal|interoffice|employee|staff|confidential|private use|training|demo|practice|sample data|class project)\b/i.test(c.title.replaceAll('_', ' '))) return { why: 'not a public dataset', layers: [] };
  if (termsOf(c.licenseInfo).state === 'restricted') return { why: 'restricted terms', layers: [] };
  if (/\.(ca|mx|au|nz|uk|ie|za|in|br|co\.[a-z]{2})$/i.test(host)) return { why: 'outside the US', layers: [] };
  // Hosted services carry their organization's id in the address, so most copies are ruled out with one cached lookup.
  const hosted = /^services[\w-]*\.arcgis\.com$/i.test(host) ? new URL(c.url).pathname.split('/')[1] : null;
  const rule = (org: J | null) => {
    if (org?.region && org.region !== 'US' && org.region !== 'WO') return 'outside the US';
    return officialPublisher({ host, orgName: org?.name ?? null, account: c.owner, orgId: hosted }).official ? null : 'publisher not shown to be official';
  };
  let orgId = hosted ?? c.orgId;
  let org = orgId ? await orgOf(orgId) : null;
  if (hosted) { const no = rule(org); if (no) return { why: no, layers: [] }; }
  let item: J = c.id === '0' ? {} : await get(`https://www.arcgis.com/sharing/rest/content/items/${c.id.split('_')[0]}?f=json`).catch(() => ({}) as J);
  if (c.id !== '0' && item.access !== 'public') return { why: 'listing not public', layers: [] };
  if (!orgId && item.orgId) { orgId = item.orgId as string; org = await orgOf(orgId); }
  const no = rule(org); if (no) return { why: no, layers: [] };
  const publisher = { host, orgName: org?.name ?? null, account: c.owner, orgId: hosted };
  await assertPublicHost(host);
  return onHost(host, async () => {
    const svc = await get(`${c.url}?f=json`);
    if (svc.error) return { why: [498, 499, 401, 403].includes(Number(svc.error.code)) ? 'login required' : 'service error', layers: [] };
    // Found in a server's directory rather than the catalog: its listing holds the terms. A hosted service whose
    // listing is not public was not meant to be found, so it is left out.
    if (c.id === '0' && svc.serviceItemId) item = await get(`https://www.arcgis.com/sharing/rest/content/items/${svc.serviceItemId}?f=json`).catch(() => ({ error: true }) as J);
    if (c.id === '0' && hosted && (!item.id || item.access !== 'public')) return { why: 'listing not public', layers: [] };
    const one = /\/\d+$/.test(c.url);
    // The groups a layer sits in say what it is: "Mains" inside "Water" is a water main.
    const up = new Map<number, J>((svc.layers ?? []).map((l: J) => [l.id, l]));
    const groups = (l: J): string => { const p = up.get(l.parentLayerId ?? -1); return p ? `${groups(p)}${p.name} / ` : ''; };
    const list: { url: string; name: string; about: string }[] = one ? [{ url: c.url, name: svc.name ?? c.title, about: c.title }]
      : (svc.layers ?? []).filter((l: J) => !/Polygon|MultiPatch/i.test(l.geometryType ?? '') && l.type !== 'Group Layer' && !l.subLayerIds?.length).map((l: J) => ({ url: `${c.url}/${l.id}`, name: String(l.name), about: `${groups(l)}${c.title}` }));
    const itemTerms = [c.licenseInfo, item.licenseInfo, svc.copyrightText, svc.serviceDescription, svc.description];
    if (termsOf(...itemTerms).state === 'restricted') return { why: 'restricted terms', layers: [] };
    const layers: J[] = [];
    // A layer whose name alone explains nothing is still read when its group or service speaks of a network: its columns may.
    for (const l of list.filter((x) => one || classifyLayer(x.name, x.about, 'line') || classifyLayer(x.name, x.about, 'point') || NETWORK.test(`${x.about} ${x.name}`)).slice(0, 400)) {
      if (curated.has(l.url.toLowerCase()) || (only && !only.has(l.url.toLowerCase()))) continue;
      if (SENSITIVE.test(`${l.about.split(' / ').slice(0, -1).map((g) => `${g} / `).join('')}${l.name}`)) { layers.push({ url: l.url, drop: 'names sensitive customers or a plant interior' }); continue; }
      try {
        const i = await inspectLayer(l.url, l.about);
        if (i.decision !== 'catalogued') { layers.push({ url: l.url, drop: i.reason.slice(0, 120) }); continue; }
        // A busy server that did not count in time is asked once more, with patience.
        i.count ??= await get(`${l.url}/query?where=1%3D1&returnCountOnly=true&f=json`, 100_000, 45_000).then((r) => (typeof r.count === 'number' ? r.count : null)).catch(() => null);
        const t = termsOf(...itemTerms, i.copyright);
        const d = decide({ publisher, terms: t.state, title: i.title, service: l.about, hasAssetFields: !!i.fieldEvidence?.length, records: i.count ?? null, noun: i.noun });
        if (!d.review) { layers.push({ url: l.url, drop: d.reason, quote: t.quote }); continue; }
        // The stated area is often the whole world: ask the server for the records' real area when it looks wrong.
        let e = i.extent ?? null;
        if (!e || e[2] - e[0] > 2 || e[3] - e[1] > 2) {
          const r = await get(`${l.url}/query?${new URLSearchParams({ where: '1=1', returnExtentOnly: 'true', outSR: '4326', f: 'json' })}`).catch(() => null);
          const x = r?.extent; if (x && [x.xmin, x.ymin, x.xmax, x.ymax].every(Number.isFinite)) e = [x.xmin, x.ymin, x.xmax, x.ymax];
        }
        if (!e?.every(Number.isFinite)) e = null;
        // One real record, then the map tile holding it, through the map's own code.
        // Every column is asked for: many servers answer an empty list with an error, which until 2026-12-23 was read as
        // "records outside the US" and kept 2,300 layers out (Beaverton, Bellevue, Denton). Misplaced records (0,0 or
        // another continent) are passed over: they say nothing about where the network is.
        const inUs = (q: number[]) => statesIn([q[0], q[1], q[0] + 1e-6, q[1] + 1e-6]).length > 0;
        const rows = (q: Record<string, string>) => get(`${l.url}/query?${new URLSearchParams({ where: '1=1', outFields: '*', returnGeometry: 'true', outSR: '4326', f: 'json', ...q })}`);
        const some = async (near: Record<string, string>) => {
          let d = await rows({ resultRecordCount: '25', ...near });
          if (/pagination/i.test(d.error?.message ?? '')) { // older servers cannot page: 25 records by their numbers
            const ids = ((await get(`${l.url}/query?${new URLSearchParams({ where: '1=1', returnIdsOnly: 'true', f: 'json', ...near })}`, 12_000_000)).objectIds ?? []) as number[];
            d = ids.length ? await rows({ objectIds: ids.slice(0, 25).join(',') }) : {};
          }
          return ((d.features ?? []) as J[]).map((f: J) => f.geometry?.paths?.[0]?.[0] ?? f.geometry?.points?.[0] ?? (f.geometry && [f.geometry.x, f.geometry.y]))
            .filter((p: unknown) => Array.isArray(p) && p.every(Number.isFinite) && inUs(p as number[])) as number[][];
        };
        let pts = await some({});
        if (!pts.length) pts = await some({ geometry: '-179,13,-64,72', geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects' });
        const p = pts[Math.floor(pts.length / 2)];
        if (!p) { layers.push({ url: l.url, drop: 'records outside the US' }); continue; }
        e = await areaOfRecords({ url: l.url, count: i.count ?? 0, stated: e, sample: pts, get });
        if (!e) { layers.push({ url: l.url, drop: 'area unknown' }); continue; }
        const z = 16, n = 2 ** z, x = Math.floor(((p[0] + 180) / 360) * n), rad = (p[1] * Math.PI) / 180, y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
        const t0 = Date.now();
        const tile = await layerTile({ id: i.layerId, layer: i.category as never, noun: i.noun!, adapter: 'arcgis', url: l.url, coverage: [-180, -85, 180, 85] }, 'discovered', z, x, y, null);
        if (tile.error || !tile.records.length) { layers.push({ url: l.url, drop: `map tile did not load: ${tile.error ?? 'empty'}` }); continue; }
        layers.push({ id: layerIdFor(l.url), url: l.url, title: i.title, service: l.about, ...(d.dated ? { dated: true } : {}), owner: org?.name || item.accessInformation || c.owner, layer: i.category, noun: i.noun, geometry: i.geometry, n: i.count, crs: i.crs, lastEdit: i.lastEdit, copyright: i.copyright,
          extent: e.map((v, j) => (j < 2 ? Math.floor(v * 1000) : Math.ceil(v * 1000)) / 1000), at: [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4], review: d.review, why: d.reason, terms: t.quote, sample: i.sample, pipes: i.pipes, ms: Date.now() - t0, tileRecords: tile.records.length });
      } catch (err) { layers.push({ url: l.url, drop: `error: ${String(err instanceof Error ? err.message : err).slice(0, 100)}` }); }
    }
    return { why: 'inspected', layers };
  });
}

// Publishers are interleaved so one large server does not hold every worker.
const byHost = new Map<string, Cand[]>();
for (const c of cands) if (!seen.has(c.url)) { const h = new URL(c.url).hostname; byHost.set(h, [...(byHost.get(h) ?? []), c]); }
const queue: Cand[] = []; for (let more = true; more;) { more = false; for (const l of byHost.values()) { const c = l.shift(); if (c) { queue.push(c); more = true; } } }
let i = 0, ok = 0; const t0 = Date.now();
await Promise.all(Array.from({ length: 48 }, async () => {
  while (i < queue.length) {
    const c = queue[i++];
    const r = await Promise.race([scan(c).catch((e) => ({ why: `error: ${String(e instanceof Error ? e.message : e).slice(0, 100)}`, layers: [] as J[] })), new Promise<{ why: string; layers: J[] }>((res) => setTimeout(() => res({ why: 'too slow', layers: [] }), 240_000))]);
    ok += r.layers.filter((l) => l.review).length;
    fs.appendFileSync(log, `${JSON.stringify({ svc: c.url, ...r })}\n`);
    if (i % 250 === 0) console.log(`${i}/${queue.length} services, ${ok} layers kept, ${Math.round((Date.now() - t0) / 1000)} s`);
  }
}));
console.log(`done: ${queue.length} services, ${ok} layers kept, ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(0);
