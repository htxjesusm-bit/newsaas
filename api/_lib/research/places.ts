/**
 * Places for the AI search agent: address, intersection, ZIP, city or county to a position (Esri World Geocoder,
 * results used for the search and not stored). Positions are approximate and labelled so.
 */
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

const STREET = '(?:st|street|ave|avenue|rd|road|dr|drive|blvd|boulevard|ln|lane|ct|court|pl|place|way|pkwy|parkway|hwy|highway|fwy|freeway|cir|circle|ter|terrace|trl|trail|loop|sq|square|fm|rm|cr|sh|us)';
// "12 inch mains on this street" and "50 feet of the road" are not addresses.
const NOT = '(?!(?:inch|inches|in|ft|feet|foot|m|meters|miles?|mains|pipes|lines|records|this|that|my|each|every)\\b)';
const ADDRESS = new RegExp(`\\b\\d{1,6}\\s+(?:${NOT}[\\w.'-]+\\s+){0,6}?${STREET}\\b\\.?[^?!;\\n]{0,80}`, 'i');
/** A street address written in a question ("water mains near 901 Bagby St, Houston, TX?"), if there is one. */
export const addressIn = (text: string): string | undefined => ADDRESS.exec(text)?.[0].trim().replace(/[.,]+$/, '');

const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const FILLER = new Set(['to', 'the', 'of', 'near', 'at', 'in', 'on', 'north', 'south', 'east', 'west', 'n', 's', 'e', 'w']);
/**
 * One place, or undefined when the user has to say which: the best matches are more than a kilometer apart, or the
 * best one is on another street (the geocoder answers "2625 Farm to Market Road" with "2625 Market St").
 */
export function onePlace(query: string, found: ResultInput[]): ResultInput | undefined {
  const [best, ...rest] = found;
  if (best?.geometry?.kind !== 'point') return undefined;
  const score = (r: ResultInput) => Number(/score (\d+)/.exec(r.subtitle ?? '')?.[1] ?? 0);
  if (score(best) < 90) return undefined;
  const at = best.geometry.at, name = new Set(words(best.title));
  if (/^\s*\d/.test(query)) {
    const first = words(query.split(',')[0]).slice(1).find((w) => !FILLER.has(w) && !new RegExp(`^${STREET}$`).test(w));
    if (first && !name.has(first) && !(first === 'farm' && name.has('fm'))) return undefined;
  }
  // Only a match with as many of the words typed is a rival ("FM 1960 Rd W" beats "FM 1960 Rd").
  const typed = [...new Set(words(query))], hits = (r: ResultInput) => { const t = new Set(words(r.title)); return typed.filter((w) => t.has(w)).length; };
  const far = rest.some((r) => r.geometry?.kind === 'point' && score(best) - score(r) < 3 && hits(r) >= hits(best)
    && Math.hypot((r.geometry.at[0] - at[0]) * 111, (r.geometry.at[1] - at[1]) * 111 * Math.cos((at[0] * Math.PI) / 180)) > 1);
  return far ? undefined : best;
}
