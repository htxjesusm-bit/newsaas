/**
 * Places for the AI search agent: address, intersection, ZIP, city or county to a position (Esri World Geocoder,
 * results used for the search and not stored). Positions are approximate and labelled so.
 */
import { DIG_811 } from '../../../src/config/dig811.js';
import { fetchJson } from '../publicGis.js';
import type { LatLng, ResultInput } from './types.js';

export type Get = (url: string) => Promise<unknown>;
const defaultGet: Get = (u) => fetchJson(u, {}, 8_000_000, 15_000, 1);

/**
 * Address, place, ZIP, city or county to a position (Esri World Geocoder, not stored). Positions are approximate.
 * `near` (the map or the last area) finds an address typed without its city; the closest places come first.
 */
export async function geocode(query: string, get: Get = defaultGet, near?: LatLng): Promise<ResultInput[]> {
  const d = await get(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?${new URLSearchParams({ f: 'json', singleLine: query.slice(0, 200), maxLocations: '6', countryCode: 'USA', ...(near ? { location: `${near[1].toFixed(3)},${near[0].toFixed(3)}` } : {}), outFields: 'Match_addr,Addr_type,Subregion,Region,Postal' })}`) as
    { candidates?: { address: string; score: number; location: { x: number; y: number }; attributes: Record<string, string>; extent?: { xmin: number; ymin: number; xmax: number; ymax: number } }[] };
  return (d.candidates ?? []).filter((c) => c.score >= 80).map((c) => ({
    kind: 'place' as const, title: c.address, subtitle: `Match: ${c.attributes.Addr_type ?? 'place'} (score ${Math.round(c.score)})`,
    geometry: { kind: 'point' as const, at: [Math.round(c.location.y * 1e6) / 1e6, Math.round(c.location.x * 1e6) / 1e6] as LatLng },
    location: [c.attributes.Subregion, c.attributes.Region, c.attributes.Postal].filter(Boolean).join(', ') || undefined,
    dates: [], sourceName: 'Esri World Geocoder', verification: 'Geocoded position', trust: 'approximate' as const,
    confidence: c.attributes.Addr_type === 'PointAddress' ? 'Address point; typically within a parcel.' : 'Approximate: the center of a street range, ZIP, city or county.', missing: [],
    attributes: { 'Match type': c.attributes.Addr_type ?? '', ...(c.extent ? { 'Area (W,S,E,N)': [c.extent.xmin, c.extent.ymin, c.extent.xmax, c.extent.ymax].map((v) => v.toFixed(4)).join(', ') } : {}) },
  }));
}

const STREET = '(?:st|street|ave|avenue|rd|road|dr|drive|blvd|boulevard|ln|lane|ct|court|pl|place|way|pkwy|parkway|hwy|highway|fwy|freeway|cir|circle|ter|terrace|trl|trail|loop|sq|square|plz|plaza|broadway|pike|tpke|turnpike|expy|expressway|rte|route|alley|cove|crossing|fm|rm|cr|sh|us)';
/** House numbers, also "45-10" (Queens), "N6054" and "W223N2826" (Wisconsin). */
const HOUSE = '(?:[NSEW]\\d{1,5}\\s?[NSEW]\\d{1,5}|[NSEW]?\\d{1,6}(?:-\\d{1,5})?)';
// "12 inch mains on this street" and "50 feet of the road" are not addresses.
const NOT = '(?!(?:inch|inches|in|ft|feet|foot|m|meters|miles?|mains|pipes|lines|records|degrees|this|that|my|each|every)\\b)';
const ADDRESS = new RegExp(`\\b${HOUSE}\\s+(?:${NOT}[^\\s,?!;&]+\\s+){0,6}?${STREET}\\b\\.?[^?!;\\n]{0,80}`, 'i');
/** An address ends at its state or ZIP code ("... TX 77002 and how deep is it"). In "5th St NE" the NE is a direction. */
const END = new RegExp(`^.*?(?:,\\s*NE|[,\\s](?:${Object.keys(DIG_811).filter((c) => c !== 'NE').join('|')}))(?:\\s+\\d{5}(?:-\\d{4})?)?(?=$|[\\s,.])|^.*?\\D\\d{5}(?:-\\d{4})?(?=$|\\s)`);
/** A street address written in a question ("water mains near 901 Bagby St, Houston, TX?"), if there is one. */
export function addressIn(text: string): string | undefined {
  const found = ADDRESS.exec(text)?.[0].trim();
  return found && (END.exec(found)?.[0] ?? found).replace(/[.,]+$/, '');
}
const AFTER = new RegExp(`\\b(?:at|near|by|around|for|under|below|to|is)\\s+(${HOUSE}\\s+${NOT}[^?!;\\n]{3,80})$`, 'i');
const WHOLE = new RegExp(`^${HOUSE}\\s+${NOT}\\S|\\S\\s+(?:&|and|at|/)\\s+\\S`, 'i'), ASKS = /\b(?:what|where|who|how|which|show|find|list|any|are|is|does|do|can|pipes?|mains?|lines?|records?)\b/i;
/** What may name a place without a word for "street": "gas near 5400 westheimer houston", "Broadway & W 42nd St, New York". */
function placeText(text: string): string | undefined {
  const plain = text.trim().replace(/[?.!\s]+$/, '');
  return addressIn(text) ?? AFTER.exec(plain)?.[1] ?? (plain.split(/\s+/).length <= 10 && WHOLE.test(plain) && !ASKS.test(plain) ? plain : undefined);
}
/** Three decimals or more, inside the US: sizes and version numbers are not places. */
export function coordsIn(text: string): LatLng | undefined {
  const m = /(?<![\d.])(-?\d{1,2}\.\d{3,})\s*°?\s*N?[,\s]+(-?\d{2,3}\.\d{3,})\s*°?\s*(W\b)?/i.exec(text);
  if (!m) return undefined;
  const lat = Number(m[1]), lng = m[3] ? -Math.abs(Number(m[2])) : Number(m[2]);
  return lat > -15 && lat < 72 && ((lng > -180 && lng < -64) || (lng > 144 && lng < 147)) ? [lat, lng] : undefined;
}
const typeOf = (r: ResultInput) => r.attributes['Match type'] ?? '';
const isAddress = (r: ResultInput) => /^(PointAddress|Subaddress|StreetAddress|StreetAddressExt|StreetInt|StreetMidBlock|StreetBetween|DistanceMarker|BuildingName|Parcel)$/.test(typeOf(r));
/** One address, corner or building, not a whole road, city or ZIP code. */
export const isSpot = (r: ResultInput) => isAddress(r) || typeOf(r) === 'POI';

const SHORT: Record<string, string> = { highway: 'hwy', road: 'rd', street: 'st', saint: 'st', avenue: 'ave', boulevard: 'blvd', drive: 'dr', lane: 'ln', court: 'ct', place: 'pl', parkway: 'pkwy', square: 'sq', plaza: 'plz', route: 'rte', turnpike: 'tpke', north: 'n', south: 's', east: 'e', west: 'w', northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw', fort: 'ft', mount: 'mt' };
/** "5th Avenue" and "5 ave" are the same words, and so are "FM 1960" and "Farm-to-Market Road 1960". */
const words = (s: string) => (s.normalize('NFD').replace(/[\u0300-\u036fʻʼ'’`]/g, '').toLowerCase().replace(/farm[ -]to[ -]market(?: road| rd)?\b/g, 'fm').match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => SHORT[w] ?? w.replace(/^(\d+)(?:st|nd|rd|th)$/, '$1'));
const SIDES = new Set(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']), FILLER = new Set(['to', 'the', 'of', 'near', 'at', 'in', 'on', ...SIDES]);
const numbered = new RegExp(`^\\s*${HOUSE}\\s`, 'i'), kind = new RegExp(`^${STREET}$`);
const sides = (s: string) => words(s.split(',')[0]).filter((w) => SIDES.has(w));
const cityOf = (title: string) => { const p = title.split(', '); return p[p.length - (/^\d{5}/.test(p[p.length - 1]) ? 3 : 2)] ?? ''; };
/** The match is on the street that was typed: "2625 Farm to Market Road" is not "2625 Market St", and "1300 E" is not "1300 W". */
function sameStreet(query: string, r: ResultInput): boolean {
  const name = new Set(words(r.title)), typed = words(query.split(',')[0]).slice(numbered.test(query) ? 1 : 0).filter((w) => !FILLER.has(w)), said = sides(query), has = sides(r.title);
  const first = typed.find((w) => !kind.test(w)) ?? typed[0];
  return (!first || name.has(first)) && !(said.length && has.length && !has.some((d) => said.includes(d)));
}
const STATE = new RegExp(`(?:^|\\s)(?:${Object.entries(DIG_811).flatMap(([c, d]) => [c, d.state]).join('|')})?\\s*(?:\\d{5}(?:-\\d{4})?)?\\s*$`, 'i');
const townWas = (query: string, r: ResultInput) => ` ${words(query).join(' ')} `.includes(` ${words(cityOf(r.title)).join(' ')} `);
/** The town typed after the comma is the town of the match; without a comma, the town of the match was typed somewhere. */
function sameTown(query: string, r: ResultInput): boolean {
  const typed = words((query.split(',').slice(1).find((p) => !/^\s*(?:apt|unit|suite|ste|#)/i.test(p)) ?? '').replace(STATE, '')), title = words(r.title);
  return typed.length ? typed.every((w) => title.includes(w)) : townWas(query, r);
}
/** "Houston" typed as the city must not lead to a town in Houston County. (In New York, Queens and Bronx are counties.) */
function onlyCounty(query: string, r: ResultInput): boolean {
  const typed = words(query.split(',')[1] ?? '').filter((w) => w.length > 3)[0];
  return !!typed && !words(r.title).includes(typed) && words(r.location ?? '')[0] === typed && !/New York/.test(r.location ?? '');
}
const score = (r: ResultInput) => Number(/score (\d+)/.exec(r.subtitle ?? '')?.[1] ?? 0);
/**
 * One place, or undefined when the user has to say which: the best matches are more than a kilometer apart, or the best
 * one is on another street, lacks the house number or is in another town. The geocoder gives its full score when it
 * knows the town under another name (Hollywood is Los Angeles), and 98 or 99 for the town next door.
 */
export function onePlace<T extends ResultInput>(query: string, found: T[]): T | undefined {
  const house = numbered.test(query), corner = (r: ResultInput) => typeOf(r) === 'StreetInt';
  const [best, ...rest] = found.filter((r) => !(house || corner(r)) || sameStreet(query, r));
  if (best?.geometry?.kind !== 'point' || score(best) < 90 || onlyCounty(query, best) || (isAddress(best) && score(best) < 100 && !sameTown(query, best)) || (house && !words(best.title).includes(words(query)[0]))) return undefined;
  const at = best.geometry.at, typed = [...new Set(words(query))], hits = (r: ResultInput) => { const t = new Set(words(r.title)); return typed.filter((w) => t.has(w)).length; };
  // Only a match with as many of the words typed is a rival ("FM 1960 Rd W" beats "FM 1960 Rd"), in a town that was typed if one was.
  const rival = rest.some((r) => r.geometry?.kind === 'point' && r.title !== best.title && score(best) - score(r) < 3 && hits(r) >= hits(best) && (townWas(query, r) || !townWas(query, best))
    && Math.hypot((r.geometry.at[0] - at[0]) * 111, (r.geometry.at[1] - at[1]) * 111 * Math.cos((at[0] * Math.PI) / 180)) > 1);
  return rival ? undefined : best;
}

/** `near`: how far from the point the building meant may be, in meters. */
export interface Spot { at: LatLng; label?: string; near: number }
/** A place the user may have meant, and the same question about it. */
export interface Choice { label: string; question: string }
/** The one place a message names by address, corner or coordinates; or the choices, when its street has several. */
export async function spotIn(question: string, find: (query: string) => Promise<ResultInput[]>): Promise<{ spot?: Spot; choices: Choice[] }> {
  const typed = coordsIn(question), text = typed ? undefined : placeText(question);
  if (typed) return { spot: { at: typed, near: 12 }, choices: [] };
  const found = text ? await find(text) : [], one = text ? onePlace(text, found) : undefined;
  // A building known by its address ("500 West Madison") counts; "45 Degrees" is a restaurant.
  const building = !!one && typeOf(one) === 'POI' && numbered.test(one.title) && words(one.title).some((w) => SIDES.has(w) || kind.test(w));
  if (one?.geometry?.kind === 'point' && (isAddress(one) || building)) return { spot: { at: one.geometry.at, label: one.title, near: 40 }, choices: [] };
  if (!text || one) return { choices: [] };
  const fit = found.filter((r) => (isAddress(r) || typeOf(r) === 'StreetName') && score(r) >= 90 && sameStreet(text, r) && !onlyCounty(text, r)), inTown = fit.filter((r) => sameTown(text, r) && score(r) > score(fit[0]) - 4);
  return { choices: [...new Set((inTown.length ? inTown : fit).map((r) => r.title))].slice(0, 4).map((label) => ({ label, question: question.replace(text, label) })) };
}
