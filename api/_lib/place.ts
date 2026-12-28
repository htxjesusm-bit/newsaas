/**
 * Where an address is: city or township, county, state, 2020 census block (the key to who offers phone, cable and fiber
 * there) and the closest street intersection, which every 811 ticket asks for. Census Bureau geocoder and Esri's public
 * address lookup, shown only and never stored.
 */
import { fetchJson } from './publicGis.js';

const CENSUS = 'https://geocoding.geo.census.gov/geocoder/geographies/coordinates';
const ESRI = 'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode';

/** `outside`: outside every city and village. */
export interface Place { block?: string; city?: string; outside?: true; county?: string; state?: string; code?: string; crossing?: string }
interface Area { GEOID?: string; NAME?: string; STUSAB?: string }
type Census = { result?: { geographies?: Record<string, Area[]> } } | null;
type Esri = { address?: Record<string, string>; error?: unknown } | null;

/** "Houston city" and "Nashville-Davidson metropolitan government (balance)" as people say them. */
const plain = (n?: string) => n?.replace(/\s(city and borough|metropolitan government|unified government|consolidated government|urban county|city|town|village|borough|municipality|corporation)( \(balance\))?$/, '');
/** Census divisions made only for counting are no place anyone knows. */
const GOVERNS = /\s(township|town|borough|plantation|charter township|barrio|barrio-pueblo|city|village|gore|grant|location|purchase)$/;

export function placeFrom(census: Census, crossing: Esri, address: Record<string, string> | null = null): Place {
  const g = census?.result?.geographies ?? {}, first = (k: string) => g[k]?.[0];
  const state = first('States'), out: Place = {};
  const cross = crossing?.address?.Address;
  if (state) {
    const place = plain(first('Incorporated Places')?.NAME), sub = first('County Subdivisions')?.NAME;
    out.block = first('Census Blocks')?.GEOID; out.county = first('Counties')?.NAME; out.state = state.NAME; out.code = state.STUSAB;
    out.city = place ?? (sub && GOVERNS.test(sub) ? sub.replace(/ (town|city|village|borough)$/, '').replace(/ (charter )?township$/, ' Township') : undefined);
    if (!place) out.outside = true;
  } else if (address?.RegionAbbr) {
    out.city = address.City; out.county = address.Subregion; out.state = address.Region; out.code = address.RegionAbbr;
  }
  if (cross && / & /.test(cross)) out.crossing = cross;
  return out;
}

const quiet = (u: string, ms: number) => fetchJson(u, {}, 200_000, ms, 0).catch(() => null);
export async function placeAt(lat: number, lng: number): Promise<Place> {
  const at = { location: `${lng},${lat}`, outSR: '4326', f: 'json' };
  const [census, crossing, address] = await Promise.all([
    quiet(`${CENSUS}?${new URLSearchParams({ x: String(lng), y: String(lat), benchmark: 'Public_AR_Current', vintage: 'Census2020_Current', layers: 'Census Blocks,Counties,Incorporated Places,States,County Subdivisions', format: 'json' })}`, 7000),
    quiet(`${ESRI}?${new URLSearchParams({ ...at, featureTypes: 'StreetInt' })}`, 5000),
    quiet(`${ESRI}?${new URLSearchParams(at)}`, 5000),
  ]);
  return placeFrom(census as Census, crossing as Esri, (address as Esri)?.address ?? null);
}
