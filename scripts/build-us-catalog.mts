/**
 * Turns scan results (scripts/scan-us-utilities.mts) into api/_lib/usCatalog.data.ts: links and facts, no pipes.
 * New results are added to the catalog already in the repo; a layer found again takes the newer facts.
 *   npx tsx scripts/build-us-catalog.mts [--dead=<ids.json>] [--defs=<layers.jsonl from audit-us-catalog.mts>] <results.jsonl>...
 */
import fs from 'node:fs';
import { layerIdFor } from '../api/_lib/engine/discovery.js';
import { isSocrata, parsePublicLayer } from '../api/_lib/socrata.js';
import { SOURCES } from '../api/_lib/gisRegistry.js';
import { US_ROWS, US_TEXT } from '../api/_lib/usCatalog.data.js';
import { asText } from './dataFile.mjs';
import { AGENCY_ORGS, dropCopies, notAsset, stormPipes, NOT_FOR_PUBLIC, officialPublisher, refineClass, TEST_HOST } from '../api/_lib/usApproval.js';

type Row = { id: string; url: string; title: string; service: string; owner: string; layer: string; noun: string; geometry: 'line' | 'point'; n: number; lastEdit?: string; copyright?: string; terms?: string; extent: [number, number, number, number]; review: 'approved' | 'pending'; drop?: string; /** Already listed: its publisher was named when it was added. */ named?: true };
const key = (u: string) => { const x = new URL(u); return /^services[\w-]*\.arcgis\.com$/i.test(x.hostname) ? `${x.hostname}/${x.pathname.split('/')[1]}` : x.hostname; };
const byHand = new Set(SOURCES.flatMap((s) => s.layers.map((l) => (l.url ?? '').toLowerCase())));
// NCDOT's project plans are connected by hand beside its statewide pipe inventory, which stays in the catalog.
const curated = new Set(SOURCES.filter((s) => s.class === 'official_record' && s.id !== 'ncdot-designs').flatMap((s) => s.layers.flatMap((l) => (l.url ? [`${key(l.url)}|${l.layer}`] : []))));
const tally: Record<string, number> = {}; const drop = (w: string) => { tally[w] = (tally[w] ?? 0) + 1; };

const all = new Map<string, Row & { host: string }>();
const args = process.argv.slice(2), deadFile = args.find((a) => a.startsWith('--dead='))?.slice(7);
// Services whose listing forbids selling or profiting from the data: --not=<json list of service addresses, lower case>.
const notFile = args.find((a) => a.startsWith('--not='))?.slice(6), noResale = new Set<string>(notFile ? JSON.parse(fs.readFileSync(notFile, 'utf8')) as string[] : []);
// Second copies of a table under another name (checked 2026-12-17): Exeter CA valves as hydrants, Montgomery County OH
// water valves as sewer valves, Georgetown SC sewer valves as water valves; Vermont's statewide lines (listed by type
// from anrmaps.vermont.gov) and a partial copy of Kentucky's water lines.
const SAME_TABLE = ['d-e3097e8c49b2', 'd-2a1e926911ef', 'd-4e66fd361cc3', 'd-e053a522a327', 'd-ec688159d483', 'd-2b2a11803ca9'];
const dead = new Set<string>([...SAME_TABLE, ...(deadFile ? JSON.parse(fs.readFileSync(deadFile, 'utf8')) as string[] : [])]);
// Rows already listed passed every check below when they were added; only their class is read again with today's rules.
for (const [id, url, title, service, owner, layer, noun, g, extent, n, review, lastEdit, credit, terms] of US_ROWS) {
  if (dead.has(id)) { drop('no longer answers'); continue; }
  if (byHand.has(url.toLowerCase())) { drop('already connected by hand'); continue; }
  if (noResale.has(url.toLowerCase().replace(/\/\d+$/, ''))) { drop('terms forbid resale'); continue; }
  const l: Row = { id, url, title, service: US_TEXT[service], owner: US_TEXT[owner], layer, noun: US_TEXT[noun], geometry: g === 'l' ? 'line' : 'point', n, extent: extent as Row['extent'], review: review === 'a' ? 'approved' : 'pending', lastEdit: lastEdit || undefined, copyright: US_TEXT[credit], terms: US_TEXT[terms], named: true };
  if (notAsset(`${l.title} ${l.service}`)) { drop('not a utility asset'); continue; }
  all.set(id, { ...l, ...(isSocrata(url) ? {} : refineClass(l) ?? {}), host: key(url) });
}
const before = all.size;
for (const line of args.filter((a) => !a.startsWith('--')).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean))) for (const l of (JSON.parse(line) as { layers: Row[] }).layers) {
  if (!l.review) continue;
  // The address exactly as the tile endpoint will normalize it, so the ids match.
  try { l.url = parsePublicLayer(l.url).toString(); l.id = layerIdFor(l.url); } catch { drop('address not usable'); continue; }
  if (dead.has(l.id)) { drop('same table under another name'); continue; }
  if (notAsset(`${l.title} ${l.service}`)) { drop('not a utility asset'); continue; }
  if (NOT_FOR_PUBLIC.test(l.url) || / (internal|contractor|consultant|staff|confidential|private use) /i.test(` ${l.service.replace(/[_-]/g, ' ')} `)) { drop('marked not for the public'); continue; }
  if (TEST_HOST.test(new URL(l.url).hostname)) { drop('test server'); continue; }
  if (/@[\w.-]+\.edu/i.test(l.owner)) { drop('school account'); continue; }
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
const rows = dropCopies([...all.values()], apart, (x, y) => pairs.push({ k: `${x.id}|${y.id}`, from: x.url, to: y.url, n: x.n, m: y.n, line: x.geometry === 'line', title: x.title, by: y.title })).sort((a, b) => a.extent[0] - b.extent[0] || a.id.localeCompare(b.id));
drop('copies'); tally.copies = all.size - rows.length;

if (pairsFile) fs.writeFileSync(pairsFile, JSON.stringify(pairs));
const text = ['']; const at = new Map([['', 0]]);
const t = (s: string | undefined, max: number) => { const v = (s ?? '').replace(/[\u0000-\u001f]+|\s+/g, ' ').trim().slice(0, max); if (!at.has(v)) { at.set(v, text.length); text.push(v); } return at.get(v)!; };
// The publisher shown on the map is an agency, never a person: staff emails and user names are replaced by the agency
// named in the layer's credit, else the email's domain or the server's address.
const AGENCY = /\b(City and County|City|Town|Village|County|Borough|Township) of [A-Z][\w.]+( [A-Z][\w.]+){0,2}|\b([A-Z][\w.]+ ){1,3}(County|Township|Borough|Utility District|Water District|Public Utilities)\b/;
const name = (r: Row) => {
  const o = r.owner.replace(/\s+/g, ' ').trim(), host = new URL(r.url).hostname;
  if (/^KyGovMaps$/i.test(o) || /ghsX9CKghMvyYjBU/.test(r.url)) return 'Commonwealth of Kentucky (KyGovMaps)';
  if (/gcww$/i.test(o)) return 'Greater Cincinnati Water Works';
  const org = /arcgis\.com\/(\w{16})\//.exec(r.url)?.[1];
  if (org && AGENCY_ORGS[org]) return AGENCY_ORGS[org].replace(/ \(.*$/, ''); // organizations that hide their name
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
const out = rows.map((r) => [r.id, r.url, r.title.trim().slice(0, 70), t(r.service, 70), t(name(r), 70), r.layer, t(r.noun, 60), r.geometry === 'line' ? 'l' : 'p', r.extent, r.n, r.review === 'approved' ? 'a' : 'p', r.lastEdit?.slice(0, 10) ?? 0, t(noMail(r.copyright), 120), t(noMail(r.terms), 180)]);
fs.writeFileSync('api/_lib/usCatalog.data.ts', `// Generated by scripts/build-us-catalog.mts on ${new Date().toISOString().slice(0, 10)}. Do not edit by hand.\nimport type { UsRow } from './usCatalog.js';\nexport const US_TEXT: string[] = ${asText(JSON.stringify(text))};\nexport const US_ROWS: UsRow[] = ${asText(`[\n${out.map((r) => JSON.stringify(r)).join(',\n')}\n]`)};\n`);
console.log({ before, layers: rows.length, approved: rows.filter((r) => r.review === 'approved').length, publishers: new Set(rows.map((r) => r.owner)).size, records: rows.reduce((n, r) => n + r.n, 0), kb: Math.round(fs.statSync('api/_lib/usCatalog.data.ts').size / 1024), dropped: tally });
