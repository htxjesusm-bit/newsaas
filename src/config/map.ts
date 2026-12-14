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

export type BaseMapId = 'street' | 'satellite' | 'aerial' | 'terrain' | 'dark' | 'light';
export const BASEMAPS: { id: BaseMapId; label: string; dark: boolean }[] = [
  { id: 'street', label: 'Streets', dark: false }, { id: 'satellite', label: 'Satellite', dark: true }, { id: 'aerial', label: 'USGS aerial', dark: true }, { id: 'terrain', label: 'Terrain', dark: false },
  { id: 'light', label: 'Light', dark: false }, { id: 'dark', label: 'Dark', dark: true },
];
/** Opens on a street map so roads, labels and places are recognizable. */
export const DEFAULT_BASEMAP: BaseMapId = 'street';

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const esri = (service: string) => `${ESRI}/${service}/MapServer/tile/{z}/{y}/{x}`;
const ESRI_ATTR = 'Esri, HERE, Garmin, USGS, © OpenStreetMap contributors';
// Labels and roads for imagery; place labels for the gray canvases (the canvases themselves have no text).
const HYBRID = [{ url: esri('Reference/World_Transportation'), maxZoom: 19 }, { url: esri('Reference/World_Boundaries_and_Places'), maxZoom: 19 }];

/** USGS National Map imagery (mostly USDA NAIP aerial photos, US only): public domain. Capture dates vary by state
 * (typically 1–3 years old); the service does not report a date per tile. */
const USGS_AERIAL: TileSource = { url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', attribution: 'USGS The National Map: orthoimagery (USDA NAIP), public domain; capture dates vary by state', maxZoom: 19, overlays: HYBRID };

/** Basemap tiles. Mapbox when VITE_MAPBOX_TOKEN is set; otherwise custom URLs, then public evaluation servers. */
export const TILES: Record<BaseMapId, TileSource> = token
  ? { aerial: USGS_AERIAL, street: mapbox('streets-v12'), satellite: mapbox('satellite-streets-v12'), terrain: mapbox('outdoors-v12'), dark: mapbox('dark-v11'), light: mapbox('light-v11') }
  : {
      street: custom('STREET') ? publicTiles(custom('STREET'), customAttr('STREET')) : publicTiles(esri('World_Street_Map'), `© ${ESRI_ATTR}`),
      satellite: custom('SATELLITE') ? publicTiles(custom('SATELLITE'), customAttr('SATELLITE'))
        : { ...publicTiles(esri('World_Imagery'), `Imagery © Esri, Maxar, Earthstar Geographics · Labels © ${ESRI_ATTR}`), overlays: HYBRID },
      aerial: USGS_AERIAL,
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
