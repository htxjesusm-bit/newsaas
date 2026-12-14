/**
 * Position check for public line data: how far sampled points are from the nearest mapped road. Cables and pipes
 * mostly run along streets, so a typical distance of a few to ~30 m is normal; a dataset drawn in the wrong
 * coordinate system lands hundreds of meters or more away.
 *
 * Roads come from OpenStreetMap (Overpass API). If Overpass refuses, rate-limits, errors or times out, the check
 * falls back to US Census TIGER road centerlines (TIGERweb, public domain), and the result says which was used.
 */
export type LonLat = [number, number];
export type RoadSource = 'osm_overpass' | 'census_tiger';
export interface RoadCheck { source: RoadSource; fallbackReason?: string; roads: number; distancesM: number[]; medianM: number | null }

export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
export const TIGER_URL = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer';
const TIGER_LAYERS = [2, 6, 8]; // primary, secondary, local roads
const rad = Math.PI / 180;
const R = 6371000;

/** Meters from point p to segment a–b (equirectangular around p: accurate at street scale). */
export function pointSegmentM(p: LonLat, a: LonLat, b: LonLat): number {
  const k = Math.cos(p[1] * rad);
  const ax = (a[0] - p[0]) * k, ay = a[1] - p[1], bx = (b[0] - p[0]) * k, by = b[1] - p[1];
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + t * dx, ay + t * dy) * rad * R;
}
export function nearestRoadM(p: LonLat, roads: LonLat[][]): number {
  let best = Infinity;
  for (const r of roads) for (let i = 1; i < r.length; i++) best = Math.min(best, pointSegmentM(p, r[i - 1], r[i]));
  return best;
}
/** Box around the points, padded (degrees). [west, south, east, north]. */
export function boxAround(pts: LonLat[], pad = 0.002): [number, number, number, number] {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
}

type Fetch = typeof fetch;

export async function osmRoads([w, s, e, n]: [number, number, number, number], f: Fetch = fetch): Promise<LonLat[][]> {
  const q = `[out:json][timeout:25];way["highway"](${s},${w},${n},${e});out geom;`;
  const r = await f(OVERPASS_URL, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(30000) });
  if (r.status === 429) throw new Error('Overpass rate limit (HTTP 429)');
  if (!r.ok) throw new Error(`Overpass HTTP ${r.status}`);
  const j = await r.json() as { elements?: { geometry?: { lon: number; lat: number }[] }[]; error?: string; remark?: string };
  if (!j.elements) throw new Error(`Overpass refused: ${String(j.error ?? j.remark ?? 'no elements').slice(0, 160)}`);
  if (j.remark && /runtime error|timed out|rate/i.test(j.remark)) throw new Error(`Overpass: ${j.remark.slice(0, 160)}`);
  return j.elements.filter((x) => x.geometry && x.geometry.length > 1).map((x) => x.geometry!.map((g) => [g.lon, g.lat] as LonLat));
}

export async function tigerRoads([w, s, e, n]: [number, number, number, number], f: Fetch = fetch): Promise<LonLat[][]> {
  const out: LonLat[][] = [];
  for (const id of TIGER_LAYERS) {
    const q = new URLSearchParams({ geometry: [w, s, e, n].join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'OBJECTID', returnGeometry: 'true', outSR: '4326', f: 'json' });
    const r = await f(`${TIGER_URL}/${id}/query?${q}`, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`TIGERweb HTTP ${r.status}`);
    const j = await r.json() as { features?: { geometry?: { paths?: LonLat[][] } }[]; error?: { message?: string } };
    if (j.error) throw new Error(`TIGERweb: ${j.error.message ?? 'error'}`);
    for (const ft of j.features ?? []) for (const p of ft.geometry?.paths ?? []) if (p.length > 1) out.push(p);
  }
  return out;
}

/** Distances from each point to the nearest road: OpenStreetMap first, Census TIGER if Overpass is unavailable. */
export async function checkAgainstRoads(pts: LonLat[], opts: { fetch?: Fetch; log?: (msg: string) => void } = {}): Promise<RoadCheck> {
  const f = opts.fetch ?? fetch;
  const log = opts.log ?? (() => {});
  const box = boxAround(pts);
  let source: RoadSource = 'osm_overpass';
  let fallbackReason: string | undefined;
  let roads: LonLat[][];
  try {
    roads = await osmRoads(box, f);
    if (!roads.length) throw new Error('Overpass returned no roads for the area');
  } catch (e) {
    fallbackReason = e instanceof Error ? e.message : String(e);
    source = 'census_tiger';
    log(`Overpass unavailable (${fallbackReason}); using Census TIGER roads instead.`);
    roads = await tigerRoads(box, f);
  }
  log(`Road source: ${source === 'osm_overpass' ? 'OpenStreetMap (Overpass API)' : 'US Census TIGER (TIGERweb)'}, ${roads.length} road segments.`);
  const distancesM = roads.length ? pts.map((p) => nearestRoadM(p, roads)).sort((a, b) => a - b) : [];
  return { source, ...(fallbackReason ? { fallbackReason } : {}), roads: roads.length, distancesM, medianM: distancesM.length ? distancesM[Math.floor(distancesM.length / 2)] : null };
}
