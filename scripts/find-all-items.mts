/**
 * Every public utility item on ArcGIS Online, listed once, instead of searched place by place: the whole catalog is cut
 * into creation-date windows small enough to be read to the end. Web maps are read too: a city often shows its mains in
 * a public map whose services it never listed on their own.
 *   npx tsx scripts/find-all-items.mts <folder> items          Web Map, Feature Service and Map Service items → items.jsonl
 *   npx tsx scripts/find-all-items.mts <folder> again          second look, another way: services whose title says nothing but whose
 *                                                              tags or description name a utility → items-again.jsonl
 *   npx tsx scripts/find-all-items.mts <folder> maps [k/n]     services inside those web maps → map-layers[.k].jsonl
 *   npx tsx scripts/find-all-items.mts <folder> build          → all-items-cands.json, again-cands.json, for scan-us-utilities.mts
 *   Use a separate work folder and --assets on items, maps and build for network names without water/sewer keywords.
 *   --previous=<work folder> skips maps already read and services already inspected there.
 * Links only, each step resumable. Only public items are listed, and only what a public map shows everyone is read.
 */
import fs from 'node:fs';
import { fetchJson } from '../api/_lib/publicGis.js';
import { US_ROWS } from '../api/_lib/usCatalog.data.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { statesIn } from '../api/_lib/engine/states.js';

type J = Record<string, any>; // publisher JSON, checked field by field
const [dir, what, shard] = process.argv.slice(2);
const assets = process.argv.includes('--assets');
const previous = process.argv.find((s) => s.startsWith('--previous='))?.slice(11);
fs.mkdirSync(dir, { recursive: true });
const SEARCH = 'https://www.arcgis.com/sharing/rest/search';
/** Title words. Wildcards catch names joined by the publisher: WaterMains_2021, StormDrainage. */
export const TERMS = '(water OR water* OR sewer* OR sanitary OR storm* OR hydrant* OR utility OR utilities OR utilit* OR culvert* OR drainage OR drain* OR inlet* OR "catch basin" OR catchbasin* OR manhole* OR infrastructure OR "public works" OR potable OR wastewater OR outfall* OR ms4)';
const TYPES = ['Web Map', 'Feature Service', 'Map Service'];
// A municipal electric, phone or gas network often has no "utility" anywhere in its title. A state name is
// frequently absent too. Look across the whole country, and include public maps that link anonymous services.
const NETWORK_NAMES = [
  'electric*', 'powerline*', 'powerlines', 'power', 'poles', 'pole', 'feeder*', 'transformer*', 'circuits', 'overhead', 'underground',
  'streetlight*', '"street light"', '"street lights"', 'lighting', 'luminaire*', '"hosting capacity"', '"primary line"', '"secondary lines"',
  'gas', 'gasmain*', 'gasline*', 'naturalgas*', 'pipeline*', 'conduit*', 'ductbank*', 'handhole*', 'pedestals', 'pullbox*',
  'telecom*', 'fiber*', 'fibre*', 'splices', 'interconnect*', 'telephone', 'broadband', '"ITS assets"',
  'pipe', 'pipes', 'mains', 'lateral*', 'forcemain*', 'gravitymain*', 'pressuremain*', 'ssmain*', 'wmain*', 'swmain*', 'valve*',
  'wtr*', 'swr*', 'wwtp', 'ww', 'wws*', 'waste*water', 'septic', 'irrigation', 'reclaimed', 'aqueduct*', 'cleanout*', 'meters',
  'liftstation*', '"lift station"', 'ms4*', 'lcrr*', 'lsli*', 'lsl', 'gooseneck*', '"lead service"', '"lead and copper"', '"service line"', '"service lines"',
  'alcantarillado', 'pluvial*', 'hidrante*', 'tuberia*', 'acueducto*', 'cloacal*', 'eléctrica', 'electrica',
];
const lines = (f: string): J[] => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as J) : []);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let hold = 0;
async function ask(url: string, bytes = 12_000_000): Promise<J> {
  for (let i = 0; ; i++) {
    while (Date.now() < hold) await sleep(1000);
    const d = await fetchJson(url, {}, bytes, 40_000, 2) as J;
    if (/too many requests/i.test(d.error?.message ?? '') && i < 20) { hold = Date.now() + 60_000; continue; }
    return d;
  }
}
/** Centre of a public item's stated area; null when it states none or is wider than a few states. */
const placed = (e?: number[][]) => {
  if (!e?.length || e[1][0] - e[0][0] > 6 || e[1][1] - e[0][1] > 6) return null;
  const x = (e[0][0] + e[1][0]) / 2, y = (e[0][1] + e[1][1]) / 2;
  return statesIn([x, y, x + 1e-6, y + 1e-6]).length ? [x, y] : null;
};

/** Plain words only: a description is prose, and single words such as "water" in it mostly describe something else. */
const PROSE = '("water main" OR "water mains" OR "water line" OR "water lines" OR "water distribution" OR "storm sewer" OR "storm drain" OR "storm drains" OR "storm water" OR stormwater OR "sanitary sewer" OR "sewer lines" OR "sewer mains" OR "fire hydrants" OR manholes OR "catch basins" OR culverts OR "gas main" OR "gas lines" OR "utility poles" OR "electric lines" OR "power lines" OR "fiber optic" OR "utility lines" OR watermain OR wastewater)';
const again = what === 'again';
if (what === 'items' || again) {
  const asked = assets ? `title:(${NETWORK_NAMES.join(' OR ')}) AND NOT title:${TERMS}` : again ? `(tags:${TERMS} OR description:${PROSE} OR snippet:${PROSE}) AND NOT title:${TERMS}` : `title:${TERMS}`;
  const out = `${dir}/items${again ? '-again' : ''}.jsonl`, log = `${dir}/items-windows${again ? '-again' : ''}.jsonl`, done = new Set(lines(log).map((w) => w.k));
  const year = 365 * 86400_000, queue: { t: string; a: number; b: number }[] = [];
  for (const t of again ? TYPES.slice(1) : TYPES) for (let a = Date.UTC(2010, 0, 1); a < Date.now(); a += year / 12) queue.push({ t, a, b: Math.min(a + year / 12, Date.now()) - 1 });
  let n = 0, w = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let q = queue.shift(); q; q = queue.shift()) {
      const k = `${q.t}|${q.a}|${q.b > Date.now() - 2 * 86400_000 ? 'now' : q.b}`; if (done.has(k)) continue;
      const rows: string[] = []; let start = 1, split = false;
      while (start > 0) {
        const d = await ask(`${SEARCH}?${new URLSearchParams({ q: `${asked} AND type:"${q.t}" AND access:public AND created:[${q.a} TO ${q.b}]`, num: '100', start: String(start), sortField: 'created', f: 'json', ...(assets ? { bbox: '-180,17,-64,72' } : {}) })}`);
        if (!Array.isArray(d.results)) { console.log('failed', k, d.error?.message); split = true; break; }
        if (d.total >= 9900 && q.b - q.a > 3600_000) { const m = Math.floor((q.a + q.b) / 2); queue.unshift({ ...q, b: m }, { ...q, a: m + 1 }); split = true; break; }
        for (const r of d.results as J[]) if (r.type === q.t) rows.push(JSON.stringify({ i: r.id, t: r.type, n: r.title, o: r.owner, g: r.orgId ?? null, u: r.url ?? null, e: r.extent, l: String(r.licenseInfo ?? '').slice(0, 600), s: String(r.snippet ?? '').slice(0, 200), a: r.accessInformation ?? '' }));
        start = d.nextStart ?? -1;
      }
      if (split) continue;
      if (rows.length) fs.appendFileSync(out, `${rows.join('\n')}\n`);
      fs.appendFileSync(log, `${JSON.stringify({ k, n: rows.length })}\n`); n += rows.length;
      if (++w % 50 === 0) console.log(w, 'windows', n, 'items', queue.length, 'left');
    }
  }));
  console.log('done', n);
}

if (what === 'maps') {
  const [part, parts] = (shard && !shard.startsWith('--') ? shard : '0/1').split('/').map(Number), out = `${dir}/map-layers${parts > 1 ? `.${part}` : ''}.jsonl`, done = new Set(lines(out).map((r) => r.i));
  if (previous) for (const f of fs.readdirSync(previous).filter((f) => /^map-layers(\.\d+)?\.jsonl$/.test(f))) for (const r of lines(`${previous}/${f}`)) if (!r.err) done.add(r.i);
  const maps = [...new Map(lines(`${dir}/items.jsonl`).filter((i) => i.t === 'Web Map').map((i) => [i.i, i])).values()].filter((m) => parseInt(m.i.slice(0, 6), 16) % parts === part && !done.has(m.i) && (placed(m.e) || !m.e?.length));
  console.log('maps to read', maps.length); let at = 0, found = 0;
  await Promise.all(Array.from({ length: 10 }, async () => {
    while (at < maps.length) {
      const m = maps[at++]; let layers: J[] = [], err = '';
      try {
        const d = await ask(`https://www.arcgis.com/sharing/rest/content/items/${m.i}/data?f=json`, 8_000_000);
        const walk = (ls: J[] | undefined, up = ''): J[] => (ls ?? []).flatMap((l) => (l.layers?.length && !l.url ? walk(l.layers, `${up}${l.title ?? ''} / `) : l.url ? [{ u: String(l.url).split('?')[0].replace(/^http:/, 'https:').replace(/\/$/, ''), n: `${up}${l.title ?? ''}`.slice(0, 120) }] : []));
        layers = walk(d.operationalLayers).filter((l) => /\/rest\/services\/.*\/(FeatureServer|MapServer)(\/\d+)?$/i.test(l.u));
        if (d.error) err = String(d.error.message).slice(0, 80);
      } catch (e) { err = (e as Error).message.slice(0, 80); }
      found += layers.length; fs.appendFileSync(out, `${JSON.stringify({ i: m.i, ls: layers, ...(err ? { err } : {}) })}\n`);
      if (at % 2000 === 0) console.log(at, '/', maps.length, found, 'services');
    }
  }));
  console.log('done', found);
}

if (what === 'build') {
  const service = (u: string) => u.toLowerCase().replace(/\/$/, '').replace(/\/\d+$/, '');
  const known = new Set([...US_ROWS.map((r) => service(r[1])), ...SOURCES.flatMap((s) => s.layers.map((l) => service(l.url ?? '')))]);
  if (previous) for (const f of fs.readdirSync(previous).filter((f) => /-res.*\.jsonl$/.test(f))) {
    for (const r of lines(`${previous}/${f}`)) if (r.svc && /^(inspected|outside the US|login required|listing not public)$/.test(r.why)) known.add(service(r.svc));
  }
  // Services an earlier scan already judged are not asked again (svcwhy.json: address, lower case → outcome).
  const judged = fs.existsSync(`${dir}/svcwhy.json`) ? JSON.parse(fs.readFileSync(`${dir}/svcwhy.json`, 'utf8')) as Record<string, string> : {};
  const items = new Map(lines(`${dir}/items.jsonl`).map((i) => [i.i as string, i])), cands = new Map<string, J>();
  const add = (url: string, i: J, title: string, source: string) => { const k = service(url); if (known.has(k) || cands.has(k) || /^(inspected|outside the US)$/.test(judged[k] ?? '') || /^(inspected|outside the US)$/.test(judged[url.toLowerCase()] ?? '')) return; cands.set(k, { url: url.replace(/\/\d+$/, ''), id: source === 'web map' ? '0' : i.i, title, owner: i.o, orgId: source === 'web map' ? null : i.g, source, licenseInfo: source === 'web map' ? '' : i.l, snippet: i.s, at: placed(i.e) }); };
  for (const i of items.values()) if (i.t !== 'Web Map' && i.u && placed(i.e) && /^https?:\/\/[^/]+\/.*\/(FeatureServer|MapServer)(\/\d+)?\/?$/i.test(i.u)) add(String(i.u).replace(/^http:/, 'https:').replace(/\/$/, ''), i, i.n, i.t);
  const listed = cands.size;
  for (const f of fs.readdirSync(dir).filter((f) => /^map-layers(\.\d+)?\.jsonl$/.test(f))) for (const r of lines(`${dir}/${f}`)) { const i = items.get(r.i)!; for (const l of r.ls) add(l.u, i, l.n || i.n, 'web map'); }
  fs.writeFileSync(`${dir}/all-items-cands.json`, JSON.stringify([...cands.values()]));
  console.log({ items: items.size, listed, fromMaps: cands.size - listed });
  const first = new Set(cands.keys()), second = lines(`${dir}/items-again.jsonl`);
  for (const i of second) if (i.u && placed(i.e) && /^https?:\/\/[^/]+\/.*\/(FeatureServer|MapServer)(\/\d+)?\/?$/i.test(i.u) && !judged[service(String(i.u).replace(/^http:/, 'https:'))]) add(String(i.u).replace(/^http:/, 'https:').replace(/\/$/, ''), i, i.n, i.t);
  const more = [...cands].filter(([k]) => !first.has(k)).map(([, v]) => v); fs.writeFileSync(`${dir}/again-cands.json`, JSON.stringify(more)); console.log({ second: second.length, never: more.length });
}
