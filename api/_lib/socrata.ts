/**
 * Public layers on Socrata open-data portals (New York, Los Angeles, Austin, New Orleans, Pierce County ...), which
 * ArcGIS searches do not see. Read through the portals' public SODA service, area by area, like an ArcGIS layer.
 * A layer's address is https://<portal>/resource/<dataset id>?geom=<geometry column>.
 */
import { isIP } from 'node:net';
import { HttpError } from './stripe.js';
import { fetchJson, parseLayerUrl, type BBox } from './publicGis.js';

const PATH = /^\/resource\/[a-z0-9]{4}-[a-z0-9]{4}$/;
export const isSocrata = (url: string) => /^https:\/\/[^/]+\/resource\/[a-z0-9]{4}-[a-z0-9]{4}\?geom=\w+$/.test(url);

/** A layer address the map may read: an ArcGIS layer, or a Socrata dataset. Normalized; anything else is refused. */
export function parsePublicLayer(raw: unknown): URL {
  if (typeof raw !== 'string' || !isSocrata(raw)) return parseLayerUrl(raw);
  const u = new URL(raw);
  if (u.username || u.password || u.port || !PATH.test(u.pathname) || isIP(u.hostname) || !u.hostname.includes('.') || /\.(local|internal)$/i.test(u.hostname)) throw new HttpError(400, 'Use the public address of the dataset.');
  return u;
}

const parts = (url: string) => { const u = new URL(url); return { base: `${u.origin}${u.pathname}`, geom: u.searchParams.get('geom')! }; };
/** Portals' older `location` columns refuse intersects(); within_box(north, west, south, east) works on those and on points. */
export const inside = (geom: string, [w, s, e, n]: BBox) => geom === 'location' ? `within_box(location,${n},${w},${s},${e})` : `intersects(${geom},'POLYGON((${w} ${s},${e} ${s},${e} ${n},${w} ${n},${w} ${s}))')`;

export async function socrataCount(url: string, bbox?: BBox, timeoutMs = 6000): Promise<number> {
  const { base, geom } = parts(url);
  const q = new URLSearchParams({ $select: 'count(*) as n', ...(bbox ? { $where: inside(geom, bbox) } : { $where: `${geom} IS NOT NULL` }) });
  return Number((await fetchJson(`${base}.json?${q}`, {}, 100_000, timeoutMs, 0) as { n: string }[])[0]?.n ?? 0);
}

type Geo = { type: string; coordinates: unknown } | null;
/** Records in a box, in the shape an ArcGIS layer gives them, so both are normalized by the same code. */
export async function querySocrata(url: string, bbox: BBox, max: number) {
  const { base, geom } = parts(url);
  const q = new URLSearchParams({ $select: '*, :id', $where: inside(geom, bbox), $order: ':id', $limit: String(max + 1) });
  const r = await fetchJson(`${base}.geojson?${q}`) as { features?: { geometry: Geo; properties: Record<string, unknown> }[] };
  const features = (r.features ?? []).map((f) => {
    const { ':id': id, ...rest } = f.properties ?? {};
    // Portal bookkeeping columns, and coordinates repeated as text.
    const attributes: Record<string, unknown> = { OBJECTID: String(id).replace(/^row-/, '') };
    for (const [k, v] of Object.entries(rest)) if (v !== null && typeof v !== 'object' && !/^(:@|dummy|shape_|point_[xy]$|lat(itude)?$|long?(gitude)?$)/i.test(k)) attributes[k] = /^\d{4}-\d\d-\d\dT/.test(String(v)) ? String(v).slice(0, 10) : /^-?0+(\.0+)?$/.test(String(v)) ? null : v;
    const g = f.geometry, c = g?.coordinates as number[] & number[][] & number[][][];
    const geometry = !g ? undefined : g.type === 'Point' ? { x: c[0] as number, y: c[1] as number } : g.type === 'MultiPoint' ? { points: c as number[][] } : g.type === 'LineString' ? { paths: [c as number[][]] } : g.type === 'MultiLineString' ? { paths: c as number[][][] } : undefined;
    return { attributes, geometry };
  });
  return { features: features.slice(0, max), truncated: features.length > max, info: { oid: 'OBJECTID', dates: new Set<string>() } };
}
