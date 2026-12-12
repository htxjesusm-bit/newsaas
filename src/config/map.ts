/**
 * MAP PROVIDER. Set VITE_MAPBOX_TOKEN (a PUBLIC "pk." token restricted to your domain) to use Mapbox street
 * and satellite tiles plus Mapbox address search. Without it the app falls back to the public OpenStreetMap
 * and Esri servers, which are for light/evaluation use only and are not licensed for a commercial product.
 * Custom tile servers: VITE_MAP_STREET_URL / VITE_MAP_SATELLITE_URL (+ _ATTRIBUTION).
 */
const env = import.meta.env;
const token = typeof env.VITE_MAPBOX_TOKEN === 'string' ? env.VITE_MAPBOX_TOKEN.trim() : '';
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '');

export interface TileSource { url: string; attribution: string; maxZoom: number; tileSize?: number; zoomOffset?: number }

const mapbox = (style: string): TileSource => ({
  url: `https://api.mapbox.com/styles/v1/mapbox/${style}/tiles/512/{z}/{x}/{y}@2x?access_token=${token}`,
  attribution: '© Mapbox © OpenStreetMap contributors', maxZoom: 20, tileSize: 512, zoomOffset: -1,
});

export const MAP_PROVIDER: 'mapbox' | 'custom' | 'public' = token ? 'mapbox' : str(env.VITE_MAP_STREET_URL) ? 'custom' : 'public';

export const TILES: Record<'street' | 'satellite', TileSource> = token
  ? { street: mapbox('streets-v12'), satellite: mapbox('satellite-streets-v12') }
  : {
      street: { url: str(env.VITE_MAP_STREET_URL) || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: str(env.VITE_MAP_STREET_ATTRIBUTION) || '© OpenStreetMap contributors', maxZoom: 19 },
      satellite: { url: str(env.VITE_MAP_SATELLITE_URL) || 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attribution: str(env.VITE_MAP_SATELLITE_ATTRIBUTION) || 'Imagery © Esri, Maxar, Earthstar Geographics', maxZoom: 19 },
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
