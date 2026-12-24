/**
 * What the estimated pipes of one street-level tile are laid out from (src/core/gis/estimatedPipes.ts): Census TIGER
 * streets, buildings from FEMA's USA Structures, addresses from the US DOT's National Address Database where FEMA has no
 * building, EPA water service areas, and Census urban areas, cities, towns and villages,
 * all public domain.
 * No utility record is read or returned here, and nothing is written to the database that sign-in uses: finished
 * tiles are kept in this server's memory only.
 */
import { REACH_M, type EstimateTile, type HomeSpot, type StreetPiece } from '../../src/core/gis/estimatedPipes.js';
import { STRUCTURES } from './engine/homes.js';
import { tileBBox } from './gisFetch.js';
import { fetchJson } from './publicGis.js';
import { TIGER_URL } from './roadCheck.js';
import { HttpError } from './stripe.js';
import { EPA_WATER_SYSTEMS } from './waterSystems.js';

const URBAN = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Urban/MapServer/0';
/** Incorporated cities, towns and villages, and settled places without a government of their own. The Census calls only
 * places of about 5,000 people "urban"; smaller towns mostly have sewers and drains too. */
const PLACES = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer';
/** Secondary and local roads. Motorways and ramps (S1100, S1630) carry no street mains. Unpaved trails (S1500) never get
 * more than possible ones. */
const ROAD_LAYERS = [6, 8], STREETS = "MTFCC IN ('S1200','S1400','S1500','S1640','S1740')", TRAIL = 'S1500';
/** About 110 m: mains and homes near the edge see the streets just outside it. */
const PAD = 0.001;
/** About 2 km: a home finds its street this far away. Where there is none, about 11 km is tried (cabins, ranches). */
const FAR = [0.02, 0.1], KY = 110_540;
type Box = [number, number, number, number];
type Ring = [number, number][];
interface Area { rings: Ring[] }

export async function areaQuery(url: string, box: Box, where: string, fields: string, more: Record<string, string> = {}): Promise<{ attributes: Record<string, unknown>; geometry?: { rings?: Ring[]; paths?: Ring[] } }[]> {
  const q = new URLSearchParams({ where, geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: fields, returnGeometry: 'true', geometryPrecision: '6', f: 'json', ...more });
  const d = await fetchJson(`${url}/query?${q}`, {}, 15_000_000, 20_000, 1) as { features?: never[]; error?: { message?: string } };
  if (!Array.isArray(d.features)) throw new Error(d.error?.message ?? 'No answer.');
  return d.features;
}
/** The federal work of 17 U.S.C. § 105: free to reuse. It covers most states, not all, and holds homes FEMA's imagery missed. */
const ADDRESSES = 'https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/Address_Points_from_National_Address_Database_view/FeatureServer/0';
type Row = Record<string, unknown>;
/** Over 11,000 of FEMA's buildings, most in Iowa and Kentucky, hold metres in LATITUDE and LONGITUDE. The centre of the outline is right for all. */
export const placed = (f: { attributes: Row; centroid?: { x: number; y: number } }): Row => (f.centroid ? { ...f.attributes, LONGITUDE: f.centroid.x, LATITUDE: f.centroid.y } : f.attributes);
async function rowsIn(url: string, box: Box, where: string, fields: string, most: number, more: Record<string, string> = {}): Promise<Row[]> {
  const out: Row[] = [];
  for (let at = 0; at < most; at += 2000) {
    const q = new URLSearchParams({ where, geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: fields, returnGeometry: 'false', ...more, orderByFields: 'OBJECTID', resultOffset: String(at), resultRecordCount: '2000', f: 'json' });
    const d = await fetchJson(`${url}/query?${q}`, {}, 15_000_000, 20_000, 1) as { features?: { attributes: Row; centroid?: { x: number; y: number } }[]; error?: { message?: string } };
    if (!Array.isArray(d.features)) throw new Error(d.error?.message ?? 'No answer.');
    out.push(...d.features.map(placed)); if (d.features.length < 2000) break;
  }
  return out;
}
/** Barns and utility sheds are left out; shops, schools and churches have water and sewer like homes do. */
const BUILDINGS = "OCC_CLS NOT IN ('Agriculture','Utility and Misc') AND (OUTBLDG IS NULL OR OUTBLDG<>'Y')";
/** An address this near a building (more for a large one) is that building's own; closer addresses are one spot. */
const OWN_M = 40, SAME_M = 12;
/** Every building, and every address that has no building near it. */
export function spotsOf(buildings: Row[], addresses: Row[]): [number, number][] {
  const out: { at: [number, number]; r: number }[] = [];
  const add = (lng: unknown, lat: unknown, r: number, near: boolean) => {
    const x = Number(lng), y = Number(lat); if (!Number.isFinite(x) || !Number.isFinite(y) || (!x && !y)) return;
    const kx = 111_320 * Math.cos((y * Math.PI) / 180);
    if (near && out.some((o) => Math.hypot((o.at[0] - x) * kx, (o.at[1] - y) * 110_540) < o.r)) return;
    out.push({ at: [x, y], r });
  };
  for (const b of buildings) add(b.LONGITUDE, b.LATITUDE, Math.max(OWN_M, Math.sqrt(Number(b.SQMETERS) || 0)), false);
  for (const a of addresses) if (!/vacant|open|land|lot\b/i.test(String(a.Addr_Type ?? ''))) add(a.Longitude, a.Latitude, SAME_M, true);
  return out.map((o) => o.at);
}
/** Even-odd over every ring, so holes count as outside. */
export function insideAreas([x, y]: [number, number], areas: Area[]): boolean {
  return areas.some(({ rings }) => { let on = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; });
}
/** A street cut where it enters or leaves a zone (judged at the middle of each segment). The parts in no zone are kept: they get the possible mains. */
export function zoned(path: Ring, name: string | undefined, water: Area[], urban: Area[]): StreetPiece[] {
  const out: StreetPiece[] = [];
  for (let i = 1; i < path.length; i++) {
    const mid: [number, number] = [(path[i - 1][0] + path[i][0]) / 2, (path[i - 1][1] + path[i][1]) / 2], w = insideAreas(mid, water), u = insideAreas(mid, urban), last = out[out.length - 1];
    if (last && last.w === w && last.u === u) last.c.push(path[i]); else out.push({ c: [path[i - 1], path[i]], w, u, ...(name ? { n: name } : {}) });
  }
  return out;
}

/** The nearest point of any path, in metres. */
export function nearestStreet([x, y]: [number, number], paths: Ring[], kx: number): { d: number; at?: [number, number] } {
  let best: { d: number; at?: [number, number] } = { d: Infinity };
  for (const p of paths) for (let i = 1; i < p.length; i++) {
    const ax = (p[i - 1][0] - x) * kx, ay = (p[i - 1][1] - y) * 110_540, dx = (p[i][0] - p[i - 1][0]) * kx, dy = (p[i][1] - p[i - 1][1]) * 110_540, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < best.d) best = { d, at: [p[i - 1][0] + t * (p[i][0] - p[i - 1][0]), p[i - 1][1] + t * (p[i][1] - p[i - 1][1])] };
  }
  return best;
}

const kept = new Map<string, Promise<EstimateTile>>(), MOST = 400;
export function estimateTile(z: number, x: number, y: number): Promise<EstimateTile> {
  if (z !== 16) throw new HttpError(400, 'Estimates are made at zoom 16.');
  const key = `${z}/${x}/${y}`, had = kept.get(key);
  if (had) return had;
  const p = build(key, tileBBox(z, x, y) as Box);
  kept.set(key, p); p.catch(() => kept.delete(key));
  if (kept.size > MOST) kept.delete(kept.keys().next().value!);
  return p;
}
/** The parts of a road not seen yet: Census lists a road once for each of its names, and its pipes must be drawn once. */
export function unseen(path: [number, number][], seen: Set<string>): [number, number][][] {
  const out: [number, number][][] = []; let run: [number, number][] = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1].join(), b = path[i].join(), k = a < b ? `${a};${b}` : `${b};${a}`;
    if (a === b) continue;
    if (seen.has(k)) { if (run.length > 1) out.push(run); run = []; continue; }
    seen.add(k); if (run.length) run.push(path[i]); else run = [path[i - 1], path[i]];
  }
  if (run.length > 1) out.push(run);
  return out;
}

async function build(key: string, bbox: Box): Promise<EstimateTile> {
  const wide: Box = [bbox[0] - PAD, bbox[1] - PAD, bbox[2] + PAD, bbox[3] + PAD], coarse = { maxAllowableOffset: '0.0002', geometryPrecision: '5' };
  const asked = Promise.all([
    Promise.all(ROAD_LAYERS.map((l) => areaQuery(`${TIGER_URL}/${l}`, wide, STREETS, 'NAME,MTFCC'))),
    rowsIn(STRUCTURES, bbox, BUILDINGS, 'LATITUDE,LONGITUDE,SQMETERS', 20_000, { returnCentroid: 'true', outSR: '4326' }),
    areaQuery(EPA_WATER_SYSTEMS, wide, '1=1', 'PWSID', coarse),
    Promise.all([`${PLACES}/4`, `${PLACES}/5`, URBAN].map((u) => areaQuery(u, wide, '1=1', 'NAME', coarse))),
  ]);
  // Addresses only add to the buildings: without them the tile is still good.
  const extra = rowsIn(ADDRESSES, bbox, '1=1', 'Longitude,Latitude,Addr_Type', 4000).catch(() => []);
  const [roads, buildings, water, [towns, settled, urban]] = await asked.catch(() => { throw new HttpError(503, 'The public street map did not answer. Try again in a moment.'); });
  const rings = (fs: typeof water): Area[] => fs.flatMap((f) => (f.geometry?.rings ? [{ rings: f.geometry.rings }] : []));
  // EPA's map of water service areas has gaps, such as thousands of streets around Houston. Every place that is taken to
  // have sewers (towns, settled places, urban areas) is taken to have water mains as well.
  const u = [...rings(towns), ...rings(settled), ...rings(urban)], w = [...rings(water), ...u];
  const seen = new Set<string>();
  const streets = roads.flat().flatMap((r) => (r.geometry?.paths ?? []).flatMap((p) => unseen(p as [number, number][], seen)).flatMap((p) => (r.attributes.MTFCC === TRAIL ? zoned(p, String(r.attributes.NAME ?? '') || undefined, [], []) : zoned(p, String(r.attributes.NAME ?? '') || undefined, w, u))));
  const spots: HomeSpot[] = spotsOf(buildings, await extra).filter((c) => c[0] >= bbox[0] && c[0] < bbox[2] && c[1] >= bbox[1] && c[1] < bbox[3]).map((c) => { return { c, w: insideAreas(c, w), u: insideAreas(c, u) }; });
  const kx = 111_320 * Math.cos((bbox[1] * Math.PI) / 180);
  // A little less than the map's own reach, because the mains run up to 4 m beside the middle of the street.
  let lost = spots.filter((h) => nearestStreet(h.c, streets.map((s) => s.c), kx).d > REACH_M - 10);
  // Homes at the end of a long drive: the nearest street, further out.
  for (const far of FAR) {
    if (!lost.length) break;
    const dx = (far * KY) / kx, around: Box = [bbox[0] - dx, bbox[1] - far, bbox[2] + dx, bbox[3] + far];
    const wider = await Promise.all(ROAD_LAYERS.map((l) => areaQuery(`${TIGER_URL}/${l}`, around, STREETS, 'NAME', { maxAllowableOffset: far > 0.05 ? '0.0005' : '0.00005' }))).then((r) => r.flat().flatMap((f) => f.geometry?.paths ?? [])).catch(() => []);
    for (const h of lost) { const n = nearestStreet(h.c, wider, kx); if (n.d < far * KY && n.at) h.t = [Number(n.at[0].toFixed(6)), Number(n.at[1].toFixed(6))]; }
    lost = lost.filter((h) => !h.t);
  }
  return { key, bbox, streets, homes: spots };
}
