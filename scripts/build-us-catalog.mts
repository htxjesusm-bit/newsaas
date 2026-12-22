/**
 * Turns scan results (scripts/scan-us-utilities.mts) into api/_lib/usCatalog.data.ts: links and facts, no pipes.
 * --extend retains all existing layers and measured counts and only reviews new ones.
 * --preview=changes.json writes just the proposed additions/deletions for review and leaves the live catalog unchanged.
 * New results are added to the catalog already in the repo; a layer found again takes the newer facts.
 *   npx tsx scripts/build-us-catalog.mts [--dead=<ids.json>] [--defs=<layers.jsonl from audit-us-catalog.mts>] <results.jsonl>...
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { layerIdFor } from '../api/_lib/engine/discovery.js';
import { isSocrata, parsePublicLayer } from '../api/_lib/socrata.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';
import { asText } from './dataFile.mjs';
import { PLACE_ORGS } from '../api/_lib/placeOrgs.data.js';
import { MIXED } from '../api/_lib/mixedSystems.data.js';
import { OPEN_DRAIN } from '../api/_lib/openDrain.js';
import { AGENCY_ORGS, dropCopies, notAsset, stormPipes, NOT_FOR_PUBLIC, officialPublisher, refineClass, SENSITIVE, TEST_HOST } from '../api/_lib/usApproval.js';

type Row = { id: string; url: string; title: string; service: string; owner: string; layer: string; noun: string; geometry: 'line' | 'point'; n: number; lastEdit?: string; copyright?: string; terms?: string; extent: [number, number, number, number]; review: 'approved' | 'pending'; drop?: string; dated?: true; /** Already listed: its publisher was named when it was added. */ named?: true };
const key = (u: string) => { const x = new URL(u); return /^services[\w-]*\.arcgis\.com$/i.test(x.hostname) ? `${x.hostname}/${x.pathname.split('/')[1]}` : x.hostname; };
const byHand = new Set(SOURCES.flatMap((s) => s.layers.map((l) => (l.url ?? '').toLowerCase())));
// NCDOT's project plans are connected by hand beside its statewide pipe inventory, which stays in the catalog.
const curated = new Set(SOURCES.filter((s) => s.class === 'official_record' && s.id !== 'ncdot-designs').flatMap((s) => s.layers.flatMap((l) => (l.url && l.noun !== 'Water service line (inventory record)' ? [`${key(l.url)}|${l.layer}`] : []))));
const tally: Record<string, number> = {}; const drop = (w: string) => { tally[w] = (tally[w] ?? 0) + 1; };

const all = new Map<string, Row & { host: string }>();
const args = process.argv.slice(2), deadFile = args.find((a) => a.startsWith('--dead='))?.slice(7);
// Services whose listing forbids selling or profiting from the data: --not=<json list of service addresses, lower case>.
const extend = args.includes('--extend');
const wasListed = new Set(US_ROWS.map((r) => r[0] as string));
const preview = args.find((a) => a.startsWith('--preview='))?.slice(10);
const notFile = args.find((a) => a.startsWith('--not='))?.slice(6), noResale = new Set<string>(notFile ? JSON.parse(fs.readFileSync(notFile, 'utf8')) as string[] : []);
// Second copies of a table under another name (checked 2026-12-17): Exeter CA valves as hydrants, Montgomery County OH
// water valves as sewer valves, Georgetown SC sewer valves as water valves; Vermont's statewide lines (listed by type
// from anrmaps.vermont.gov) and a partial copy of Kentucky's water lines.
const SAME_TABLE = ['d-e3097e8c49b2', 'd-2a1e926911ef', 'd-4e66fd361cc3', 'd-e053a522a327', 'd-ec688159d483', 'd-2b2a11803ca9'];
// Omaha's summer schedule of hydrants opened for children, listed before its name was refused.
const EVENTS = ['d-3e8b399bac94'];
// Read by hand 2026-12-22 and left out: marked confidential, planned or proposed, test, modeled or retired copies, oil and gas
// wells, pipes inside treatment plants, holiday decorations, a district boundary and Vermont's streams.
/** Greece, New York marks its sewer and storm layers "for internal use only" in the county's copy, so its own server stays out too. */
const INTERNAL = (l: { url: string; title: string }) => /\/\/gis\.greeceny\.gov\//i.test(l.url) || (/\/\/maps\.monroecounty\.gov\//i.test(l.url) && /^\s*greece /i.test(l.title));
const LEFT_OUT = 'd-a31b72696598 d-1d181a9b2178 d-33840912bc03 d-1a88afbcec2d d-8d78cfe80446 d-28e605cd33b1 d-ebb2ee5a16b1 d-c549e5025995 d-4f54c915d0dd d-3c8b06b4bc00 d-76c7eda41074 d-ea6fca6a650b d-a35c136cf902 d-086b96aeee07 d-bf7f656c0256 d-56856b5a7d65 d-0d4f29256318 d-84efbc86fbb0 d-fa008d5ab467 d-3c2c41c85049 d-28e583cdb290 d-1f3e7a9bc72f d-85688a405cc5 d-9f1aa454596c d-004cdc2012ac d-7f0cd6636c71 d-e630cce082b1 d-f9c50a96ce44 d-7246732fbdb8 d-721439d078b7 d-26105b09f550 d-9d4de37063e0 d-7517da67c739 d-d7113e813b2d d-18cb5812c2db d-a7629286bf68 d-5e2dddbf7f85 d-0167c983f624 d-af173f4db970 d-e1cb07c5d3f8 d-a287b9ee10f1 d-b3379884b833 d-03a03f5d5361 d-0778e711303a d-194d65e879ed d-8ad309e9a0fa d-3b70fd9b87fa d-487cd04d65dc d-9bdc1919b592 d-d9f0e2d176db d-5187e848cd5b d-a69e11e977a3 d-2d87135a480f d-28b5e18d18aa d-7def5ef8010e d-033355b71c48 d-10ca4ab83df1 d-4dbf1db4ccb9 d-a7ac91c6e268 d-fe6be3f6996d d-26d24d22dd42 d-7ae895e979c9 d-c5f4ebb740c2 d-7720fae55070 d-096ff565903f d-1e9f8f0e8c12 d-9f17a9e3e7b7 d-6fa7a9afa7f9 d-d0f33e2f6b52 d-73498b7c201e d-dfe1bc6f5f23 d-327eb7d63563 d-9838b843aa5f d-af2bcc16b2da d-a97a4c84758d d-4384c2f03a3c d-3f5844cf485c d-0bf5a6d57c67 d-4aa41756059c d-52d532e9478f d-e5cf56fc3917 d-bd900ba2d302 d-7b797bef0e51 d-9f2e7a2dbce1 d-b0acbc28fc28 d-2392169531e7 d-568250be1b83 d-2880e86dd37c d-fbb735c80041 d-e2937647a321 d-d6c9b8f5116e d-f64bbaff251c d-19df18f45252 d-b5c9ac9c8d20 d-1e579bbdd478 d-41214f3ca175 d-96e49ae3c97c d-de3657509689 d-668c1788f2ca d-c887ca32ee05 d-6789d2821477 d-3f466ecde913 d-b97c7f886d6f d-64cd767464ad d-f168dad8b2d7 d-039caacba5c3 d-437ef8329b7c d-486693233d1b d-b16c20360b8d d-c21ec916266c d-f0380ee814db d-65c1155ca87c d-b706dd8dfe7c d-95925c2904c6 d-f032e13b37da d-0d1691e54e29 d-5514e941ba85 d-f81d51383d7a d-87e318a17ba4 d-95905572afbf d-d8b5a8292a43 d-21b0576c03e2 d-5906c00f0e6d d-df04463ccdc8 d-c661ecd73621 d-519d2d6bceb9 d-6519bd563183 d-5a73a7900b63 d-3eb38d80afa7 d-7207309677ca d-428a3dc3cfbb d-10021a86f5d8 d-b752a7f3b5ac d-bb9d12ac0393 d-ed246453602c d-7fb05523f17f d-bd0153af6aa5 d-1b7f2cc9ac34'.split(' ');
const dead = new Set<string>([...SAME_TABLE, ...EVENTS, ...LEFT_OUT, ...(deadFile ? JSON.parse(fs.readFileSync(deadFile, 'utf8')) as string[] : [])]);
// Records of a split table's other half, by the first half's id: the whole table is counted before it is split again.
const halves = new Map(US_ROWS.filter((r) => MIXED[r[0]] && layerIdFor(r[1]) !== r[0]).map((r) => [layerIdFor(r[1]), r[9]]));
// Rows already listed passed every check below when they were added; only their class is read again with today's rules.
for (const [id, url, title, service, owner, layer, noun, g, extent, n, review, lastEdit, credit, terms] of extend ? [] : US_ROWS) {
  if (MIXED[id] && layerIdFor(url) !== id) continue; // the second half of a split table: split again below
  if (dead.has(id)) { drop('no longer answers'); continue; }
  if (/abandon|under construction/i.test(`${title} ${US_TEXT[service]}`)) { drop('abandoned or not built yet'); continue; }
  if (byHand.has(url.toLowerCase())) { drop('already connected by hand'); continue; }
  if (noResale.has(url.toLowerCase().replace(/\/\d+$/, ''))) { drop('terms forbid resale'); continue; }
  const l: Row = { id, url, title, service: US_TEXT[service], owner: US_TEXT[owner], layer, noun: US_TEXT[noun], geometry: g === 'l' ? 'line' : 'point', n: n + (halves.get(id) ?? 0), extent: extent as Row['extent'], review: review === 'a' ? 'approved' : 'pending', lastEdit: lastEdit || undefined, copyright: US_TEXT[credit], terms: US_TEXT[terms], named: true };
  if (NOT_FOR_PUBLIC.test(url) || SENSITIVE.test(title)) { drop('not for the public'); continue; }
  if (l.noun !== OPEN_DRAIN && notAsset(`${l.title} ${l.service}`)) { drop('not a utility asset'); continue; }
  all.set(id, { ...l, ...(isSocrata(url) ? {} : refineClass(l) ?? {}), host: key(url) });
}
const before = all.size;
// Dated copies are listed only where check-us-dated.mts found no current record: --fills=<ids.json>.
const fillsFile = args.find((a) => a.startsWith('--fills='))?.slice(8), fills = new Set<string>(fillsFile ? JSON.parse(fs.readFileSync(fillsFile, 'utf8')) as string[] : []);
for (const line of args.filter((a) => !a.startsWith('--')).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean))) for (const l of (JSON.parse(line) as { layers: Row[] }).layers) {
  if (!l.review) continue;
  if (l.dated && !fills.has(layerIdFor(l.url))) { drop('dated copy of records already listed'); continue; }
  // The address exactly as the tile endpoint will normalize it, so the ids match.
  try { l.url = parsePublicLayer(l.url).toString(); l.id = layerIdFor(l.url); } catch { drop('address not usable'); continue; }
  if (extend && wasListed.has(l.id)) continue;
  if (dead.has(l.id)) { drop('same table under another name'); continue; }
  if (l.noun !== OPEN_DRAIN && notAsset(`${l.title} ${l.service}`)) { drop('not a utility asset'); continue; }
  if (NOT_FOR_PUBLIC.test(l.url) || SENSITIVE.test(l.title) || /confidential/i.test(l.title) || INTERNAL(l) || / (internal|interoffice|employees?|contractor|consultant|staff|confidential|private use) /i.test(` ${l.service.replace(/[_-]/g, ' ')} `)) { drop('marked not for the public'); continue; }
  if (TEST_HOST.test(new URL(l.url).hostname)) { drop('test server'); continue; }
  // Who saved a link says nothing about an agency's own server: a student's bookmark of the city's map is still the city's map.
  if (/@[\w.-]+\.edu/i.test(l.owner)) { const host = new URL(l.url).hostname; if (!officialPublisher({ host }).official) { drop('school account'); continue; } l.owner = host; }
  if (l.extent[2] - l.extent[0] > 12 || l.extent[3] - l.extent[1] > 12) { drop('area wider than a state'); continue; }
  if (l.url.length > 400) { drop('address too long'); continue; }
  const c = isSocrata(l.url) ? { layer: l.layer, noun: l.noun } : refineClass(l); // Socrata datasets were each classified and confirmed by hand
  if (!c) { drop('name does not confirm the class'); continue; }
  // Fiber routes are sensitive and often re-posted: only where the server or the organization is shown to be the agency's own.
  if (c.layer === 'telecom' && !officialPublisher({ host: new URL(l.url).hostname }).official && !officialPublisher({ host: 'services.arcgis.com', orgName: l.owner }).official) { drop('fiber without an official publisher'); continue; }
  if (byHand.has(l.url.toLowerCase())) { drop('already connected by hand'); continue; }
  if (noResale.has(l.url.toLowerCase().replace(/\/\d+$/, ''))) { drop('terms forbid resale'); continue; }
  // A publisher connected by hand for this utility (Houston's water, say) is not listed twice.
  if (curated.has(`${key(l.url)}|${c.layer}`)) { drop('already connected by hand'); continue; }
  // Terms read earlier from the layer's own listing stand when this search did not see that listing.
  const had = all.get(l.id), keep = had?.review === 'approved' && l.review !== 'approved' ? { review: had.review, terms: had.terms } : {};
  all.set(l.id, { ...l, ...keep, ...c, host: key(l.url) });
}
// Streams, ditches and weather out of the storm pipes. Layers whose definitions were not read yet are judged by name.
const defsFile = args.find((a) => a.startsWith('--defs='))?.slice(7);
const fields = new Map<string, string[]>(defsFile ? fs.readFileSync(defsFile, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x) as { id: string; f?: [string][] }).filter((d) => d.f).map((d) => [d.id, d.f!.map((f) => f[0])]) : []);
for (const [id, l] of all) if (l.layer === 'storm' && l.geometry === 'line' && l.noun === 'Storm sewer' && !isSocrata(l.url) && !stormPipes(l.title, l.service, fields.get(id))) { all.delete(id); drop('streams, ditches or weather, not pipes'); if (args.includes('--list')) console.log('out:', l.n, l.title, '|', l.service, '|', l.owner); }
// "Water lines" that are really rivers, shores, flood-map or census water, lot lines or power lines: told by the columns
// those datasets carry, by the layer's own name, or (RIVERS) by reading the records one layer at a time.
const RIVER_FIELD = /reach_?code|gnis_?(id|name)|nhdplus|nhdperm|permanent_?identifier|^dfirm_id$|^wtr_nm$|river_sys|stream_?(order|type)|^strm_|^wtrtype$|hydro_edges|^kv$|^railroads?(_name)?$/i; // census columns count only beside no pipe fact
const CENSUS = /mtfcc|^linearid$|^tlid$/i;
const PIPE_FACT = /diam|mater|matl|mtrl|pipe_?(size|type|class)|^size|invert|install|slope|manhole|joint/i;
const NOT_PIPE_NAME = /lot lines?|water features?|high ?water|water ?mark|easement|line errors|no build|salt ?water|water change|water use auth|water bod|to address line|sev_water|wtr_ln|outstanding resource/i;
// Milwaukee, Waupaca, Ramsey and Peoria counties, Aspen, Calera, Centre County and one unnamed: rivers, shorelines or roads. Roanoke County: open channels mixed in.
const RIVERS = new Set(['d-62fd40cb221c', 'd-970cced4c197', 'd-b9db95e88863', 'd-537711b28adf', 'd-d4db8482253b', 'd-85716a1a4987', 'd-0ee46ff77dca', 'd-04f4bca6fdbe', 'd-4ca221981734']);
for (const [id, l] of all) if (l.geometry === 'line' && (RIVERS.has(id) || (/^(water|sewer|reclaimed)$/.test(l.layer) && !/culvert/i.test(l.noun) && ((!fields.get(id)?.some((f) => PIPE_FACT.test(f)) && fields.get(id)?.some((f) => RIVER_FIELD.test(f) || CENSUS.test(f))) || NOT_PIPE_NAME.test(l.title))))) { all.delete(id); drop('rivers or lot lines, not pipes'); if (args.includes('--list')) console.log('river:', l.n, l.noun, l.title, '|', l.service, '|', l.owner); }
// --apart=<pairs .jsonl from check-us-copies.mts>: pairs whose records differ stay. --pairs=<out.json>: the pairs joined now.
const apartFile = args.find((a) => a.startsWith('--apart='))?.slice(8), pairsFile = args.find((a) => a.startsWith('--pairs='))?.slice(8), pairs: unknown[] = [];
const apart = new Set(apartFile && fs.existsSync(apartFile) ? fs.readFileSync(apartFile, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x) as { k: string; found: number; answered: number }).filter((p) => p.found < p.answered / 2).map((p) => p.k) : []);
// "Waterlines" in one word is as often a shoreline as a main: it stays only with a pipe fact among its columns.
// Water lines whose columns hold no pipe fact but whose values do, read by hand (2026-12-18): drawing layers or labels
// naming pipe sizes ("12 in. Pipe", "W-MAINS-6", "12-WATER", sizes 1.5 to 14), pipe numbers, a public transmission layer,
// and a village's own water utility service (New Bremen, OH). Second round: sizes under other names (RPG_DIA, Inches, DIA,
// W12in_C900, DCS-WATER-6IN), hydraulic model pipes (Giles County VA), CAD water lines, and Maysville's utility department,
// whose sampled lines follow roads and no USGS stream. The layers still left out follow streams or name creeks.
const PIPES_BY_VALUE = new Set(['d-7ec1e2232e6f', 'd-0b1d7bfd4ac0', 'd-047e7bc571e0', 'd-72033de7543f', 'd-f84dc26c5fb1', 'd-763e53cfae71', 'd-3f9cde446063', 'd-478264fd19da', 'd-c41f2ad5b9eb', 'd-d0c175d64c05', 'd-b52276568fbb', 'd-4f6c4e1e29e1', 'd-74a33c1e3726', 'd-b5d704632032', 'd-07c7e0f8c1a6', 'd-68b3a278ce7a', 'd-380e29f618df', 'd-05166b1b1197', 'd-f0b693140f55', 'd-28eb39d88cf7']);
for (const [id, l] of all) if (l.noun === 'Water main' && /waterlines?/i.test(l.title) && fields.has(id) && !PIPES_BY_VALUE.has(id) && !fields.get(id)!.some((f) => PIPE_FACT.test(f))) { all.delete(id); drop('rivers or lot lines, not pipes'); if (args.includes('--list')) console.log('river:', l.n, l.title, '|', l.service, '|', l.owner); }
// Layers with a name of their own that says nothing ("Pipes", "Valve"): the heading above them in the publisher's own map
// names the utility, read with check-us-groups.mts (2026-12-19). '' = a drawing or planned work, not listed.
const BY_HEADING: Record<string, string> = {
  'Water main': 'd-789f6ce5e2d8', 'Water service line (lateral)': 'd-421771e3b3dd d-2a1a2259e18c d-08cf8442bdbb', 'Water valve': 'd-7c1d22f43cfc d-920021127ca7 d-510ae79975da d-315eae9b421d d-106053209c4f d-26d62b2fc7da d-cf2478c8979a', 'Water pump station': 'd-f1ab4602b51e',
  'Sewer main': 'd-5cbf9215a3ea d-3efb40048bff d-8204dda88066 d-54a00adec4bb d-cfdacf077099 d-dc8d7c973007', 'Sewer service lateral': 'd-5768f887bb0b', 'Sewer manhole': 'd-2e4f14a34e6c d-c6ec94799401 d-40801efddd12', 'Sewer lift station': 'd-8c1aa1c2a3f5 d-90c843316784',
  'Sewer structure': 'd-cb191299e2fa d-338ef478bc38 d-c42d6818b12c d-77c0517380fd', 'Sewer valve': 'd-a8cba1464132 d-f150b7ff579b d-361aa25c8c36',
  'Storm sewer': 'd-20a2beac14f9', 'Storm lateral': 'd-78a6427eef7d', 'Storm structure': 'd-c50692681e9d d-ffd9a24cb8cd d-3e43098bab29', '': 'd-e47249baa418 d-c3634995f347',
};
for (const [noun, ids] of Object.entries(BY_HEADING)) for (const id of ids.split(' ')) { const l = all.get(id); if (!l) continue; if (!noun) { all.delete(id); drop('a drawing or planned work'); } else { if (l.noun !== noun) drop('filed by its heading'); Object.assign(l, { layer: noun.split(' ')[0].toLowerCase(), noun }); } }
const existing: (Row & { host: string })[] = extend ? US_ROWS.map(([id, url, title, service, owner, layer, noun, g, extent, n, review, lastEdit, credit, terms]) => ({
  id, url, title, service: US_TEXT[service], owner: US_TEXT[owner], layer, noun: US_TEXT[noun], geometry: g === 'l' ? 'line' : 'point', n,
  extent: extent as Row['extent'], review: review === 'a' ? 'approved' : 'pending', lastEdit: lastEdit || undefined,
  copyright: US_TEXT[credit], terms: US_TEXT[terms], named: true, host: key(url),
})) : [];
const rows = dropCopies([...all.values()], apart, (x, y) => pairs.push({ k: `${x.id}|${y.id}`, from: x.url, to: y.url, n: x.n, m: y.n, line: x.geometry === 'line', title: x.title, by: y.title }), existing).sort((a, b) => a.extent[0] - b.extent[0] || a.id.localeCompare(b.id));
// A layer already listed gives way only to a copy with at least as many records: a smaller one never takes its place.
const fuller = new Map<string, (typeof rows)[number]>();
for (const { k } of pairs as { k: string }[]) { const [x, y] = k.split('|').map((i) => all.get(i)!); if (wasListed.has(x.id) && !wasListed.has(y.id) && x.n > y.n && x.n > (fuller.get(y.id)?.n ?? 0)) fuller.set(y.id, x); }
for (let i = 0; i < rows.length; i++) { const x = fuller.get(rows[i].id); if (x) { rows[i] = x; drop('smaller copy of a listed layer'); } }
drop('copies'); tally.copies = all.size + existing.length - rows.length;

// One table, two systems (--mixed=<.jsonl from check-us-mixed.mts>): the storm records of a sewer table are listed as storm,
// the sewage records of a storm table as sewer, each half asked for by the publisher's own column. Combined sewers stay sewer.
const systemOf = (v: string) => (/^(storm( ?water)?( only| runoff| water)?|strom only|sw|stm|drainage)$/i.test(v.trim()) ? 'storm' : /^(sanitary( sewer| only| water)?|sanatary( water)?|sewage|sewer|waste ?water|ss)$/i.test(v.trim()) ? 'sewer' : '');
const OTHER_SYSTEM: Record<string, string> = { 'Sewer main': 'Storm sewer', 'Sewer service lateral': 'Storm lateral', 'Sewer manhole': 'Storm manhole', 'Sewer structure': 'Storm structure', 'Sewer outfall': 'Storm outfall', 'Sewer cleanout': 'Storm cleanout',
  'Storm sewer': 'Sewer main', 'Storm lateral': 'Sewer service lateral', 'Storm manhole': 'Sewer manhole', 'Storm structure': 'Sewer structure', 'Storm outfall': 'Sewer outfall', 'Storm cleanout': 'Sewer cleanout' };
const mixedFile = args.find((a) => a.startsWith('--mixed='))?.slice(8), mixed: Record<string, { url: string; where: string }> = extend ? { ...MIXED } : {}, twins: typeof rows = [];
if (mixedFile) for (const line of fs.readFileSync(mixedFile, 'utf8').split('\n').filter(Boolean)) {
  const m = JSON.parse(line) as { id: string; col: string; by: [string, number][] }, i = rows.findIndex((r) => r.id === m.id); if (i < 0 || (extend && wasListed.has(m.id))) continue;
  const r = rows[i], other = m.by.filter(([v]) => systemOf(v) === (r.layer === 'storm' ? 'sewer' : 'storm')), n = other.reduce((s, [, c]) => s + c, 0), total = m.by.reduce((s, [, c]) => s + c, 0);
  if (n < 20 || n < total * 0.02) continue;
  const list = other.map(([v]) => `'${v.replace(/'/g, "''")}'`).join(','), noun = OTHER_SYSTEM[r.noun]; if (!noun) { console.log('mixed, no counterpart:', r.noun, r.title, n); continue; }
  const twin = { ...r, id: `d-${crypto.createHash('sha1').update(`${r.url}#other`).digest('hex').slice(0, 12)}`, layer: (r.layer === 'storm' ? 'sewer' : 'storm') as Row['layer'], noun, n };
  if (n >= r.n * 0.995) { Object.assign(r, { layer: twin.layer, noun }); drop('of them: filed under the other system'); continue; }
  mixed[twin.id] = { url: r.url, where: `${m.col} IN (${list})` }; mixed[r.id] = { url: r.url, where: `(${m.col} NOT IN (${list}) OR ${m.col} IS NULL)` };
  r.n = Math.max(1, r.n - n); twins.push(twin);
}
// The other half is often listed by the publisher under its right name too: then it is only taken out of this one.
for (const t of twins) {
  const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 0.03);
  if (rows.some((r) => r.layer === t.layer && r.geometry === t.geometry && Math.abs(r.n - t.n) <= t.n * 0.05 && near(r.extent, t.extent))) { delete mixed[t.id]; drop('of them: other half already listed'); continue; }
  rows.splice(rows.findIndex((r) => r.url === t.url) + 1, 0, t); drop('of them: tables split by system');
}
if (mixedFile && !preview) fs.writeFileSync('api/_lib/mixedSystems.data.ts', `// Generated by scripts/build-us-catalog.mts. Do not edit by hand.\n/** Condition by layer id: which records of a table that holds storm drains and sewage belong to this entry. */\nexport const MIXED: Record<string, { url: string; where: string }> = ${JSON.stringify(mixed, null, 2)};\n`);

if (pairsFile) fs.writeFileSync(pairsFile, JSON.stringify(pairs));
const text = extend ? [...US_TEXT] : ['']; const at = new Map(text.map((v, i) => [v, i]));
const t = (s: string | undefined, max: number) => { const v = (s ?? '').replace(/[\u0000-\u001f]+|\s+/g, ' ').trim().slice(0, max); if (!at.has(v)) { at.set(v, text.length); text.push(v); } return at.get(v)!; };
// The publisher shown on the map is an agency, never a person: staff emails and user names are replaced by the agency
// named in the layer's credit, else the email's domain or the server's address.
const AGENCY = /\b(City and County|City|Town|Village|County|Borough|Township) of [A-Z][\w.]+( [A-Z][\w.]+){0,2}|\b([A-Z][\w.]+ ){1,3}(County|Township|Borough|Utility District|Water District|Public Utilities)\b/;
const name = (r: Row) => {
  const o = r.owner.replace(/\s+/g, ' ').trim(), host = new URL(r.url).hostname;
  if (/^KyGovMaps$/i.test(o) || /ghsX9CKghMvyYjBU/.test(r.url)) return 'Commonwealth of Kentucky (KyGovMaps)';
  if (/gcww$/i.test(o)) return 'Greater Cincinnati Water Works';
  const org = /arcgis\.com\/(\w{16})\//.exec(r.url)?.[1];
  if (org && PLACE_ORGS[org]) return PLACE_ORGS[org];
  if (org && AGENCY_ORGS[org]) return AGENCY_ORGS[org].replace(/ \(.*$/, ''); // organizations that hide their name
  if (/^(arcgis online( content)?|local government|field apps|operations)$/i.test(o)) return AGENCY.exec(r.copyright ?? '')?.[0] ?? AGENCY.exec(r.service)?.[0] ?? 'Public agency (ArcGIS Online)';
  if (r.named && o) return o;
  if (/ /.test(o) && !/@|universit|college/i.test(o) && o.length <= 60 && !/^(this|these|the) (data|layer|map)/i.test(o)) return o;
  const named = AGENCY.exec(o)?.[0] ?? AGENCY.exec(r.copyright ?? '')?.[0] ?? AGENCY.exec(r.service)?.[0];
  if (named) return named;
  const mail = /@([\w.-]+?)(_|$)/.exec(o)?.[1];
  if (mail) return mail;
  const m = /(?:^|_)(city|town|village|county|township|borough)_?of_?([A-Za-z]{3,}?)(?:GIS\d*)?(?:_|$)/i.exec(o);
  if (m) return `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} of ${m[2][0].toUpperCase()}${m[2] === m[2].toUpperCase() ? m[2].slice(1).toLowerCase() : m[2].slice(1)}`;
  const c = /(?:^|_)([A-Za-z]{3,})_?county$/i.exec(o);
  if (c) return `${c[1][0].toUpperCase()}${c[1].slice(1).toLowerCase()} County`;
  return /\.arcgis\.com$/i.test(host) ? 'Public agency (ArcGIS Online)' : host;
};
/** Credits sometimes name a staff member's email. */
const noMail = (s?: string) => s?.replace(/[\w.+-]+@[\w.-]+\.\w+/g, '').trim();
const unchanged = new Map(US_ROWS.map((r) => [r[0], r]));
const out = rows.map((r) => extend && unchanged.has(r.id) ? unchanged.get(r.id)! : [r.id, r.url, r.title.trim().slice(0, 70), t(r.service, 70), t(name(r), 70), r.layer, t(r.noun, 60), r.geometry === 'line' ? 'l' : 'p', r.extent, r.n, r.review === 'approved' ? 'a' : 'p', r.lastEdit?.slice(0, 10) ?? 0, t(noMail(r.copyright), 120), t(noMail(r.terms), 180)]);
if (preview) {
  const keep = new Set(rows.map((r) => r.id));
  const add = rows.filter((r) => !wasListed.has(r.id)).map((r) => ({ ...r, owner: name(r) }));
  const remove = US_ROWS.filter((r) => !keep.has(r[0])).map((r) => r[0]);
  fs.writeFileSync(preview, JSON.stringify({ add, remove }));
  console.log('Proposed', add.length, 'new layers and', remove.length, 'removals');
} else fs.writeFileSync('api/_lib/usCatalog.data.ts', `// Generated by scripts/build-us-catalog.mts on ${new Date().toISOString().slice(0, 10)}. Do not edit by hand.\nimport type { UsRow } from './usCatalog.js';\nexport const US_TEXT: string[] = ${asText(JSON.stringify(text))};\nexport const US_ROWS: UsRow[] = ${asText(`[\n${out.map((r) => JSON.stringify(r)).join(',\n')}\n]`)};\n`);
console.log({ before: before + existing.length, layers: rows.length, approved: rows.filter((r) => r.review === 'approved').length, publishers: new Set(rows.map((r) => r.owner)).size, records: rows.reduce((n, r) => n + r.n, 0), kb: Math.round(fs.statSync('api/_lib/usCatalog.data.ts').size / 1024), dropped: tally });
