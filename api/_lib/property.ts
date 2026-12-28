/**
 * The building and address at a point, anywhere in the United States, for the "click any house, building or land" view.
 * Footprints: USA Structures (FEMA and Oak Ridge National Laboratory), read live. Address: the footprint's own, or
 * Esri's public address lookup, shown only and never stored.
 */
import { fetchJson } from './publicGis.js';

const STRUCTURES = 'https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0';
const GEOCODE = 'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode';

/** Addresses, streets and places: not the name of a shop or park that happens to be closest. */
const ADDRESS_KINDS = 'PointAddress,Subaddress,StreetAddress,StreetInt,StreetName,Postal,Locality';

type LatLng = [number, number];
type Attrs = Record<string, unknown>;
interface Esri { attributes?: Attrs; geometry?: { rings?: number[][][] } }
export interface Building { id: string; ring: LatLng[]; use?: string; areaSqFt?: number; heightM?: number; imaged?: string; contains: boolean }
export interface PropertyInfo { at: LatLng; building: Building | null; buildingError?: string; address?: string; addressSource?: string }

const text = (v: unknown) => { const t = String(v ?? '').trim(); return t && !/^(null|none|unknown|unclassified|n\/?a)$/i.test(t) ? t : undefined; };
const inside = ([y, x]: LatLng, ring: LatLng[]) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ay, ax] = ring[i], [by, bx] = ring[j]; if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit; }
  return hit;
};
/** Meters from a point to the edge of a ring (flat approximation, exact enough across one property). */
function edgeM([y, x]: LatLng, ring: LatLng[]): number {
  const kx = 111_320 * Math.cos((y * Math.PI) / 180), ky = 110_574;
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = (ring[j][1] - x) * kx, ay = (ring[j][0] - y) * ky, dx = (ring[i][1] - ring[j][1]) * kx, dy = (ring[i][0] - ring[j][0]) * ky, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** The footprint containing the point, else the closest one within `nearM`. */
export function pickBuilding(features: Esri[], at: LatLng, nearM: number): { b: Building; a: Attrs } | null {
  let best: { d: number; b: Building; a: Attrs } | null = null;
  for (const f of features) {
    const a = f.attributes ?? {};
    for (const r of f.geometry?.rings ?? []) {
      if (r.length < 4) continue;
      const ring = r.map(([x, y]): LatLng => [y, x]);
      const contains = inside(at, ring), d = contains ? 0 : edgeM(at, ring);
      if (d > nearM || (best && best.d <= d)) continue;
      const area = Number(a.SQFEET), h = Number(a.HEIGHT), img = Number(a.IMAGE_DATE);
      best = { d, a, b: { id: String(a.BUILD_ID ?? a.OBJECTID ?? ''), ring, contains, use: text(a.PRIM_OCC) ?? text(a.OCC_CLS), areaSqFt: area > 0 ? Math.round(area) : undefined, heightM: h > 0 ? h : undefined, imaged: img > 0 ? new Date(img).toISOString().slice(0, 10) : undefined } };
    }
  }
  return best && { b: best.b, a: best.a };
}

/** The building's address: its own record, unless a surveyed address point on the same building has another number. */
export function pickAddress(own: { street?: string; city?: string; state?: string; zip?: string } | undefined, esri: Record<string, string> | undefined, ring: LatLng[] | undefined): Pick<PropertyInfo, 'address' | 'addressSource'> {
  const label = text(esri?.LongLabel) ?? text(esri?.Match_addr), name = text(esri?.PlaceName), point = label && { address: esri?.AddNum && name && label.startsWith(`${name}, `) ? label.slice(name.length + 2) : label, addressSource: 'nearest address, Esri' };
  if (!own?.street) return point || {};
  const other = esri?.AddNum && !new RegExp(`^${esri.AddNum.replace(/\W/g, '\\$&')}\\b`).test(own.street) && ring && inside([Number(esri.Y), Number(esri.X)], ring);
  return other && point ? point : { address: [own.street, own.city, [own.state, own.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '), addressSource: 'USA Structures' };
}

export async function propertyAt(lat: number, lng: number, nearM: number): Promise<PropertyInfo> {
  const at: LatLng = [lat, lng], dy = (nearM + 2) / 110_574, dx = dy / Math.cos((lat * Math.PI) / 180);
  const q = new URLSearchParams({ where: '1=1', geometry: `${lng - dx},${lat - dy},${lng + dx},${lat + dy}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'OBJECTID,BUILD_ID,OCC_CLS,PRIM_OCC,PROP_ADDR,PROP_CITY,PROP_ST,PROP_ZIP,HEIGHT,SQFEET,IMAGE_DATE', returnGeometry: 'true', outSR: '4326', geometryPrecision: '7', f: 'json' });
  const [b, g] = await Promise.allSettled([
    fetchJson(`${STRUCTURES}/query?${q}`, {}, 2_000_000, 9000, 1) as Promise<{ features?: Esri[]; error?: unknown }>,
    fetchJson(`${GEOCODE}?${new URLSearchParams({ location: `${lng},${lat}`, featureTypes: ADDRESS_KINDS, outSR: '4326', f: 'json' })}`, {}, 200_000, 7000, 1) as Promise<{ address?: Record<string, string>; error?: unknown }>,
  ]);
  const out: PropertyInfo = { at, building: null };
  let own: Parameters<typeof pickAddress>[0];
  if (b.status === 'fulfilled' && !b.value.error) {
    const hit = pickBuilding(b.value.features ?? [], at, nearM);
    if (hit) { out.building = hit.b; own = { street: text(hit.a.PROP_ADDR), city: text(hit.a.PROP_CITY), state: text(hit.a.PROP_ST), zip: text(hit.a.PROP_ZIP) }; }
  } else out.buildingError = 'The building footprint source did not answer. Try again later.';
  return { ...out, ...pickAddress(own, g.status === 'fulfilled' ? g.value.address : undefined, out.building?.ring) };
}
