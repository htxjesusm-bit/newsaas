/**
 * What the estimated pipes of one street-level tile are laid out from (src/core/gis/estimatedPipes.ts): OpenStreetMap
 * roads (© OpenStreetMap contributors, ODbL; Esri's hosted copy, updated every few minutes), building outlines from FEMA's USA Structures,
 * and for the buildings FEMA lacks from OpenStreetMap and Microsoft (ODbL), addresses from the US DOT's National Address Database, EPA water service areas, and Census urban areas, cities, towns
 * and villages. The rest is public domain.
 * When one of them does not answer, or not in full, there is no tile: a line must never pass because something is missing.
 * OpenStreetMap is used and not the Census streets, because it also holds the lanes of mobile home parks, private roads and
 * service roads, and says which ways are only driveways or parking aisles.
 * No utility record is read or returned here, and nothing is written to the database that sign-in uses: finished
 * tiles are kept in this server's memory only.
 */
import { type EstimateTile } from '../../src/core/gis/estimatedPipes.js';
import { ESTIMATE_VERSION, LIMITS, localMetres, nearestOn, type Block, type HomeSpot, type P, type StreetPiece } from '../../src/core/gis/serviceLines.js';
import { STRUCTURES } from './engine/homes.js';
import { tileBBox } from './gisFetch.js';
import { fetchJson } from './publicGis.js';
import { HttpError } from './stripe.js';
import { EPA_WATER_SYSTEMS } from './waterSystems.js';

const URBAN = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Urban/MapServer/0';
/** Incorporated cities, towns and villages, and settled places without a government of their own. The Census calls only
 * places of about 5,000 people "urban"; smaller towns mostly have sewers and drains too. */
const PLACES = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer';
export const OSM_ROADS = 'https://services6.arcgis.com/Do88DoK2xjTUCXd1/arcgis/rest/services/OSM_NA_Highways/FeatureServer/0';
/** Buildings FEMA's imagery missed. They stand in the way of lines like any other. */
const MORE_BUILDINGS = ['https://services6.arcgis.com/Do88DoK2xjTUCXd1/arcgis/rest/services/OSM_NA_Buildings/FeatureServer/0', 'https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/MSBFP2/FeatureServer/0'];
const STREET = ['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'road'];
/** No line may cross these and no main runs in them. A house backs onto its alley; it does not front it. */
const BARRIER = ['motorway', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'];
/** Ways into one property or through a car park: not roads. */
const NOT_ROADS = ['driveway', 'parking_aisle', 'drive-through', 'drive_through', 'emergency_access'];
const quoted = (l: string[]) => l.map((x) => `'${x}'`).join(',');
const ROADS = `highway IN (${quoted([...STREET, ...BARRIER, 'track'])}) AND (service IS NULL OR service NOT IN (${quoted(NOT_ROADS)})) AND (tunnel IS NULL OR tunnel<>'yes')`;
/** What a road is for the estimate: `only` as in StreetPiece, undefined for a street with mains and houses. */
export const roadUse = (highway: string, service: string | null): StreetPiece['only'] => (BARRIER.includes(highway) || (highway === 'service' && service === 'alley') ? 'barrier' : highway === 'track' ? 'main' : undefined);
/** Metres around the tile that are read, so a house at the edge sees its road and what stands between. A house with no
 * street within that is looked at again as far as the longest line allowed. */
const REACH = 150, SURE = REACH - 20;
type Box = [number, number, number, number];
type Ring = [number, number][];
interface Area { rings: Ring[] }
/** The same number of metres on every side, in every state: a degree of longitude in Alaska is half as wide as in Texas. */
export function padded([w, s, e, n]: Box, metres: number): Box { const m = localMetres(Math.max(Math.abs(s), Math.abs(n))); return [w - metres / m.x, s - metres / m.y, e + metres / m.x, n + metres / m.y]; }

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
interface Found { attributes: Row; geometry?: { rings?: Ring[]; paths?: Ring[] }; centroid?: { x: number; y: number } }
async function rowsIn(url: string, box: Box, where: string, fields: string, most: number, more: Record<string, string> = {}): Promise<Found[]> {
  const out: Found[] = [];
  for (let at = 0; at < most; at += 2000) {
    const q = new URLSearchParams({ where, geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: fields, returnGeometry: 'true', geometryPrecision: '6', ...more, orderByFields: 'OBJECTID', resultOffset: String(at), resultRecordCount: '2000', f: 'json' });
    const d = await fetchJson(`${url}/query?${q}`, {}, 15_000_000, 20_000, 1) as { features?: Found[]; error?: { message?: string } };
    if (!Array.isArray(d.features)) throw new Error(d.error?.message ?? 'No answer.');
    out.push(...d.features); if (d.features.length < 2000) return out;
  }
  throw new Error('More than can be read.'); // a part would look like the whole
}
/** Barns and utility sheds get no pipes; shops, schools and churches have water and sewer like homes do. */
const isHome = (a: Row) => !['Agriculture', 'Utility and Misc'].includes(String(a.OCC_CLS ?? '')) && a.OUTBLDG !== 'Y';
/** An address this near a building (more for a large one) is that building's own; closer addresses are one spot. */
const OWN_M = 40, SAME_M = 12;
/** An address on this many buildings (a park, a complex) says nothing about the street each one fronts. */
const SHARED = 3;
/** The number and the street of an address line, without its unit. */
export function streetOf(line: string): { key: string; street: string } | null {
  // "4312 48 STREET" is number 4312 on 48th Street; "43-12A", "12 1/2" and "43-12 A 68 STREET" carry more of the number.
  const m = /^\s*(\d+[A-Z]?(?:-\d+[A-Z]?)?(?:\s+\d+\/\d+)?(?:\s[A-DF-MO-RT-VX-Z](?=\s+\d))?)\s+(.*\S)/i.exec(line); if (!m) return null;
  const street = m[2].replace(/(\s|,)+(#|(APT|UNIT|LOT|STE|SUITE|SPC|SPACE|TRLR|BLDG|RM|FL)\b).*$/i, '').trim();
  return street ? { key: `${m[1]} ${street}`.toUpperCase(), street } : null;
}
export interface Building { attributes: Row; geometry?: { rings?: Ring[] }; centroid?: { x: number; y: number } }
/** Every building with its outline, every address that has no building near it, and the street each one's address names. */
export function spotsOf(buildings: Building[], addresses: Row[], m: { x: number; y: number }, more: Ring[] = []): { blocks: Block[]; homes: { c: [number, number]; b: number; a?: string[] }[] } {
  const blocks: Block[] = [], homes: { c: [number, number]; b: number; r: number; own: boolean; said: Map<string, string>; listed?: string }[] = [], size = 100, cells = new Map<string, number[]>();
  const cell = (c: [number, number]) => [Math.floor((c[0] * m.x) / size), Math.floor((c[1] * m.y) / size)];
  const add = (c: [number, number], r: number, own: boolean, outline: Ring, listed?: string, guess = false) => { const i = homes.push({ c, b: blocks.push({ r: outline, home: true, ...(guess ? { guess } : {}) }) - 1, r, own, said: new Map(), listed }) - 1, k = cell(c).join(), l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]); return i; };
  for (const f of buildings) {
    const { LONGITUDE: x, LATITUDE: y, ...a } = placed(f), c: [number, number] = [Number(x), Number(y)], rings = outer(f.geometry?.rings).filter(real), ring = rings[0]; if (!Number.isFinite(c[0]) || !Number.isFinite(c[1]) || (!c[0] && !c[1])) continue;
    const at = blocks.length, guess = !ring;
    if (isHome(a)) add(c, Math.max(OWN_M, Math.sqrt(Number(a.SQMETERS) || 0)), true, ring ?? square(c, m), String(a.PROP_ADDR ?? ''), guess); else blocks.push({ r: ring ?? square(c, m) });
    for (const part of rings.slice(1)) blocks.push({ r: part, of: at });
  }
  // What the other maps add: outlines whose middle no building above covers.
  const own0 = blocks.length, parts: Block[] = [], known: { r: Ring; b: Box; at?: [number, number][] }[] = blocks.map(({ r }) => ({ r, b: boundsOf(r) })), grid = new Map<string, number[]>(), extra: { c: [number, number]; r: Ring }[] = [], file = (i: number) => { const [w, s, e, n] = known[i].b, [x0, y0] = cell([w, s]), [x1, y1] = cell([e, n]); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = `${x},${y}`, l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); } };
  known.forEach((_, i) => file(i));
  for (const r of more) {
    if (!real(r)) continue;
    const b = boundsOf(r), c: [number, number] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    const here = new Set<number>(), [x0, y0] = cell([b[0], b[1]]), [x1, y1] = cell([b[2], b[3]]); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (const i of grid.get(`${x},${y}`) ?? []) here.add(i);
    // Half of either outline inside the other: maps are often a few metres apart, and a house counted twice gets two lines.
    const size = size2(b, m), mine = spread(r, b), same = [...here].find((i) => { const q = known[i], k = size2(q.b, m); return q.b[0] <= b[2] && q.b[2] >= b[0] && q.b[1] <= b[3] && q.b[3] >= b[1] && size <= 1.5 * k && (share(mine, q.r) || (k <= 1.5 * size && share(q.at ??= spread(q.r, q.b), r))); });
    // The same building, drawn a little differently: what sticks out of the first outline counts as a part of it.
    const out = same !== undefined && r.some((q) => !insideAreas(q, [{ rings: [known[same].r] }]) && toStreet(q, [{ id: 0, c: known[same].r }], m) > OUT_M);
    if (same !== undefined && same < own0) { if (out) parts.push({ r, of: blocks[same].of ?? same }); continue; }
    if (same !== undefined && !out) continue;
    file(known.push({ r, b }) - 1); extra.push({ c, r });
  }
  const taken = new Set<number>(), near = new Map<string, number[]>(); extra.forEach(({ c }, i) => { const k = cell(c).join(), l = near.get(k); if (l) l.push(i); else near.set(k, [i]); });
  for (const a of addresses) {
    const c: [number, number] = [Number(a.Longitude), Number(a.Latitude)]; if (!a.Longitude || !a.Latitude || !Number.isFinite(c[0]) || !Number.isFinite(c[1]) || /vacant|open|land|lot\b/i.test(String(a.Addr_Type ?? ''))) continue;
    let best = -1, d = Infinity; const [cx, cy] = cell(c);
    for (let i = cx - 2; i <= cx + 2; i++) for (let j = cy - 2; j <= cy + 2; j++) for (const h of cells.get(`${i},${j}`) ?? []) { const q = Math.hypot((homes[h].c[0] - c[0]) * m.x, (homes[h].c[1] - c[1]) * m.y); if (q < homes[h].r && q < d) { best = h; d = q; } }
    if (best < 0) { // no FEMA building: one of another map, if the address lies in or right beside it
      let hit = -1, q = OWN_M / 2; for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) for (const x of near.get(`${i},${j}`) ?? []) { const e = extra[x], g = insideAreas(c, [{ rings: [e.r] }]) ? 0 : Math.hypot((e.c[0] - c[0]) * m.x, (e.c[1] - c[1]) * m.y); if (!taken.has(x) && g < q && size2(boundsOf(e.r), m) >= SHED_M2) { hit = x; q = g; } }
      if (hit >= 0) { taken.add(hit); best = add(extra[hit].c, OWN_M, true, extra[hit].r); }
    }
    const h = homes[best >= 0 ? best : add(c, SAME_M, false, square(c, m), undefined, true)], said = streetOf(`${a.AddNo_Full ?? ''} ${a.StNam_Full ?? ''}`); if (said) h.said.set(said.key, said.street);
  }
  blocks.push(...parts);
  extra.forEach(({ r }, i) => { if (!taken.has(i)) blocks.push(size2(boundsOf(r), m) >= SHED_M2 ? { r, home: true } : { r }); });
  // The address points come first: FEMA's own address column is filled from the nearest parcel and is used where there is none.
  for (const h of homes) if (!h.said.size && h.listed) { const said = streetOf(h.listed); if (said) h.said.set(said.key, said.street); }
  const count = new Map<string, number>(); for (const h of homes) for (const k of h.said.keys()) count.set(k, (count.get(k) ?? 0) + 1);
  return { blocks, homes: homes.map(({ c, b, said }) => { const a = [...new Set([...said].filter(([k]) => count.get(k)! < SHARED).map(([, v]) => v))]; return { c, b, ...(a.length ? { a } : {}) }; }) };
}
/** Smaller than this is a shed or garage. */
const SHED_M2 = 50;
/** Some FEMA outlines hold metres in place of degrees: an outline off the globe or over a mile wide is no outline. */
const real = (r: Ring) => { const [w, s, e, n] = boundsOf(r); return w >= -180 && e <= 180 && s >= -90 && n <= 90 && e - w < 0.03 && n - s < 0.03; };
/** Points spread evenly through an outline, and whether at least half of them lie in another one. */
const spread = (r: Ring, [w, s, e, n]: Box) => { const l: [number, number][] = []; for (let i = 0.5; i < 6; i++) for (let j = 0.5; j < 6; j++) { const p: [number, number] = [w + ((e - w) * i) / 6, s + ((n - s) * j) / 6]; if (insideAreas(p, [{ rings: [r] }])) l.push(p); } return l; };
const share = (l: [number, number][], r: Ring) => l.length > 0 && l.filter((p) => insideAreas(p, [{ rings: [r] }])).length >= l.length / 2;
/** Two maps' outlines of one building differ by this much without meaning anything. */
const OUT_M = 0.5;
const boundsOf = (r: Ring): Box => { let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity; for (const [x, y] of r) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); } return [w, s, e, n]; };
const size2 = ([w, s, e, n]: Box, m: { x: number; y: number }) => (e - w) * m.x * (n - s) * m.y;
/** Every separate part of a building, the largest first. Esri lists outer rings clockwise and holes the other way round. */
const outer = (rings: Ring[] = []): Ring[] => { const area = (r: Ring) => r.reduce((t, p, i) => (i ? t + (p[0] - r[i - 1][0]) * (p[1] + r[i - 1][1] - 2 * r[0][1]) : 0), 0) / 2, l = rings.filter((r) => r.length > 3).map((r) => ({ r, a: area(r) })); return (l.some((x) => x.a > 0) ? l.filter((x) => x.a > 0) : l).sort((a, b) => Math.abs(b.a) - Math.abs(a.a)).map((x) => x.r); };
/** An address without an outline stands for a small building, so that no other line runs through it. */
const square = ([x, y]: [number, number], m: { x: number; y: number }): Ring => { const a = 4 / m.x, b = 4 / m.y; return [[x - a, y - b], [x + a, y - b], [x + a, y + b], [x - a, y + b], [x - a, y - b]]; };
/** Even-odd over every ring, so holes count as outside. */
export function insideAreas([x, y]: [number, number], areas: Area[]): boolean {
  return areas.some(({ rings }) => { let on = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; });
}
/** A street cut where it enters or leaves a zone (judged at the middle of each segment). The parts in no zone are kept: they get the possible mains. */
export function zoned(path: Ring, road: Omit<StreetPiece, 'c' | 'w' | 'u'>, water: Area[], urban: Area[]): StreetPiece[] {
  const out: StreetPiece[] = [];
  for (let i = 1; i < path.length; i++) {
    const mid: [number, number] = [(path[i - 1][0] + path[i][0]) / 2, (path[i - 1][1] + path[i][1]) / 2], w = insideAreas(mid, water), u = insideAreas(mid, urban), last = out[out.length - 1];
    if (last && last.w === w && last.u === u) last.c.push(path[i]); else out.push({ c: [path[i - 1], path[i]], w, u, ...road });
  }
  return out;
}

const kept = new Map<string, Promise<EstimateTile>>(), MOST = 150;
export function estimateTile(z: number, x: number, y: number): Promise<EstimateTile> {
  if (z !== 16) throw new HttpError(400, 'Estimates are made at zoom 16.');
  const key = `${z}/${x}/${y}`, had = kept.get(key);
  if (had) return had;
  const p = build(key, tileBBox(z, x, y) as Box);
  kept.set(key, p); p.catch(() => kept.delete(key));
  if (kept.size > MOST) kept.delete(kept.keys().next().value!);
  return p;
}
/** OpenStreetMap is open to vandals: a "road" drawn from New York to Utah is none. No real one runs this many degrees without a bend. */
const JUMP = 0.2;
export const drawn = (c: Ring) => c.length > 1 && c.every((p, i) => !i || (Math.abs(p[0] - c[i - 1][0]) < JUMP && Math.abs(p[1] - c[i - 1][1]) < JUMP));
type Way = { id: number; c: Ring; n?: string[]; only?: StreetPiece['only'] };
const roadsIn = async (box: Box): Promise<Way[]> => (await rowsIn(OSM_ROADS, box, ROADS, 'OBJECTID,highway,service,name,alt_name,ref', 20_000)).flatMap((f) => {
  const a = f.attributes, n = [a.name, a.alt_name, a.ref].flatMap((x) => (x ? String(x).split(';').map((y) => y.trim()).filter(Boolean) : [])), only = roadUse(String(a.highway), a.service as string | null);
  return (f.geometry?.paths ?? []).filter(drawn).map((c) => ({ id: Number(a.OBJECTID), c, ...(n.length ? { n } : {}), ...(only ? { only } : {}) }));
});
const buildingsIn = (box: Box) => rowsIn(STRUCTURES, box, '1=1', 'OCC_CLS,OUTBLDG,PROP_ADDR,SQMETERS', 20_000, { returnCentroid: 'true' });
const addressesIn = (box: Box) => rowsIn(ADDRESSES, box, '1=1', 'Longitude,Latitude,Addr_Type,AddNo_Full,StNam_Full', 10_000, { returnGeometry: 'false' }).then((r) => r.map((f) => f.attributes));

const moreIn = (box: Box): Promise<Ring[]> => Promise.all(MORE_BUILDINGS.map((u) => rowsIn(u, box, '1=1', 'OBJECTID', 30_000))).then((l) => l.flat().flatMap((f) => outer(f.geometry?.rings)));

/** Metres from a point to the nearest road a house can front. */
export function toStreet(c: [number, number], ways: Way[], m: { x: number; y: number }): number {
  let best = Infinity; const o: P = [0, 0], at = (q: [number, number]): P => [(q[0] - c[0]) * m.x, (q[1] - c[1]) * m.y];
  for (const r of ways) if (!r.only) for (let i = 1; i < r.c.length; i++) best = Math.min(best, nearestOn(o, at(r.c[i - 1]), at(r.c[i])).d);
  return best;
}

async function build(key: string, bbox: Box): Promise<EstimateTile> {
  const wide = padded(bbox, REACH), m = localMetres((bbox[1] + bbox[3]) / 2), coarse = { maxAllowableOffset: '0.0002', geometryPrecision: '5' };
  const asked = Promise.all([
    roadsIn(wide), buildingsIn(wide), addressesIn(wide), moreIn(wide), areaQuery(EPA_WATER_SYSTEMS, wide, '1=1', 'PWSID', coarse),
    Promise.all([`${PLACES}/4`, `${PLACES}/5`, URBAN].map((u) => areaQuery(u, wide, '1=1', 'NAME', coarse))),
  ]);
  const unanswered = () => { throw new HttpError(503, 'The public street map did not answer. Try again in a moment.'); };
  const [near, buildings, listed, more, water, [towns, settled, urban]] = await asked.catch(unanswered);
  const rings = (fs: typeof water): Area[] => fs.flatMap((f) => (f.geometry?.rings ? [{ rings: f.geometry.rings }] : []));
  // EPA's map of water service areas has gaps, such as thousands of streets around Houston. Every place that is taken to
  // have sewers (towns, settled places, urban areas) is taken to have water mains as well.
  const u = [...rings(towns), ...rings(settled), ...rings(urban)], w = [...rings(water), ...u];
  let ways = near, { blocks, homes } = spotsOf(buildings, listed, m, more);
  const own = ([x, y]: [number, number]) => x >= bbox[0] && x < bbox[2] && y >= bbox[1] && y < bbox[3]; // each building belongs to one tile
  // A house at the end of a long drive: its road, and all that stands between, from further out. Only where it can have a line.
  const deep = new Set(homes.filter((h) => own(h.c) && insideAreas(h.c, w) && toStreet(h.c, near, m) > SURE).map((h) => h.c.join()));
  if (deep.size) {
    const far = padded(bbox, LIMITS.maxM + 10), [r, b, a, o] = await Promise.all([roadsIn(far), buildingsIn(far), addressesIn(far), moreIn(far)]).catch(unanswered);
    ways = r; ({ blocks, homes } = spotsOf(b, a, m, o));
  }
  const streets = ways.flatMap(({ c, ...road }) => zoned(c, road, road.only === 'main' ? [] : w, road.only === 'main' ? [] : u));
  const spots: HomeSpot[] = homes.filter((h) => own(h.c)).map((h) => ({ ...h, w: insideAreas(h.c, w), u: insideAreas(h.c, u) }));
  return { v: ESTIMATE_VERSION, key, bbox, reach: deep.size ? LIMITS.maxM : REACH, streets, blocks, homes: spots };
}
