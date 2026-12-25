import type { LatLng } from '@/core/gis/types';
/**
 * MAP PROVIDER. Set VITE_MAPBOX_TOKEN (a PUBLIC "pk." token restricted to your domain) to use Mapbox street
 * and satellite tiles plus Mapbox address search. Without it the app falls back to the public OpenStreetMap
 * and Esri servers, which are for light/evaluation use only and are not licensed for a commercial product.
 * Custom tile servers: VITE_MAP_STREET_URL / VITE_MAP_SATELLITE_URL (+ _ATTRIBUTION).
 */
const env = import.meta.env;
const token = typeof env.VITE_MAPBOX_TOKEN === 'string' ? env.VITE_MAPBOX_TOKEN.trim() : '';
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '');

export interface TileSource {
  url: string; attribution: string; maxZoom: number; tileSize?: number; zoomOffset?: number;
  /** The closest zoom the source has pictures for, when the map goes closer (the default imagery then takes over, see imageryTiles.ts). */
  nativeZoom?: number;
  /** Transparent label/road layers drawn over the base (place names and streets on imagery and gray canvases). */
  overlays?: { url: string; maxZoom: number }[];
}

const mapbox = (style: string): TileSource => ({
  url: `https://api.mapbox.com/styles/v1/mapbox/${style}/tiles/512/{z}/{x}/{y}@2x?access_token=${token}`,
  attribution: '© Mapbox © OpenStreetMap contributors', maxZoom: 20, tileSize: 512, zoomOffset: -1,
});

export const MAP_PROVIDER: 'mapbox' | 'custom' | 'public' = token ? 'mapbox' : str(env.VITE_MAP_STREET_URL) ? 'custom' : 'public';

const publicTiles = (url: string, attribution: string, maxZoom = 19): TileSource => ({ url, attribution, maxZoom });
const custom = (k: string) => str((env as Record<string, unknown>)[`VITE_MAP_${k}_URL`]);
const customAttr = (k: string) => str((env as Record<string, unknown>)[`VITE_MAP_${k}_ATTRIBUTION`]);

export type BaseMapId = 'street' | 'satellite' | 'clarity' | 'aerial' | 'terrain' | 'dark' | 'light';
export const BASEMAPS: { id: BaseMapId; label: string; dark: boolean }[] = [
  { id: 'street', label: 'Streets', dark: false }, { id: 'satellite', label: 'Satellite', dark: true }, { id: 'clarity', label: 'Archive', dark: true }, { id: 'aerial', label: 'USGS aerial', dark: true }, { id: 'terrain', label: 'Terrain', dark: false },
  { id: 'light', label: 'Light', dark: false }, { id: 'dark', label: 'Dark', dark: true },
];
/** Opens on satellite imagery with road and place labels, where utilities read against what is on the ground. */
export const DEFAULT_BASEMAP: BaseMapId = 'satellite';

/** Pictures of the ground from different days and cameras: where one is cloudy or hazy, another is often clear. */
export const IMAGERY: { id: BaseMapId; label: string; about: string }[] = [
  { id: 'satellite', label: 'Satellite', about: 'The default pictures.' },
  { id: 'clarity', label: 'Archive', about: 'Older Esri pictures, chosen for being clear.' },
  { id: 'aerial', label: 'USGS aerial', about: 'Government photos, for street level. Closer in, Satellite is shown.' },
];

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const esri = (service: string) => `${ESRI}/${service}/MapServer/tile/{z}/{y}/{x}`;
const ESRI_ATTR = 'Esri, HERE, Garmin, USGS, © OpenStreetMap contributors';
// Labels and roads for imagery; place labels for the gray canvases (the canvases themselves have no text).
const HYBRID = [{ url: esri('Reference/World_Transportation'), maxZoom: 19 }, { url: esri('Reference/World_Boundaries_and_Places'), maxZoom: 19 }];

const LABELS_ATTR = `Labels © ${ESRI_ATTR}`;
const WORLD_ATTR = 'Esri, Vantor, Earthstar Geographics, and the GIS User Community (imagery) · Powered by Esri';
/** `blankTile=false`: where there is no picture this close, "not found" and not a gray "Map data not yet available" square. */
const photo = (url: string) => `${url}?blankTile=false`;
/** Credit of a source whose gaps the default imagery fills. */
const filled = (own: string) => `${own} · Where it has none: ${token ? '© Mapbox © Maxar' : custom('SATELLITE') ? customAttr('SATELLITE') || 'Custom imagery' : WORLD_ATTR} · ${LABELS_ATTR}`;

/** Esri World Imagery (Clarity): older pictures from Esri's archive, picked for being clear. Esri retires it in March 2028. */
const CLARITY: TileSource = { url: photo('https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'), attribution: filled('Archive imagery: Esri World Imagery (Clarity)'), maxZoom: 19, overlays: HYBRID };
/** USGS National Map imagery (mostly USDA NAIP aerial photos, US only): public domain. Capture dates vary by state
 * (typically 1–3 years old); the service does not report a date per tile. It has pictures to zoom 16 only. */
const USGS_AERIAL: TileSource = { url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', attribution: filled('Aerial: USDA, USGS The National Map: Orthoimagery, public domain; capture dates vary by state'), maxZoom: 19, nativeZoom: 16, overlays: HYBRID };

/** Basemap tiles. Mapbox when VITE_MAPBOX_TOKEN is set; otherwise custom URLs, then public evaluation servers. */
export const TILES: Record<BaseMapId, TileSource> = token
  ? { aerial: USGS_AERIAL, clarity: CLARITY, street: mapbox('streets-v12'), satellite: mapbox('satellite-streets-v12'), terrain: mapbox('outdoors-v12'), dark: mapbox('dark-v11'), light: mapbox('light-v11') }
  : {
      street: custom('STREET') ? publicTiles(custom('STREET'), customAttr('STREET')) : publicTiles(esri('World_Street_Map'), `© ${ESRI_ATTR}`),
      satellite: custom('SATELLITE') ? publicTiles(custom('SATELLITE'), customAttr('SATELLITE'))
        : { ...publicTiles(photo(esri('World_Imagery')), `${WORLD_ATTR} · ${LABELS_ATTR}`), overlays: HYBRID },
      aerial: USGS_AERIAL,
      clarity: CLARITY,
      terrain: custom('TERRAIN') ? publicTiles(custom('TERRAIN'), customAttr('TERRAIN')) : publicTiles(esri('World_Topo_Map'), `© ${ESRI_ATTR}`),
      // The gray canvases have real detail to zoom 16; closer in, tiles are enlarged (softer) under sharp labels.
      dark: custom('DARK') ? publicTiles(custom('DARK'), customAttr('DARK'))
        : { ...publicTiles(esri('Canvas/World_Dark_Gray_Base'), `© ${ESRI_ATTR}`, 16), overlays: [{ url: esri('Canvas/World_Dark_Gray_Reference'), maxZoom: 16 }] },
      light: custom('LIGHT') ? publicTiles(custom('LIGHT'), customAttr('LIGHT'))
        : { ...publicTiles(esri('Canvas/World_Light_Gray_Base'), `© ${ESRI_ATTR}`, 16), overlays: [{ url: esri('Canvas/World_Light_Gray_Reference'), maxZoom: 16 }] },
    };
export interface GeocodeHit { id: string; label: string; at: [number, number] }

/** US address search: Mapbox when configured, else OpenStreetMap Nominatim (low-volume use only). */
export async function geocode(q: string): Promise<{ hits: GeocodeHit[]; source: string }> {
  if (token) {
    const r = await fetch(`https://api.mapbox.com/search/geocode/v6/forward?country=us&limit=5&q=${encodeURIComponent(q)}&access_token=${token}`);
    if (!r.ok) throw new Error(String(r.status));
    const j: { features: { id: string; properties: { full_address?: string; name: string }; geometry: { coordinates: [number, number] } }[] } = await r.json();
    return { source: 'Mapbox', hits: j.features.map((f) => ({ id: f.id, label: f.properties.full_address ?? f.properties.name, at: [f.geometry.coordinates[1], f.geometry.coordinates[0]] })) };
  }
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=us&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(String(r.status));
  const j: { place_id: number; display_name: string; lat: string; lon: string }[] = await r.json();
  return { source: 'OpenStreetMap Nominatim', hits: j.map((x) => ({ id: String(x.place_id), label: x.display_name, at: [parseFloat(x.lat), parseFloat(x.lon)] })) };
}

/** An address suggestion while typing. Coordinates come with it (Mapbox) or from resolveSuggestion (Esri). */
export interface AddressSuggestion { id: string; label: string; at?: LatLng; magicKey?: string }

/**
 * Address autocomplete for the search box. Real geocoder suggestions only, never composed locally:
 * - Mapbox Geocoding v6 (autocomplete) when VITE_MAPBOX_TOKEN is set;
 * - otherwise the Esri World Geocoding Service suggest operation, which is made for search-as-you-type and is used
 *   here for display only (results are not stored). Nominatim's usage policy forbids autocomplete, so it is kept
 *   for explicit searches (geocode above).
 * Results are biased toward the map center so nearby streets come first. `kind` limits them to street addresses or cities.
 */
export async function suggestAddresses(q: string, near: LatLng | null, signal?: AbortSignal, kind?: 'address' | 'city'): Promise<{ hits: AddressSuggestion[]; source: string }> {
  const text = q.trim();
  if (text.length < (kind === 'city' ? 2 : 3)) return { hits: [], source: '' };
  if (token) {
    const prox = near ? `&proximity=${near[1].toFixed(4)},${near[0].toFixed(4)}` : '';
    const r = await fetch(`https://api.mapbox.com/search/geocode/v6/forward?country=us&autocomplete=true&limit=6${kind ? `&types=${kind === 'city' ? 'place' : 'address'}` : ''}${prox}&q=${encodeURIComponent(text)}&access_token=${token}`, { signal });
    if (!r.ok) throw new Error(String(r.status));
    const j: { features: { id: string; properties: { full_address?: string; name: string }; geometry: { coordinates: [number, number] } }[] } = await r.json();
    return { source: 'Mapbox', hits: j.features.map((f) => ({ id: f.id, label: f.properties.full_address ?? f.properties.name, at: [f.geometry.coordinates[1], f.geometry.coordinates[0]] as LatLng })) };
  }
  const loc = near ? `&location=${near[1].toFixed(4)},${near[0].toFixed(4)}` : '';
  const r = await fetch(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/suggest?f=json&countryCode=USA&maxSuggestions=6${kind ? `&category=${kind === 'city' ? 'City' : 'Address'}` : ''}${loc}&text=${encodeURIComponent(text)}`, { signal });
  if (!r.ok) throw new Error(String(r.status));
  const j: { suggestions?: { text: string; magicKey: string; isCollection: boolean }[]; error?: { message: string } } = await r.json();
  if (j.error) throw new Error(j.error.message);
  return { source: 'Esri World Geocoder', hits: (j.suggestions ?? []).filter((s) => !s.isCollection).map((s) => ({ id: s.magicKey, label: s.text.replace(/, USA(?=$| \()/, ''), magicKey: s.magicKey })) };
}

/**
 * Coordinates of an address that will be SAVED with a record. Esri's and Mapbox's keyless/temporary geocoding results
 * may be shown but not stored, so this one explicit lookup goes to OpenStreetMap Nominatim, whose results may be kept.
 * Null when it has no match: the coordinates are then left empty, never estimated.
 */
export async function locateForRecord(address: string, signal?: AbortSignal): Promise<LatLng | null> {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q=${encodeURIComponent(address)}`, { headers: { Accept: 'application/json' }, signal });
  if (!r.ok) throw new Error(String(r.status));
  const j: { lat: string; lon: string }[] = await r.json();
  return j[0] ? [parseFloat(j[0].lat), parseFloat(j[0].lon)] : null;
}

/** Coordinates for a suggestion (Esri suggestions carry a key, not a position). */
export async function resolveSuggestion(s: AddressSuggestion, signal?: AbortSignal): Promise<LatLng | null> {
  if (s.at) return s.at;
  if (!s.magicKey) return null;
  const r = await fetch(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?f=json&maxLocations=1&magicKey=${encodeURIComponent(s.magicKey)}&SingleLine=${encodeURIComponent(s.label)}`, { signal });
  if (!r.ok) throw new Error(String(r.status));
  const j: { candidates?: { location: { x: number; y: number }; score: number }[] } = await r.json();
  const c = j.candidates?.[0];
  return c ? [c.location.y, c.location.x] : null;
}

/**
 * 3D MAP: elevation, turned on by the map's 3D button.
 * - Terrain: AWS Terrain Tiles (Mapzen "terrarium" elevation, open data on the AWS Registry of Open Data; free, no key).
 *   Override with VITE_MAP_DEM_URL (a terrarium-encoded PNG tile template).
 * No building blocks are drawn, so nothing covers the satellite imagery. The host is in connect-src in vercel.json.
 */
export const TERRAIN = {
  tiles: str(env.VITE_MAP_DEM_URL) || 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  encoding: 'terrarium' as const, tileSize: 256, maxZoom: 15,
  attribution: 'Elevation: Mapzen Terrain Tiles on AWS (USGS 3DEP, SRTM and others)',
  /** True scale: underground utilities are placed at real depths below this surface, so it is never stretched. */
  exaggeration: 1,
};
/** The nationwide view the map opens on: the continental United States as [[west, south], [east, north]]. Alaska,
 *  Hawaii and the rest of the world are a drag or a search away: this is a starting view, not a limit. */
export const US_BOUNDS: [[number, number], [number, number]] = [[-124.9, 24.4], [-66.9, 49.5]];
/** Tilt used when 3D is turned on. */
export const PITCH_3D = 60;
