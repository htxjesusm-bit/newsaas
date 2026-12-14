/**
 * Places for the AI search agent: address, intersection, ZIP, city or county to a position (Esri World Geocoder,
 * results used for the search and not stored). Positions are approximate and labelled so.
 */
import { fetchJson } from '../publicGis.js';
import type { LatLng, ResultInput } from './types.js';

export type Get = (url: string) => Promise<unknown>;
const defaultGet: Get = (u) => fetchJson(u, {}, 8_000_000, 15_000, 1);

/** Address, place, ZIP, city or county to a position (Esri World Geocoder, not stored). Positions are approximate. */
export async function geocode(query: string, get: Get = defaultGet): Promise<ResultInput[]> {
  const d = await get(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?${new URLSearchParams({ f: 'json', singleLine: query.slice(0, 200), maxLocations: '3', countryCode: 'USA', outFields: 'Match_addr,Addr_type,Subregion,Region,Postal' })}`) as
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
