/// <reference types="geojson" />
/**
 * Public infrastructure reference data. Only openly published sources are used, and the results are
 * REFERENCE records: regional or community-mapped positions that are never treated as verified locations.
 *
 * Sources (checked 2026-12):
 *  - EIA natural gas interstate/intrastate pipelines, hosted by U.S. DOT (geo.dot.gov ArcGIS). Public U.S.
 *    government data, small-scale (regional) accuracy. Raw NPMS pipeline data is NOT public (operators and
 *    government officials only), so it is not offered.
 *  - OpenStreetMap power lines/cables and pipelines through the Overpass API. © OpenStreetMap contributors,
 *    ODbL 1.0. Community mapped; mostly overhead power lines; coverage varies.
 *  - Any public ArcGIS REST layer the user points to (city/county open data such as water, sewer, storm).
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { HttpError } from './stripe.js';

export type BBox = [number, number, number, number]; // west, south, east, north (WGS 84)
export type PublicSource = 'eia_gas' | 'osm' | 'arcgis';
export const MAX_SPAN_DEG: Record<PublicSource, number> = { eia_gas: 1, osm: 0.15, arcgis: 0.5 };
export const MAX_FEATURES = 4000;

export function parseBBox(v: unknown, source: PublicSource): BBox {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => typeof n === 'number' && Number.isFinite(n))) throw new HttpError(400, 'bbox must be [west, south, east, north].');
  const [w, s, e, n] = v as BBox;
  if (w < -180 || e > 180 || s < -90 || n > 90 || w >= e || s >= n) throw new HttpError(400, 'bbox is outside WGS 84 longitude/latitude.');
  const max = MAX_SPAN_DEG[source];
  if (e - w > max || n - s > max) throw new HttpError(400, `This area is too large for this source. Zoom in until the map shows less than about ${Math.round(max * 111)} km across.`);
  return [w, s, e, n];
}

// ---------- ArcGIS REST layer URLs (user supplied) ----------

const LAYER_PATH = /^\/(?:[^/?#]+\/)*rest\/services\/(?:[^/?#]+\/)+(?:FeatureServer|MapServer)\/\d+\/?$/i;

/** Validates a public ArcGIS REST layer URL: https, a FeatureServer/MapServer layer, no credentials or tokens. */
export function parseLayerUrl(raw: unknown): URL {
  if (typeof raw !== 'string' || raw.length > 500) throw new HttpError(400, 'Enter the layer URL.');
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new HttpError(400, 'That is not a valid URL.'); }
  if (u.protocol !== 'https:') throw new HttpError(400, 'Only https:// layer URLs are allowed.');
  if (u.username || u.password) throw new HttpError(400, 'Layer URLs must not contain a user name or password.');
  if (u.port && u.port !== '443') throw new HttpError(400, 'Only the standard https port is allowed.');
  if ([...u.searchParams.keys()].some((k) => /token|key|auth/i.test(k))) throw new HttpError(400, 'Only public layers can be used: remove the token from the URL.');
  if (!LAYER_PATH.test(u.pathname)) throw new HttpError(400, 'Use the address of one layer, ending in /FeatureServer/<number> or /MapServer/<number>.');
  if (isIP(u.hostname) || /^(localhost|.*\.local|.*\.internal)$/i.test(u.hostname)) throw new HttpError(400, 'Use the public host name of the GIS server.');
  u.search = ''; u.hash = '';
  u.pathname = u.pathname.replace(/\/$/, '');
  return u;
}

/** True for loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7));
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb') || v.startsWith('ff');
}

/** Refuses hosts that resolve to private addresses (no requests into internal networks). */
export async function assertPublicHost(host: string) {
  let addrs: { address: string }[];
  try { addrs = await lookup(host, { all: true }); } catch { throw new HttpError(400, `The host ${host} could not be found.`); }
  if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new HttpError(400, 'That host is not a public internet address.');
}

/** GET with a timeout, no redirects (they could lead to internal hosts) and a size cap. */
export async function fetchJson(url: string, init: RequestInit = {}, maxBytes = 15_000_000, timeoutMs = 20_000): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'Ractify/1.0 (infrastructure map; public reference data)', Accept: 'application/json', ...(init.headers ?? {}) } });
  } catch { throw new HttpError(502, 'The data service did not answer in time. Try again or zoom in.'); }
  if (res.status === 429 || res.status === 504) throw new HttpError(503, 'The data service is busy. Wait a minute and try again.');
  if (!res.ok) throw new HttpError(502, `The data service answered with an error (${res.status}).`);
  const text = await res.text();
  if (text.length > maxBytes) throw new HttpError(413, 'The data service returned too much data. Zoom in and try again.');
  try { return JSON.parse(text); } catch { throw new HttpError(502, 'The data service did not return JSON.'); }
}

// ---------- ArcGIS JSON → GeoJSON ----------

type EsriGeom = { x?: number; y?: number; points?: number[][]; paths?: number[][][]; rings?: number[][][] };
const pos = (p: number[]) => [Math.round(p[0] * 1e7) / 1e7, Math.round(p[1] * 1e7) / 1e7];
export function esriToGeoJSON(g: EsriGeom | null | undefined): GeoJSON.Geometry | null {
  if (!g) return null;
  if (typeof g.x === 'number' && typeof g.y === 'number') return { type: 'Point', coordinates: pos([g.x, g.y]) };
  if (g.points) return { type: 'MultiPoint', coordinates: g.points.map(pos) };
  if (g.paths) return g.paths.length === 1 ? { type: 'LineString', coordinates: g.paths[0].map(pos) } : { type: 'MultiLineString', coordinates: g.paths.map((p) => p.map(pos)) };
  if (g.rings) return { type: 'Polygon', coordinates: g.rings.map((r) => r.map(pos)) };
  return null;
}

const cleanProps = (a: Record<string, unknown> | null | undefined) => Object.fromEntries(Object.entries(a ?? {}).filter(([k, v]) => v !== null && v !== '' && !/^(shape|objectid|globalid|shape__|st_length|st_area)/i.test(k)).slice(0, 40).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)]));

/** Queries one ArcGIS layer inside a bbox, paging up to MAX_FEATURES. */
export async function queryArcGIS(layer: string, bbox: BBox, where = '1=1', outFields = '*'): Promise<{ features: GeoJSON.Feature[]; truncated: boolean }> {
  const features: GeoJSON.Feature[] = [];
  let offset = 0; let truncated = false;
  for (let page = 0; page < 6; page++) {
    const q = new URLSearchParams({ where, geometry: bbox.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields, returnGeometry: 'true', outSR: '4326', f: 'json', resultOffset: String(offset), resultRecordCount: '1000' });
    const r = await fetchJson(`${layer}/query?${q}`) as { features?: { attributes?: Record<string, unknown>; geometry?: EsriGeom }[]; exceededTransferLimit?: boolean; error?: { message?: string } };
    if (r.error) throw new HttpError(502, `The layer refused the query: ${r.error.message ?? 'unknown error'}.`);
    for (const f of r.features ?? []) { const geometry = esriToGeoJSON(f.geometry); if (geometry) features.push({ type: 'Feature', properties: cleanProps(f.attributes), geometry }); }
    if (!r.exceededTransferLimit || !(r.features ?? []).length) break;
    offset += (r.features ?? []).length;
    if (features.length >= MAX_FEATURES) { truncated = true; break; }
  }
  if (features.length > MAX_FEATURES) { features.length = MAX_FEATURES; truncated = true; }
  return { features, truncated };
}

// ---------- OpenStreetMap (Overpass) → GeoJSON ----------

type OsmWay = { type: string; id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] };
/** What an OSM way is, for type mapping: "Power line (overhead)", "Gas pipeline"… */
export function osmKind(t: Record<string, string>): string {
  if (t.power === 'cable' || (t.power && t.location === 'underground')) return 'Power cable (underground)';
  if (t.power === 'line' || t.power === 'minor_line') return 'Power line (overhead)';
  const sub = (t.substance ?? t.type ?? '').toLowerCase();
  if (t.man_made === 'pipeline') return /gas|methane/.test(sub) ? 'Gas pipeline' : /water/.test(sub) ? 'Water pipeline' : /sew|waste/.test(sub) ? 'Sewer pipeline' : /oil|petrol|fuel|hydrocarbon/.test(sub) ? 'Oil / fuel pipeline' : 'Pipeline (substance not stated)';
  if (t.telecom || t.communication) return 'Telecom line';
  return 'Other';
}
export function overpassToGeoJSON(json: { elements?: OsmWay[] }): GeoJSON.Feature[] {
  return (json.elements ?? []).filter((e) => e.type === 'way' && (e.geometry?.length ?? 0) > 1).slice(0, MAX_FEATURES).map((e) => {
    const t = e.tags ?? {};
    const props: Record<string, string> = { name: t.name || t.ref || `OSM way ${e.id}`, kind: osmKind(t), osm_id: `way/${e.id}` };
    for (const k of ['operator', 'voltage', 'substance', 'location', 'diameter', 'layer', 'cables', 'start_date']) if (t[k]) props[k] = t[k];
    return { type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: e.geometry!.map((p) => pos([p.lon, p.lat])) } };
  });
}
export const overpassQuery = ([w, s, e, n]: BBox) => `[out:json][timeout:25];(way["power"~"^(line|minor_line|cable)$"](${s},${w},${n},${e});way["man_made"="pipeline"](${s},${w},${n},${e}););out tags geom;`;
