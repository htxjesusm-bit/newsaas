/**
 * Everything Ractify can say about one address, as a report a contractor reads at a glance: the closest pipe or line on
 * public record of every utility, who serves the address, the property, the ground, and the state's 811 rules.
 * Each source is asked at the same time with a time limit. One that does not answer is named and never empties the
 * report: the 811 rules and the companies are always there. Estimated pipes are never part of it, and nothing here says
 * the ground is clear.
 */
import { DIG_811, DIG_811_SOURCE, type DigCenter } from '../../src/config/dig811.js';
import type { AddressReport, NearKind, ReportRow, ReportSection } from '../../src/core/gis/addressReport.js';
import { KIND_LABEL as LABEL, NATIONAL, nearRow, onIt, plainNoun, spot } from '../../src/core/gis/nearRow.js';
import { utilityFacts } from '../../src/core/gis/utilityKind.js';
import { far, list, lower1, titled, upper1 } from '../../src/core/gis/words.js';
import { companiesAt, homesAt, SERVICE_SOURCE, type Company, type Homes } from './blocks.js';
import { closestOf, sourcesNear, type Near } from './closest.js';
import { floodAt, soilAt, tanksAt, type Fact } from './ground.js';
import { placeAt, type Place } from './place.js';
import { propertyAt, type PropertyInfo } from './property.js';
import { ownersAt, waterFactsOf, type Owner, type OwnerGroup, type WaterFacts } from './utilityOwners.js';

type LatLng = [number, number];
export interface Parts {
  at: LatLng; today: string; label?: string;
  property: PropertyInfo | null; owners: OwnerGroup[] | null; place: Place | null;
  closest: { closest: Partial<Record<NearKind, Near>>; silent: NearKind[] } | null;
  companies: { asOf: string; companies: Company[] } | null; homes: Homes | null; water: WaterFacts | null;
  soil: Fact[] | null; flood: Fact[] | null; tanks: Fact[] | null;
}

const MAIN: NearKind[] = ['water', 'sewer', 'storm', 'gas', 'electric', 'telecom'], ALSO: NearKind[] = ['well', 'septic'];
const NEAR_M = 152.4; // 500 ft
const round = (n: number) => (n < 1000 ? n : Number(n.toPrecision(n < 100_000 ? 2 : n < 1_000_000 ? 3 : 4))).toLocaleString('en-US');
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

const noun = (n: Near) => plainNoun(n.record.noun);
/** A state agency publishes other people's lines, and a long-distance line passes by without serving anyone here. */
const passing = (n: Near) => NATIONAL.test(n.provider) || /^state of|\bstate government|commission|department of (?:transportation|environment\w*|natural)|\bDOT\b|university|geolog/i.test(n.provider) || /transmission|pipeline/i.test(n.record.noun);
const recordRow = (n: Near, from: LatLng, building: boolean): ReportRow => nearRow({
  kind: n.kind, id: n.record.id, layer: n.record.layer, noun: n.record.noun, label: n.record.label, details: n.record.a, distanceM: n.distanceM, at: n.at, provider: n.provider,
  geometry: n.record.g.t === 'p' ? { kind: 'point', at: [n.record.g.c[1], n.record.g.c[0]] } : { kind: 'line', path: n.record.g.c.map((c): LatLng => [c[1], c[0]]) },
}, from, building);

/** "ZAYO GROUP LLC" the usual way; a single word in capitals is a brand (EPB). */
const company = (n: string) => (/\s/.test(n) ? titled(n) : n);
const wires = (c: Company) => list([c.fiber && 'fiber', c.cable && 'cable', c.copper && 'copper'].filter((x): x is string => !!x));
const NOBODY: Record<OwnerGroup['kind'], string> = {
  water: 'Outside every mapped water system. The building may use a well.', sewer: 'Outside every mapped sewer system. The building may use a septic system, which 811 does not mark.',
  electric: 'No serving company on record here.', gas: 'No gas company on record here.',
};
/** Generic words say nothing about which company it is. */
const words = (s: string) => new Set(s.toLowerCase().match(/[a-z]{4,}/g)?.filter((w) => !/^(electric|energy|power|light|company|corp|corporation|service|services|city|county|cooperative|coop|utilities|utility|texas|north|south|east|west|central|pipeline|gas)$/.test(w)) ?? []);
/** Service maps overlap. The company that owns the closest line on record comes first; without one, the largest supplier stays first. */
function rightful(owners: Owner[], line: Near | undefined): Owner[] {
  const has = words(`${(line && utilityFacts(line.record.a).facts.find((f) => f.key === 'owner')?.value) ?? ''} ${line && /authority|utilit|electric|power|energy|gas|coop|light/i.test(line.provider) ? line.provider : ''}`);
  const hit = owners.find((o) => [...words(o.name)].some((w) => has.has(w)));
  return hit ? [hit, ...owners.filter((o) => o !== hit)] : owners;
}
/** "901 BAGBY ST, HOUSTON, Texas 77002" and "2701 W Rose Hill St, Apartment 14, Boise, ID, 83705, USA" as people write them. */
export function addressText(raw: string): string {
  const s = raw.replace(/,\s*USA$/, '').replace(/,\s*(?:apartment|apt|unit|suite|ste|#)\s*[^,]+(?=,)/i, '').replace(/,\s*([A-Z]{2}),\s*(\d{5})/, ', $1 $2').split(', ').map((x) => (/^[A-Z]{2}(\s+\d{5}.*)?$/.test(x) ? x : titled(x))).join(', ');
  const m = /^(\d{5}), (.+)$/.exec(s);
  return m ? `Near ${m[2]} ${m[1]} (no street address here)` : s;
}
/** Names as people say them: "MIAMI BEACH, CITY OF", "NEW YORK (C) - TALLMAN ISLAND" and "TOWN OF BAR HARBOR- WATER DIVISION". */
function named(raw: string): string {
  const kinds: Record<string, string> = { C: 'City', T: 'Town', V: 'Village' }, turn = (kind: string, n: string, rest: string) => `${kind} of ${n}${rest ? `, ${rest}` : ''}`;
  return titled(raw.trim()).replace(/^(.+?), (city|town|village|borough|county) of\b[\s-]*(.*)$/i, (_, n: string, k: string, rest: string) => turn(upper1(k.toLowerCase()), n, rest))
    .replace(/^(.+?) \(([CTV])\)[\s-]*(.*)$/, (_, n: string, k: string, rest: string) => turn(kinds[k], n, rest)).replace(/([a-z])- (?=[A-Z])/, '$1, ');
}
/** A treatment plant's name with its abbreviation in words. */
const PLANT: [RegExp, string][] = [[/\b(?:S\.?T\.?P|POTW)\b\.?/i, 'sewage treatment plant'], [/\bWWTP\b/i, 'wastewater treatment plant'], [/\bWWTF\b/i, 'wastewater treatment facility'], [/\bWPCP\b/i, 'water pollution control plant'], [/\bWPCF\b/i, 'water pollution control facility'], [/\bWRP\b/i, 'water reclamation plant'], [/\bWRF\b/i, 'water reclamation facility'], [/\bWWTW\b/i, 'wastewater treatment works']];
const plant = (raw: string) => PLANT.reduce((t, [k, word]) => t.replace(k, word), named(raw));
const KIND_LABEL: Record<OwnerGroup['kind'], string> = { water: 'Water', sewer: 'Sewer', electric: 'Electric', gas: 'Gas' };
const ownerRow = (kind: OwnerGroup['kind'], o: Owner): ReportRow => ({ label: KIND_LABEL[kind], value: named(o.name), ...(o.note ? { note: upper1(o.note) } : {}), ...(o.phone ? { phone: o.phone } : {}), ...(o.website ?? o.report ? { url: o.website ?? o.report } : {}) });

/** The state's rules; the address itself names the state when the place lookup did not answer. */
function centersFor(all: DigCenter[], place: Place | null): DigCenter[] {
  const county = place?.county?.replace(/ (County|Parish|Borough)$/, '') ?? '', city = place?.city ?? '';
  const hit = all.length > 1 && (county || city) ? all.find((c) => c.counties?.includes(county) || c.cities?.includes(city)) ?? all.find((c) => !c.counties && !c.cities) : undefined;
  return hit ? [{ ...hit, area: undefined }] : all;
}
function digSection(p: Parts, address: string | undefined): ReportSection {
  const code = p.place?.code ?? /,\s*([A-Z]{2})\b(?:\s+\d{5}(?:-\d{4})?)?(?:,|$)/.exec(address ?? '')?.[1], rules = code ? DIG_811[code] : undefined;
  const ticket = [address, p.place?.crossing && `closest intersection ${p.place.crossing}`, `coordinates ${p.at.map((n) => n.toFixed(5)).join(', ')}`].filter(Boolean).join('; ');
  const always: ReportRow[] = [
    { label: 'Private lines', value: '811 usually marks only lines that utility companies own. Sewer laterals, sprinklers, yard lights, propane and lines past the meter belong to the property owner: hire a private locator for those.' },
    { label: 'For the ticket', value: `${upper1(ticket)}.` },
  ];
  if (!rules) return { id: 'dig', title: 'Before you dig', rows: [{ label: 'Call or click', value: 'Call 811 from anywhere in the United States before any digging', phone: '811', url: 'https://811beforeyoudig.com/' }, ...always] };
  return { id: 'dig', title: `Before you dig in ${rules.state}`, note: `Rules as listed by the ${DIG_811_SOURCE.name.split(',')[0]} on ${DIG_811_SOURCE.read}. State laws change: confirm with the 811 center.`, rows: [
    ...centersFor(rules.centers, p.place).map((c): ReportRow => ({ label: 'Call or click', value: c.area ? `${c.name} (${c.area})` : c.name, phone: c.phone, url: c.url })),
    { label: 'How early', value: upper1(rules.notice) }, { label: 'Marks are good for', value: rules.marks }, { label: 'Dig by hand near marks', value: upper1(rules.zone) },
    ...(rules.premark ? [{ label: 'Mark your dig area', value: 'This state requires you to mark where you will dig before the locators come.' }] : []), ...always,
  ] };
}

export function composeReport(p: Parts): AddressReport {
  const raw = p.label ?? p.property?.address, address = raw && addressText(raw), silent: string[] = [], sections: ReportSection[] = [];
  const groups = p.owners ?? [], b = p.property?.building, place = p.place, found = p.closest?.closest ?? {};
  if (!p.closest) silent.push('pipe and line records');
  if (!p.owners || groups.some((g) => g.error)) silent.push('utility service areas');
  if (!p.companies) silent.push('phone, cable and fiber companies');
  if (!p.property || p.property.buildingError) silent.push('building record');
  if (!p.soil) silent.push('soil survey');
  if (!p.flood) silent.push('flood map');
  if (!p.tanks) silent.push('fuel tank list');

  // ---- closest records
  const on = [...MAIN, ...ALSO].flatMap((k) => found[k] ?? []), missing = MAIN.filter((k) => !found[k]);
  const records: ReportRow[] = on.map((n) => recordRow(n, p.at, !!b));
  if (!p.closest) records.push({ label: 'Record search', value: 'The record search did not finish. Open this address again in a minute.' });
  else if (missing.length) {
    const quiet = missing.filter((k) => ['gas', 'electric', 'telecom'].includes(k)), city = missing.filter((k) => !quiet.includes(k));
    records.push({ label: 'Not on public record', value: [`No published record within 5 miles: ${missing.map((k) => LABEL[k].toLowerCase()).join('; ')}. That does not mean nothing is there.`,
      quiet.length ? 'Companies rarely publish these lines; 811 has them marked.' : '', city.length ? 'Ask the city or county public works office for its water, sewer and drain maps.' : ''].filter(Boolean).join(' ') });
  }
  const SILENT: Record<NearKind, string> = { water: 'water', sewer: 'sewer', storm: 'storm drain', gas: 'gas and pipeline', electric: 'electric', telecom: 'phone, cable and fiber', well: 'well', septic: 'septic' };
  const lost = p.closest?.silent ?? [];

  // ---- who serves
  const serves: ReportRow[] = [];
  /** A main on record this close names the owner better than a service map with a hole in it. */
  const beside = (kind: OwnerGroup['kind']) => { const n = found[kind]; return n && n.distanceM <= NEAR_M && n.record.g.t === 'l' && !passing(n) ? n : undefined; };
  const publisher = (n: Near) => (place?.state && n.provider.endsWith(`, ${place.state}`) ? n.provider.slice(0, -place.state.length - 2) : n.provider);
  const publishes = (n: Near) => (onIt(n.distanceM) ? `Publishes the ${lower1(noun(n))} on record here.` : `Publishes the ${lower1(noun(n))} on record ${far(n.distanceM)} away.`);
  for (const kind of ['water', 'sewer', 'electric', 'gas'] as const) {
    const g = groups.find((x) => x.kind === kind);
    if (!g || g.error) { if (p.owners) serves.push({ label: KIND_LABEL[kind], value: 'The service area map did not answer. Open this address again in a minute.' }); continue; }
    const n = beside(kind);
    if (!g.owners.length) serves.push(n ? { label: KIND_LABEL[kind], value: publisher(n), note: `${publishes(n)} No service area map covers this spot.` } : { label: KIND_LABEL[kind], value: NOBODY[kind] });
    else if (kind === 'sewer') { // the map names the treatment plant; the pipes belong to the city or district
      const [o] = g.owners, to = list([...new Set(g.owners.slice(0, 2).map((x) => plant(x.name)))], 'or');
      serves.push(n ? { label: KIND_LABEL.sewer, value: publisher(n), note: `${publishes(n)} The sewage goes to ${to}.` } : { label: KIND_LABEL.sewer, value: to, note: `The plant that takes the sewage, not the owner of the pipes.${o.note ? ` ${upper1(o.note)}.` : ''}`, ...(o.website ?? o.report ? { url: o.website ?? o.report } : {}) });
    } else {
      const [first, ...rest] = rightful(g.owners, kind === 'electric' || kind === 'gas' ? found[kind] : undefined), row = ownerRow(kind, first), w = kind === 'water' ? p.water : null;
      const note = [row.note && `${row.note}.`,
        w?.people && `Serves about ${round(w.people)} people${w.connections ? ` through ${round(w.connections)} connections` : ''}.`, w?.from && `Water comes from ${w.from}.`,
        rest.length && `Service maps overlap here. It could also be ${list(rest.slice(0, 3).map((o) => `${named(o.name)}${o.phone ? ` at ${o.phone}` : ''}`), 'or')}.`].filter(Boolean).join(' ');
      serves.push({ ...row, ...(w?.phone && !row.phone ? { phone: w.phone } : {}), ...(note ? { note } : {}) });
    }
  }
  const wired = p.companies?.companies ?? [];
  if (p.companies) serves.push(wired.length
    ? { label: LABEL.telecom, value: list(wired.slice(0, 8).map((c) => `${company(c.name)} (${wires(c)})`)) + (wired.length > 8 ? ` and ${wired.length - 8} more` : ''), note: `These companies report wired service to addresses in this block, so expect their lines in the street, on poles or in the yard. FCC filing of ${day(p.companies.asOf)}.` }
    : { label: LABEL.telecom, value: 'No company reports wired service to an address in this block.', note: `Lines can still pass through. FCC filing of ${day(p.companies.asOf)}.` });

  // ---- summary
  const say = (n: Near) => `${lower1(noun(n))} (${onIt(n.distanceM) ? spot(!!b) : far(n.distanceM)})`, by = [...on].sort((x, y) => x.distanceM - y.distanceM);
  const close = by.filter((n) => n.distanceM <= NEAR_M).map(say), away = by.filter((n) => n.distanceM > NEAR_M).map(say);
  const by2 = new Map<string, string[]>();
  for (const g of groups) {
    const line = g.error ? undefined : beside(g.kind), sewer = g.kind === 'sewer';
    if (!g.owners[0] && !line) continue;
    const name = line && (sewer || !g.owners[0]) ? publisher(line) : sewer ? plant(g.owners[0].name) : named(rightful(g.owners, g.kind === 'electric' || g.kind === 'gas' ? found[g.kind] : undefined)[0].name);
    by2.set(name, [...(by2.get(name) ?? []), sewer && !line ? 'sewage' : g.kind]);
  }
  const served = [...by2].map(([n, k]) => `${n} (${list(k)})`);
  if (wired.length) served.push(`${wired.length > 3 ? `${wired.slice(0, 3).map((c) => company(c.name)).join(', ')} and ${wired.length - 3} more` : list(wired.map((c) => company(c.name)))} (phone, cable or fiber)`);
  const unpublished = served.length ? 'The companies below serve this address and likely have lines here' : 'Lines nobody publishes can still be here';
  const recordText = !p.closest ? 'The record search did not finish. Open this address again in a minute.'
    : close.length ? `Within 500 ft: ${list(close)}.${away.length ? ` Farther away: ${list(away)}.` : ''}`
    : away.length ? `Closest: ${list(away)}. ${unpublished}${served.length ? ' that they do not publish' : ''}: 811 has them marked.`
    : `No company publishes a pipe or line within 5 miles of here. ${unpublished}: 811 has them marked.`;
  const where = [place?.city, place?.county, place?.state].filter(Boolean).join(', ');
  const soil = p.soil?.find((f) => f.label === 'Soil')?.value, flood = p.flood?.[0]?.value, end = (s: string) => (/[.!]$/.test(s) ? s : `${s}.`);
  const dig = digSection(p, address), centers = dig.rows.filter((r) => r.label === 'Call or click'), notice = dig.rows.find((r) => r.label === 'How early')?.value;
  const summary: ReportRow[] = [
    { label: 'Location', value: where ? `${where}.${place?.crossing ? ` Closest intersection: ${place.crossing}.` : ''}` : `${address ?? 'Coordinates'}: ${p.at.map((n) => n.toFixed(5)).join(', ')}.` },
    { label: 'On public record', value: recordText },
    ...(served.length ? [{ label: 'Served by', value: `${served.join(', ')}.` }] : []),
    ...(soil || flood ? [{ label: 'Ground', value: [soil && end(soil), flood && `Flood: ${end(lower1(flood))}`].filter(Boolean).join(' ') }] : []),
    { label: 'Before you dig', value: notice ? `Contact ${list(centers.map((r) => r.value.replace(/ \(.*$/, '')), 'or')} at ${centers.length > 1 ? '811' : centers[0].phone} before any digging. Notice needed: ${lower1(notice)}.` : 'Call 811 from anywhere in the United States before any digging.' },
  ];
  sections.push({ id: 'summary', title: 'Summary', rows: summary }, { id: 'records', title: 'Closest pipes and lines on public record', rows: records, ...(lost.length ? { note: `Some ${list(lost.map((k) => SILENT[k]))} records did not answer, so something closer may be missing.` } : {}) });
  if (serves.length) sections.push({ id: 'serves', title: 'Who serves this address', rows: serves });

  // ---- property
  const property: ReportRow[] = [], h = p.homes;
  if (b) property.push({ label: b.contains ? 'Building' : 'Closest building', value: [b.use ? upper1(b.use.replace(/\s-\s/g, '-').toLowerCase()) : 'Use not on record', b.areaSqFt && `${b.areaSqFt.toLocaleString('en-US')} sq ft footprint`, b.heightM && `about ${Math.round(b.heightM * 3.28084)} ft tall`, b.imaged && `seen in imagery from ${b.imaged.slice(0, 4)}`].filter(Boolean).join(', ') });
  else if (p.property && !p.property.buildingError) property.push({ label: 'Building', value: 'No building on record at this spot' });
  if (h?.built) property.push({ label: 'Homes around it', value: `Built ${h.built === 1939 ? 'in 1939 or earlier' : `around ${h.built}`} (the middle year for the neighborhood)`, ...(h.built < 1986 ? { note: 'Water service lines and solder put in before 1986 can contain lead.' } : {}) });
  if (h && h.homes >= 20) {
    const fuel = ([[h.electric, 'electricity'], [h.gas, 'gas from street mains'], [h.bottled, 'tank gas'], [h.oil, 'fuel oil']] as [number, string][]).filter(([n]) => n > 0).sort((x, y) => y[0] - x[0]), rest = 100 - h.electric - h.gas - h.bottled - h.oil;
    if (rest >= 5) fuel.push([rest, 'wood or another fuel']);
    const note = [h.gas >= 25 && 'Expect gas mains and service lines here even where none is on record.', h.bottled >= 10 && 'Watch for buried propane lines and tanks, which 811 does not mark.', h.oil >= 10 && 'Watch for buried heating oil tanks.'].filter(Boolean).join(' ');
    if (fuel.length) property.push({ label: 'Heating around it', value: fuel.map(([n, f], i) => (i ? `${n}% ${f}` : `${n}% of homes use ${f}`)).join(', '), ...(note ? { note } : {}) });
  }
  if (property.length) sections.push({ id: 'property', title: 'Property and neighborhood', rows: property });
  const ground = [...(p.soil ?? []), ...(p.flood ?? []), ...(p.tanks ?? [])];
  if (ground.length) sections.push({ id: 'ground', title: 'Ground conditions', rows: ground });
  sections.push(dig);
  const gave = (...kinds: OwnerGroup['kind'][]) => groups.some((g) => kinds.includes(g.kind) && !g.error && g.owners.length > 0);
  const providers = ([
    [p.companies, SERVICE_SOURCE], [p.homes ?? place, 'U.S. Census Bureau'], [p.soil, 'USDA Natural Resources Conservation Service'], [p.flood ?? b, 'FEMA'],
    [gave('water', 'sewer') || p.water || p.tanks, 'U.S. Environmental Protection Agency'], [gave('electric', 'gas'), 'Homeland Infrastructure Foundation-Level Data (HIFLD)'], [p.label ?? place?.crossing, 'Esri'],
  ] as [unknown, string][]).filter(([used]) => used).map(([, name]) => name);
  return { at: p.at, ...(address ? { address } : {}), asOf: p.today, sections, silent, providers };
}

/** The same report as plain text, for the assistant to answer from. */
export const reportText = (r: AddressReport) => [r.address && `Address: ${r.address}`, ...r.sections.map((s) => [`${s.title}:`, ...s.rows.map((x) => `- ${x.label}: ${[x.value, x.phone && `Phone ${x.phone}.`, x.note].filter(Boolean).join(' ')}`), s.note].filter(Boolean).join('\n')), r.silent.length && `Did not answer: ${r.silent.join(', ')}.`].filter(Boolean).join('\n\n');

const LIMIT_MS = 14_000;
const within = <T>(p: Promise<T>, ms = LIMIT_MS): Promise<T | null> => {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p.catch((e) => { console.warn('[address-report]', (e as Error).message); return null; }), new Promise<null>((r) => { t = setTimeout(() => r(null), ms); })]).finally(() => clearTimeout(t));
};
const memory = new Map<string, { until: number; report: Promise<AddressReport> }>();
/** `near`: how far from the point a building may be and still be the one meant, in meters. */
export function addressReport(at: LatLng, o: { label?: string; near?: number } = {}): Promise<AddressReport> {
  const key = `${at.map((n) => n.toFixed(6)).join()}|${o.label ?? ''}|${o.near ?? 0}`, had = memory.get(key);
  if (had && had.until > Date.now()) return had.report;
  const property = within(propertyAt(at[0], at[1], o.near ?? 0));
  // Distances are measured from the building's walls, as on the map. A slow building record does not hold up the search.
  const outline = Promise.race([property, new Promise<null>((r) => { setTimeout(() => r(null), 3000); })]).then((x) => x?.building?.ring);
  const place = within(placeAt(...at)), block = place.then((p) => p?.block), owned = within(ownersAt(...at)), water = owned.then((g) => g?.find((x) => x.kind === 'water')?.owners[0]?.id);
  const run = async () => {
    const [found, owners, where, closest, companies, homes, system, soil, flood, tanks] = await Promise.all([
      property, owned, place, within(outline.then((ring) => closestOf(at, sourcesNear(at), { outline: ring })), 16_000),
      within(block.then((b) => (b ? companiesAt(b) : null))), within(block.then((b) => (b ? homesAt(b) : null))), within(water.then((id) => (id ? waterFactsOf(id) : null)), 8000), within(soilAt(...at)), within(floodAt(...at)), within(tanksAt(...at)),
    ]);
    return composeReport({ at, today: new Date().toISOString().slice(0, 10), label: o.label, property: found, owners, place: where, closest, companies, homes, water: system, soil, flood, tanks });
  };
  const report = run();
  // A report with something missing is made again next time instead of being kept.
  report.then((r) => { if (r.silent.length) memory.delete(key); }, () => memory.delete(key));
  if (memory.size > 200) memory.delete(memory.keys().next().value!);
  memory.set(key, { until: Date.now() + 600_000, report });
  return report;
}
