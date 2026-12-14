/**
 * GIS Cloud REST API (https://docs.giscloud.com/rest), used only on the server with a company's own API key.
 *   GET /1/maps.json                       maps of the account
 *   GET /1/maps/{id}/layers.json           layers of a map
 *   GET /1/layers/{id}/features.json       features (geometry=geojson, epsg=4326, bounds, perpage<=1000, page)
 * The key goes in the API-Key header, never in a URL (URLs end up in logs). Records are company data: they are
 * cached per company in server memory only, never in the shared public stores.
 */
import { HttpError } from './stripe.js';
import { classifyLayer, type RefRecord, type TileResult } from './gisFetch.js';
import type { RefLayerId } from './gisRegistry.js';

export const GC_BASE = 'https://api.giscloud.com/1';
const UTILITY_LAYERS: RefLayerId[] = ['water', 'sewer', 'storm', 'gas', 'pipeline', 'electric', 'telecom', 'fiber_route', 'utility', 'pole', 'handhole', 'vault', 'cabinet'];
export const isUtilityLayerId = (v: unknown): v is RefLayerId => typeof v === 'string' && (UTILITY_LAYERS as string[]).includes(v);

/** A GIS Cloud layer chosen for the map. */
export interface CloudLayer {
  id: string; mapId: string; mapName: string; title: string; layer: RefLayerId; noun: string; geometry: 'line' | 'point'; enabled: boolean;
  /** Layer extent in WGS 84 [w, s, e, n], when GIS Cloud states one: tiles outside it are never requested. */
  extent?: [number, number, number, number];
}

/**
 * Feature request parameters. Checked against a real GIS Cloud account (2026-12-14): geometry comes back as WKT in
 * `__geometry`, attributes under `data`; the output SRID also sets the CRS the `bounds` box is read in, so a
 * longitude/latitude box needs 4326 (a lon/lat box without it matches nothing on Web Mercator layers). The REST docs
 * name the parameter `epsg` and the GIS Cloud connector `srid`: both are sent.
 */
export const featureParams = (extra: Record<string, string | number>) => ({ geometry: 'wkt', epsg: 4326, srid: 4326, ...extra });

const R_MERC = 6378137;
const mercToLngLat = (x: number, y: number): [number, number] => [(x / R_MERC) * (180 / Math.PI), (Math.atan(Math.sinh(y / R_MERC)) * 180) / Math.PI];
/** A layer's extent (x_min, y_min, x_max, y_max as GIS Cloud lists it) in WGS 84; Web Mercator metres are converted. */
export function extentOf(l: Record<string, unknown>): [number, number, number, number] | undefined {
  const b = (l.bounds ?? l.extent ?? {}) as Record<string, unknown>;
  const v = [l.x_min ?? b.xmin ?? b.x_min, l.y_min ?? b.ymin ?? b.y_min, l.x_max ?? b.xmax ?? b.x_max, l.y_max ?? b.ymax ?? b.y_max].map(Number);
  if (!v.every(Number.isFinite) || v[0] >= v[2] || v[1] >= v[3]) return undefined;
  const merc = v.some((n) => Math.abs(n) > 180);
  if (merc && v.some((n) => Math.abs(n) > 20_037_509)) return undefined; // neither degrees nor Web Mercator: unknown CRS
  const [w, s] = merc ? mercToLngLat(v[0], v[1]) : [v[0], v[1]];
  const [e, n] = merc ? mercToLngLat(v[2], v[3]) : [v[2], v[3]];
  return [w, s, e, n].map((x) => Math.round(x * 1e6) / 1e6) as [number, number, number, number];
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** One GIS Cloud request. Errors say what went wrong without echoing the key. */
export async function gcGet(path: string, key: string, params: Record<string, string | number> = {}, fetcher: Fetcher = fetch): Promise<unknown> {
  const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const url = `${GC_BASE}${path}${q.size ? `?${q}` : ''}`;
  let res: Response;
  try { res = await fetcher(url, { headers: { 'API-Key': key, Accept: 'application/json', 'User-Agent': 'Ractify/1.0 (GIS Cloud integration)' }, redirect: 'error', signal: AbortSignal.timeout(20_000) }); }
  catch { throw new HttpError(502, 'GIS Cloud did not answer in time.'); }
  if (res.status === 401 || res.status === 403) throw new HttpError(400, 'GIS Cloud refused the API key (not valid, or no access to this map or layer).');
  if (res.status === 404) throw new HttpError(404, 'GIS Cloud could not find this map or layer.');
  if (res.status === 429) throw new HttpError(429, 'GIS Cloud rate limit reached. Try again in a few minutes.');
  if (!res.ok) throw new HttpError(502, `GIS Cloud answered with an error (HTTP ${res.status}).`);
  const text = await res.text();
  if (text.length > 20_000_000) throw new HttpError(502, 'GIS Cloud sent more data than can be handled at once.');
  try { return JSON.parse(text); } catch { throw new HttpError(502, 'GIS Cloud sent an answer that is not JSON.'); }
}

/** The `data` list of a GIS Cloud collection answer ({ type, total, page, data: [...] }), or a bare list. */
export function listOf(r: unknown): { items: Record<string, unknown>[]; total?: number } {
  if (Array.isArray(r)) return { items: r as Record<string, unknown>[] };
  const o = (r ?? {}) as { data?: unknown; total?: unknown };
  return { items: Array.isArray(o.data) ? (o.data as Record<string, unknown>[]) : [], total: Number.isFinite(Number(o.total)) ? Number(o.total) : undefined };
}

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v)).trim();

/** GIS Cloud layer type to a geometry kind; polygons (areas, service boundaries) are not utility lines and are not offered. */
export function geometryOfLayer(l: Record<string, unknown>): 'line' | 'point' | null {
  const t = `${str(l.type)} ${str(l.geom_type ?? l.geometry_type ?? l.geometry)}`.toLowerCase();
  if (/line/.test(t)) return 'line';
  if (/point/.test(t)) return 'point';
  return null;
}

export interface CloudLayerChoice { id: string; mapId: string; mapName: string; title: string; geometry: 'line' | 'point' | null; type: string; suggested: { layer: RefLayerId; noun: string } | null; extent?: [number, number, number, number] }

/** Every layer of every map the key can read, with a suggested utility type (never applied without a person choosing it). */
export async function listLayers(key: string, fetcher?: Fetcher): Promise<CloudLayerChoice[]> {
  const maps = listOf(await gcGet('/maps.json', key, { perpage: 200 }, fetcher)).items.slice(0, 200);
  const out: CloudLayerChoice[] = [];
  for (const m of maps) {
    const mapId = str(m.id); const mapName = str(m.name) || `Map ${mapId}`;
    if (!mapId) continue;
    let layers: Record<string, unknown>[] = [];
    try { layers = listOf(await gcGet(`/maps/${encodeURIComponent(mapId)}/layers.json`, key, {}, fetcher)).items; } catch { continue; }
    for (const l of layers.slice(0, 200)) {
      const id = str(l.id); if (!id) continue;
      const title = str(l.name) || `Layer ${id}`; const geometry = geometryOfLayer(l);
      out.push({ id, mapId, mapName, title, geometry, type: str(l.type), extent: extentOf(l), suggested: geometry ? classifyLayer(title, '', geometry) ?? classifyLayer(title, mapName, geometry) : null });
    }
  }
  return out;
}

type Pos = [number, number];
const STABLE_KEYS = /^(assetid|asset_id|facilityid|facility_id|globalid|sewerid|pipeid|mainid|ogc_fid|objectid|gid)$/i;

/** Geometry as GeoJSON from WKT text (what GIS Cloud returns), a GeoJSON string or a GeoJSON object. */
export function parseGeometry(raw: unknown): { type?: string; coordinates?: unknown } | null {
  if (raw && typeof raw === 'object') return raw as { type?: string; coordinates?: unknown };
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const t = raw.trim();
  if (t.startsWith('{')) { try { return JSON.parse(t); } catch { return null; } }
  const m = /^(MULTI)?(POINT|LINESTRING|POLYGON)\s*(?:Z|M|ZM)?\s*\((.*)\)$/is.exec(t);
  if (!m) return null;
  const pt = (s: string) => s.trim().split(/\s+/).slice(0, 2).map(Number);
  const ring = (s: string) => s.replace(/[()]/g, '').split(',').map(pt);
  const groups = (s: string) => s.split(/\)\s*,\s*\(/).map(ring);
  const kind = m[2].toUpperCase(); const body = m[3];
  if (kind === 'POINT') return m[1] ? { type: 'MultiPoint', coordinates: ring(body) } : { type: 'Point', coordinates: pt(body.replace(/[()]/g, '')) };
  if (kind === 'LINESTRING') return m[1] ? { type: 'MultiLineString', coordinates: groups(body) } : { type: 'LineString', coordinates: ring(body) };
  return { type: m[1] ? 'MultiPolygon' : 'Polygon', coordinates: [] };
}
const okPos = (p: unknown): p is Pos => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0] as number) <= 180 && Math.abs(p[1] as number) <= 90;

/**
 * GIS Cloud features (GeoJSON geometry in WGS 84) to map records. Lines and points only: areas are skipped and
 * counted, never turned into lines. Coordinates outside longitude/latitude ranges (a projected answer) are rejected.
 */
export function normalizeFeatures(layer: CloudLayer, items: Record<string, unknown>[]): { records: RefRecord[]; skipped: { area: number; bad: number } } {
  const records: RefRecord[] = []; const skipped = { area: 0, bad: 0 };
  for (const f of items) {
    const attrsRaw = (f.data ?? f.attributes ?? f.properties ?? {}) as Record<string, unknown>;
    // A stable key: the record's own ID attribute first (GIS Cloud's __id is a row number on file layers).
    const keyAttr = Object.keys(attrsRaw).find((k) => STABLE_KEYS.test(k) && str(attrsRaw[k]));
    const fid = keyAttr ? str(attrsRaw[keyAttr]) : str(f.id ?? f.__id ?? f.fid);
    const geo = parseGeometry(f.__geometry ?? f.geometry ?? f.geom);
    const a: Record<string, string> = {};
    for (const [k, v] of Object.entries(attrsRaw).slice(0, 40)) { const s = str(typeof v === 'object' ? JSON.stringify(v) : v); if (s) a[k.slice(0, 60)] = s.slice(0, 200); }
    const gcId = str(f.__id ?? f.id ?? f.fid); if (gcId) a['GIS Cloud feature ID'] = gcId;
    const name = str(attrsRaw.name ?? attrsRaw.NAME ?? (keyAttr ? attrsRaw[keyAttr] : undefined)) || `${layer.noun} ${fid || records.length + 1}`;
    const base = { layer: layer.layer, noun: layer.noun, name, a, ...(layer.geometry === 'point' ? { symbol: layer.noun[0] } : {}) };
    const id = (part?: number) => `gc-${layer.id}:${fid || `n${records.length}`}${part !== undefined ? `~${part}` : ''}`;
    const t = geo?.type; const c = geo?.coordinates as unknown[];
    if (!t || !Array.isArray(c)) { skipped.bad++; continue; }
    if (t === 'Polygon' || t === 'MultiPolygon') { skipped.area++; continue; }
    if (t === 'Point') { if (okPos(c)) records.push({ ...base, id: id(), g: { t: 'p', c: [c[0] as number, c[1] as number] } }); else skipped.bad++; continue; }
    if (t === 'MultiPoint') { c.forEach((p, i) => (okPos(p) ? records.push({ ...base, id: id(i), g: { t: 'p', c: [p[0], p[1]] } }) : skipped.bad++)); continue; }
    const parts = t === 'LineString' ? [c] : t === 'MultiLineString' ? c : null;
    if (!parts) { skipped.bad++; continue; }
    parts.forEach((part, i) => {
      const pts = Array.isArray(part) ? part.filter(okPos).map((p) => [p[0], p[1]] as Pos) : [];
      if (pts.length >= 2 && pts.length === (part as unknown[]).length) records.push({ ...base, id: id(parts.length > 1 ? i : undefined), g: { t: 'l', c: pts } });
      else skipped.bad++;
    });
  }
  return { records, skipped };
}

const MAX_PAGES = 4; // 4 × 1000 features per layer per tile
const memory = new Map<string, { at: number; r: TileResult }>();
const TTL = 10 * 60_000;

/** Features of one layer inside a box (WGS 84), cached per company. Failures are returned, never thrown. */
export async function cloudTile(companyId: string, key: string, layer: CloudLayer, bbox: [number, number, number, number], tileKey: string, fetcher?: Fetcher): Promise<TileResult> {
  const k = `${companyId}|${layer.id}|${tileKey}`;
  const ex = layer.extent;
  if (ex && !(bbox[0] < ex[2] && bbox[2] > ex[0] && bbox[1] < ex[3] && bbox[3] > ex[1])) return { records: [], truncated: false, fetchedAt: new Date().toISOString() };
  const m = memory.get(k);
  if (m && Date.now() - m.at < TTL) return m.r;
  try {
    const items: Record<string, unknown>[] = []; let total: number | undefined; let page = 1;
    for (; page <= MAX_PAGES; page++) {
      const r = listOf(await gcGet(`/layers/${encodeURIComponent(layer.id)}/features.json`, key, featureParams({ bounds: bbox.join(','), perpage: 1000, page }), fetcher));
      items.push(...r.items); total = r.total ?? total;
      if (r.items.length < 1000) break;
    }
    const { records } = normalizeFeatures(layer, items);
    // Only records that touch the box are kept, so an answer that ignored the bounds filter still shows the right area.
    const [w, s, e, n] = bbox;
    const inBox = records.filter((r) => (r.g.t === 'p' ? [r.g.c] : r.g.c).some(([x, y]) => x >= w && x <= e && y >= s && y <= n));
    const res = { records: inBox, truncated: page > MAX_PAGES || (total !== undefined && total > items.length), fetchedAt: new Date().toISOString() };
    memory.set(k, { at: Date.now(), r: res });
    if (memory.size > 3000) memory.delete(memory.keys().next().value!);
    return res;
  } catch (e) {
    const msg = e instanceof HttpError ? e.message : 'GIS Cloud did not answer.';
    return m ? { ...m.r, error: `${msg} Showing records retrieved ${m.r.fetchedAt.slice(0, 10)}.` } : { records: [], truncated: false, fetchedAt: new Date().toISOString(), error: msg };
  }
}

/** Drops a company's cached GIS Cloud records (after a key or layer change). */
export function forgetCompany(companyId: string) { for (const k of [...memory.keys()]) if (k.startsWith(`${companyId}|`)) memory.delete(k); }
