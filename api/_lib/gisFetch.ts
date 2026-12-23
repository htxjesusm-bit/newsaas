/**
 * Retrieval of public reference records by map tile: adapters (ArcGIS REST, OpenStreetMap Overpass), normalization
 * to compact records, a shared cache (memory, plus the public_gis_tiles table when the migration is applied), and
 * area-based discovery of further public ArcGIS layers.
 */
import { septicNoun } from './septic.js';
import { createHash } from 'node:crypto';
import { HttpError } from './stripe.js';
import { assertPublicHost, fetchJson } from './publicGis.js';
import { isSocrata, parsePublicLayer, querySocrata } from './socrata.js';
import { fiberFacts, type FiberFacts } from './fiber.js';
import { inBackground } from './background.js';
import { dbResting, mapRead } from './dbLimit.js';
import { hasFilter, listedId, whereOf } from './layerFilter.js';
import { lastEditOf, loadDiscoveredCell, saveDiscoveredCell, storeRecords, type Db as StoreDb, type LayerMeta } from './gisStore.js';
import { osp } from './ospAssets.js';
import { mergeLines, simplify } from './generalize.js';
import { catalogLayersFor } from './engine/serve.js';
import { snapshotTile } from './usSnapshots.js';
import { inventoryFields } from './inventoryFields.js';
import { withoutPeople } from './personFields.js';
import { balanced, usLayersFor } from './usCatalog.js';
import { OPEN_DRAIN, openDrain } from './openDrain.js';
import { LAYER_INDEX, SOURCES, overviewZoomOf, type BBox, type RefLayer, type RefLayerId, type RefSource } from './gisRegistry.js';

/** One public record as sent to the browser. Coordinates are [lng, lat] (GeoJSON order), 6 decimals (about 0.1 m). */
export interface RefRecord {
  id: string;
  layer: RefLayerId;
  noun: string;
  name: string;
  label?: string;
  symbol?: string;
  g: { t: 'p'; c: [number, number] } | { t: 'l'; c: [number, number][] };
  a: Record<string, string>;
  /** 1 when the geometry was simplified for a zoomed-out view (display only; the full record loads at detail zoom). */
  s?: 1;
  /** Evidence details, for records served from the PostGIS store (see engine/serve.ts). */
  e?: { cls: string; v: number; ret: string; upd?: string; vm?: string; acc?: string; crs?: string; url?: string };
  /** Fiber and telecom records: placement, tier, status, owner and fiber count, only as the record states them. */
  x?: FiberFacts;
}
export interface TileResult {
  records: RefRecord[]; truncated: boolean; fetchedAt: string; error?: string;
  /** Where this answer came from: server memory, the database tile cache, or the publisher (timing logs only). */
  via?: 'mem' | 'db' | 'src';
}
/** A layer found by discovery (not in the registry). */
export interface DiscoveredLayer {
  id: string; url: string; title: string; service: string; owner: string; layer: RefLayerId; noun: string; geometry: 'line' | 'point'; countInCell: number;
  /** Coordinate system the publisher stores, license / credit text, and last data edit, as the service states them. */
  crs?: string; copyright?: string; lastEdit?: string;
  /** Catalog review: approved by a Ractify administrator, or catalogued and waiting for review. Absent: found by search only. */
  reviewed?: 'approved' | 'pending';
  /** Records are collected in Ractify's store and served from it. */
  stored?: boolean;
  /** Area that holds the layer's records, and the publisher's stated terms (nationwide catalog entries). */
  extent?: BBox; terms?: string;
}

const MAX_PER_LAYER_TILE = 4000;
/** Overview tiles cover 16 detail tiles, with simplified lines. */
const MAX_PER_OVERVIEW_TILE = 12000;
export interface TileOptions { overview?: boolean; /** Stored copies already read for this tile (storedFor). */ stored?: Map<string, { records: RefRecord[]; truncated: boolean; fetchedAt: string; at: number }> }

// ---------------------------------------------------------------- tiles

export function tileBBox(z: number, x: number, y: number): BBox {
  const n = 2 ** z;
  const lon = (i: number) => (i / n) * 360 - 180;
  const lat = (j: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / n))) * 180) / Math.PI;
  return [lon(x), lat(y + 1), lon(x + 1), lat(y)];
}
export function validTile(z: unknown, x: unknown, y: unknown): [number, number, number] {
  if (![z, x, y].every((v) => Number.isInteger(v))) throw new HttpError(400, 'Tile must be integers z, x, y.');
  const [zi, xi, yi] = [z, x, y] as number[];
  if (zi < 8 || zi > 17 || xi < 0 || yi < 0 || xi >= 2 ** zi || yi >= 2 ** zi) throw new HttpError(400, 'Tile out of range.');
  return [zi, xi, yi];
}
export const intersects = (a: BBox, b: BBox) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

// ---------------------------------------------------------------- normalization

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const pt = (c: number[]): [number, number] => [r6(c[0]), r6(c[1])];
function fmtAttr(v: unknown, f?: 'date' | 'inch' | 'ft' | 'text'): string | undefined {
  if (v === null || v === undefined) return undefined;
  if (typeof v === 'string') {
    const t = v.trim();
    if (!t || /^[?\s]+$/.test(t) || /^(UNKNOWN|NOT AVAILABLE|N\/A)$/i.test(t)) return undefined;
    if (f === 'inch' && /^\d+(\.\d+)?$/.test(t) && Number(t) > 0) return `${t} in`;
    return t.slice(0, 200);
  }
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v === 0) return undefined; // zero is the placeholder these services use for "not recorded"
    if (f === 'date') return v > 0 ? new Date(v).toISOString().slice(0, 10) : undefined;
    if (f === 'inch') return `${Math.round(v * 100) / 100} in`;
    if (f === 'ft') return `${Math.round(v * 100) / 100} ft`;
    return String(Math.round(v * 1000) / 1000);
  }
  return String(v).slice(0, 200);
}

/** What the publisher says about its columns: the record number and the dates (sent as milliseconds). */
interface LayerInfo { oid?: string; dates?: Set<string> }
type EsriFeature = { attributes?: Record<string, unknown>; geometry?: { x?: number; y?: number; paths?: number[][][]; points?: number[][] } };
/** Facts a contractor needs about an asset: kept however far down the publisher's field list they are. */
const KEY_FACT = /inv|rim|depth|cover|bury|elev|crown|diam|^dia|size|width|height|mater|^mat|pipe_?type|instal|year|const|own|status|stage|facility|asset|_id$|^id$|name|slope|length|pressure|type|class|shape|comment|note|locat|street|address|datum|accura|source/i;
/** Never passed on: editors', inspectors' and customers' names and contacts, columns that are only bookkeeping, and what
 * service line inventories say about a household (sensitive populations, disadvantaged, income, medical need). */
const NOT_SHOWN = /^(shape|globalid|objectid|fid|se_anno|gdb_)|(creat|edit|modif|updat)\w*_?(user|by)$|^(creator|editor|contact|att_source)$|contact_?(name|person)|user_?name|phone|e_?mail|cust(omer|_?type|_?name|_?id)|inspector|resident|occupant|tenant|accounts?_?(no|num|id|name|service|$)|acct|billing|bill_(amt|dt|stat)|_acct|utb_|register_?read|dials_read|sensitive_?pop|disadvantaged|low_?income|medical/i;
/** A water meter belongs to one customer's property: only what describes the device is passed on, never who or how much. */
const METER_FACT = /^(wm_|ums_)?(meter_?)?(size|type|mater(ial)?|diam(eter)?|manufacturer|brand|model|status|lifecycle_?status|owned_?by|owner|maint_?by|elevation|bury_?depth|depth|pressure_?zone|facility_?id|asset_?id)\d?$|^(meter_?(size|type|status)|install_?(date|year)|date_?installed)$/i;
const MAX_FACTS = 40;
/** Columns kept for a record whose source has no hand-written field list, in the publisher's order. */
function factKeys(a: Record<string, unknown>, noun: string): string[] {
  // An inventory address is a location only. Publishers use arbitrary column names for household data.
  if (noun === 'Water service line (inventory record)') return [];
  const keys = withoutPeople(Object.keys(a)).filter((k) => !NOT_SHOWN.test(k) && (noun !== 'Water meter' || METER_FACT.test(k)));
  if (keys.length <= 25) return keys;
  const keep = new Set(keys.filter((k) => KEY_FACT.test(k)).slice(0, MAX_FACTS));
  for (const k of keys) { if (keep.size >= 25) break; keep.add(k); }
  return keys.filter((k) => keep.has(k));
}

/** A short stable key of a shape. */
function shapeKey(g: EsriFeature['geometry']): string { let h = 5381; for (const c of JSON.stringify(g ?? null)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return `g${h.toString(36)}`; }
/** Whether a path's own box meets a tile. */
function touches(p: number[][], [w, s, e, n]: BBox): boolean { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return x0 <= e && x1 >= w && y0 <= n && y1 >= s; }

/**
 * Each record once, and only lines that have a length. A layer joined to a work-order table sends one row per visit, all
 * with the same number and shape (Casper, WY: 237 repeats in one tile); rows that share a number but not a shape are
 * different records and keep both. Lines under about 10 cm collapse to one point and cannot be drawn.
 */
function distinct(records: RefRecord[]): RefRecord[] {
  const shape = new Map<string, string>(), out: RefRecord[] = [];
  for (const r of records) {
    if (r.g.t === 'l') { const [x, y] = r.g.c[0]; if (r.g.c.every((p) => p[0] === x && p[1] === y)) continue; }
    const g = JSON.stringify(r.g.c), had = shape.get(r.id);
    if (had === g) continue;
    const id = had === undefined ? r.id : `${r.id}:${shapeKey(r.g.c as never)}`;
    if (shape.has(id) && id !== r.id) continue;
    shape.set(id, g); out.push(id === r.id ? r : { ...r, id });
  }
  return out;
}

export function normalizeArcGIS(layer: Pick<RefLayer, 'id' | 'layer' | 'noun' | 'symbol' | 'fields' | 'describe' | 'derive'>, features: EsriFeature[], info: LayerInfo = {}, within?: BBox): RefRecord[] {
  const out: RefRecord[] = [];
  for (const f of features) {
    const a = layer.derive ? { ...f.attributes, ...layer.derive(f.attributes ?? {}) } : f.attributes ?? {};
    const given = a[info.oid ?? ''] ?? a.OBJECTID ?? a.objectid ?? a.FID ?? a.OBJECTID_1 ?? a.OID ?? a.ESRI_OID;
    // Some database views send no usable record number: the shape then identifies the record.
    const oid = given === undefined || given === null || (typeof given === 'number' && !Number.isInteger(given)) ? shapeKey(f.geometry) : given;
    const attrs: Record<string, string> = {};
    if (layer.fields) for (const [k, label, fm] of layer.fields) { const v = fmtAttr(a[k], fm); if (v) attrs[label] = v; }
    else for (const k of factKeys(a, layer.noun)) { const t = fmtAttr(a[k], info.dates?.has(k) || (!info.dates && /date/i.test(k)) ? 'date' : undefined); if (t) attrs[k] = t; }
    const d = layer.describe?.(a) ?? { name: `${layer.noun} ${oid ?? out.length + 1}` };
    const x = layer.layer === 'telecom' ? fiberFacts(a) : undefined;
    const base = { layer: layer.layer, noun: layer.noun, name: d.name.slice(0, 120), label: d.label?.slice(0, 120) || undefined, symbol: layer.symbol, a: attrs, ...(x ? { x } : {}) };
    const g = f.geometry;
    if (!g) continue;
    if (typeof g.x === 'number' && typeof g.y === 'number') out.push({ ...base, id: `${layer.id}:${oid}`, g: { t: 'p', c: pt([g.x, g.y]) } });
    else if (g.points?.length) g.points.forEach((p, i) => out.push({ ...base, id: `${layer.id}:${oid}:${i}`, g: { t: 'p', c: pt(p) } }));
    // A circuit kept as one record spans the whole county: only its pieces near the tile are sent.
    else if (g.paths?.length) g.paths.forEach((p, i) => { if (p.length > 1 && (!within || g.paths!.length < 2 || touches(p, within))) out.push({ ...base, id: g.paths!.length > 1 ? `${layer.id}:${oid}:${i}` : `${layer.id}:${oid}`, g: { t: 'l', c: p.map(pt) } }); });
  }
  return distinct(out);
}

/**
 * Records of an ArcGIS layer in a box, paged. With `simplify` (degrees), the publisher's server generalizes line
 * geometry to that tolerance before sending it (maxAllowableOffset): for display at a zoomed-out scale only.
 */
/** Layers whose server refused to page its answers. */
const unpaged = new Set<string>();
async function queryArcGISRaw(url: string, bbox: BBox, simplify?: number, ask?: string[], where = whereOf(url), depth = 0): Promise<{ features: EsriFeature[]; truncated: boolean; info: LayerInfo }> {
  const features: EsriFeature[] = [];
  const info: LayerInfo = {};
  let offset = 0; let truncated = false;
  const max = simplify ? MAX_PER_OVERVIEW_TILE : MAX_PER_LAYER_TILE;
  for (let page = 0; page < 12; page++) {
    const q = new URLSearchParams({ where, geometry: bbox.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: ask?.join(',') ?? '*', returnGeometry: 'true', outSR: '4326', f: 'json' });
    if (!unpaged.has(url)) { q.set('resultOffset', String(offset)); q.set('resultRecordCount', simplify ? '2000' : '1000'); }
    if (simplify) { q.set('maxAllowableOffset', String(simplify)); q.set('geometryPrecision', '6'); }
    const r = await fetchJson(`${url}/query?${q}`) as { features?: EsriFeature[]; exceededTransferLimit?: boolean; error?: { message?: string }; objectIdFieldName?: string; fields?: { name: string; type: string }[] };
    // Older servers cannot page: asked again for the whole box, then for its quarters where one answer is not enough.
    if (r.error && /pagination/i.test(r.error.message ?? '') && !unpaged.has(url)) { unpaged.add(url); page--; continue; }
    if (r.error) throw new HttpError(502, `The service refused the query: ${r.error.message ?? 'error'}.`);
    if (r.fields) { info.oid = r.objectIdFieldName ?? r.fields.find((x) => x.type === 'esriFieldTypeOID')?.name; info.dates = new Set(r.fields.filter((x) => x.type === 'esriFieldTypeDate').map((x) => x.name)); }
    const got = r.features ?? [];
    if (r.exceededTransferLimit && got.length && unpaged.has(url)) {
      if (depth >= 2) { features.push(...got); truncated = true; break; }
      const [w, s, e, n] = bbox, mx = (w + e) / 2, my = (s + n) / 2;
      const seen = new Set<string>();
      for (const part of await Promise.all(([[w, s, mx, my], [mx, s, e, my], [w, my, mx, n], [mx, my, e, n]] as BBox[]).map((b) => queryArcGISRaw(url, b, simplify, ask, where, depth + 1)))) {
        truncated ||= part.truncated;
        for (const f of part.features) { const k = JSON.stringify(f.geometry); if (!seen.has(k)) { seen.add(k); features.push(f); } } // a line across two quarters comes back twice
      }
      if (features.length > max) truncated = true;
      break;
    }
    features.push(...got);
    if (!r.exceededTransferLimit || !got.length) break;
    offset += got.length;
    if (features.length >= max) { truncated = true; break; }
  }
  return { features: features.slice(0, max), truncated, info };
}

// ---------------------------------------------------------------- OpenStreetMap

// Public instances listed at wiki.openstreetmap.org/wiki/Overpass_API; the main instance is often at capacity, so each gets a short timeout.
const OVERPASS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
type OsmEl = { type: 'node' | 'way'; id: number; lat?: number; lon?: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] };

/** Classifies one OpenStreetMap element into a Ractify layer, or null when it is not a utility feature. */
export function classifyOsm(t: Record<string, string>, isWay: boolean): { layer: RefLayerId; noun: string; symbol?: string } | null {
  const sub = (t.substance ?? t.type ?? '').toLowerCase();
  if (isWay) {
    if (t.power === 'cable') return { layer: 'electric', noun: t.location === 'underground' || t.location === 'underwater' ? 'Power cable (underground, as mapped)' : 'Power cable' };
    if (t.power === 'line') return { layer: 'electric', noun: 'Overhead power line' };
    if (t.power === 'minor_line') return { layer: 'electric', noun: 'Overhead distribution line' };
    if (t.man_made === 'pipeline') {
      if (/gas|methane/.test(sub)) return { layer: 'gas', noun: 'Gas pipeline (OSM)' };
      if (/water/.test(sub)) return { layer: 'water', noun: 'Water pipeline (OSM)' };
      if (/sew|waste/.test(sub)) return { layer: 'sewer', noun: 'Sewer pipeline (OSM)' };
      if (/oil|petrol|fuel|hydrocarbon|crude/.test(sub)) return { layer: 'pipeline', noun: 'Oil / fuel pipeline (OSM)' };
      return { layer: 'utility', noun: 'Pipeline, substance not stated (OSM)' };
    }
    if (t.telecom === 'line' || t.communication === 'line' || t.telecom === 'cable') return { layer: 'telecom', noun: 'Telecom line (OSM)' };
    return null;
  }
  if (t.emergency === 'fire_hydrant') return { layer: 'water', noun: 'Fire hydrant (OSM)', symbol: 'F' };
  if (t.power === 'tower') return { layer: 'electric', noun: 'Transmission tower', symbol: 'T' };
  if (t.power === 'pole' || t.man_made === 'utility_pole') return { layer: 'pole', noun: t.power === 'pole' ? 'Power pole' : 'Utility pole', symbol: 'P' };
  if (t.man_made === 'street_cabinet') return t.street_cabinet === 'power' ? { layer: 'electric', noun: 'Power cabinet', symbol: 'C' } : { layer: t.street_cabinet === 'telecom' ? 'telecom' : 'cabinet', noun: t.street_cabinet === 'telecom' ? 'Telecom cabinet' : 'Street cabinet', symbol: 'C' };
  if (t.manhole) {
    const m = t.manhole;
    const layer: RefLayerId = m === 'telecom' ? 'telecom' : m === 'sewer' ? 'sewer' : m === 'drain' ? 'storm' : m === 'water' ? 'water' : m === 'gas' ? 'gas' : m === 'power' ? 'electric' : 'utility';
    return { layer, noun: `${m === 'yes' ? 'Manhole' : `${m[0].toUpperCase()}${m.slice(1)} manhole`} (OSM)`, symbol: 'M' };
  }
  return null;
}

export function overpassTileQuery([w, s, e, n]: BBox) {
  const b = `(${s},${w},${n},${e})`;
  return `[out:json][timeout:25];(way["power"~"^(line|minor_line|cable)$"]${b};way["man_made"="pipeline"]${b};way["telecom"~"^(line|cable)$"]${b};way["communication"="line"]${b};node["power"~"^(pole|tower)$"]${b};node["man_made"~"^(utility_pole|street_cabinet)$"]${b};node["manhole"]${b};node["emergency"="fire_hydrant"]${b};);out tags geom;`;
}
export function normalizeOsm(els: OsmEl[]): RefRecord[] {
  const out: RefRecord[] = [];
  for (const e of els) {
    const t = e.tags ?? {};
    const c = classifyOsm(t, e.type === 'way');
    if (!c) continue;
    const a: Record<string, string> = { 'OSM id': `${e.type}/${e.id}` };
    for (const k of ['operator', 'owner', 'ref', 'voltage', 'substance', 'location', 'diameter', 'material', 'cables', 'circuits', 'start_date', 'fire_hydrant:type', 'street_cabinet']) if (t[k]) a[k] = t[k].slice(0, 120);
    const name = t.name || t.ref || `${c.noun.replace(/ \(OSM\)$/, '')} ${e.id}`;
    const label = [t.operator, t.voltage && `${Math.round(Number(t.voltage) / 1000) || t.voltage} kV`].filter(Boolean).join(' · ') || undefined;
    if (e.type === 'node' && typeof e.lat === 'number' && typeof e.lon === 'number') out.push({ id: `osm:n${e.id}`, ...c, name, label, a, g: { t: 'p', c: pt([e.lon, e.lat]) } });
    else if (e.type === 'way' && (e.geometry?.length ?? 0) > 1) out.push({ id: `osm:w${e.id}`, ...c, name, label, a, g: { t: 'l', c: e.geometry!.map((p) => pt([p.lon, p.lat])) } });
  }
  return out;
}

async function queryOverpass(bbox: BBox): Promise<OsmEl[]> {
  for (const endpoint of OVERPASS) {
    try {
      const r = await fetchJson(endpoint, { method: 'POST', body: new URLSearchParams({ data: overpassTileQuery(bbox) }), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 15_000_000, 12_000, 0) as { elements?: OsmEl[] };
      if (Array.isArray(r.elements)) return r.elements;
    } catch { /* next instance */ }
  }
  throw new HttpError(503, 'OpenStreetMap servers are busy.');
}

// ---------------------------------------------------------------- cache

type CacheRow = TileResult & { at: number };
const memory = new Map<string, CacheRow>();
const inflight = new Map<string, Promise<TileResult>>();
const MAX_MEMORY = 1500;
const ttlFor = (cls: RefSource['class']) => (cls === 'official_record' || cls === 'discovered' ? 24 : 24 * 7) * 3600_000;

type Db = StoreDb;
// After an error (table not created yet, a network fault) the database tile cache is skipped for a minute, then tried
// again: one passing fault must not send every later tile of this server instance to the publishers.
let dbCacheOffUntil = 0;
const dbCacheOk = () => !dbResting() && Date.now() >= dbCacheOffUntil;
const dbCacheFault = () => { dbCacheOffUntil = Date.now() + 60_000; };

/** The key a layer's tiles are stored under. Layers read with a condition have their own, so older unfiltered copies are never served. */
const cacheIdOf = (layer: { id: string; url?: string }, ov: boolean) => `${layer.id}${ov ? '@ov' : ''}${hasFilter(layer.url, layer.id) ? '@only' : ''}`;

const dbGet = async (db: Db | null, key: string, z: number, x: number, y: number) => (await storedTiles(db, [key], z, x, y)).get(key) ?? null;
/** A copy saved before a column was ruled out still holds it: the rule applies to what is read back as well. */
function checked(r: RefRecord): RefRecord {
  const keys = Object.keys(r.a ?? {}), keep = withoutPeople(keys);
  return keep.length === keys.length ? r : { ...r, a: Object.fromEntries(keep.map((k) => [k, r.a[k]])) };
}
/** Stored copies of many layers in one tile, read together: one question to the database, not one per layer. */
async function storedTiles(db: Db | null, keys: string[], z: number, x: number, y: number): Promise<Map<string, CacheRow>> {
  const out = new Map<string, CacheRow>();
  if (!db || !keys.length || !dbCacheOk()) return out;
  try {
    const r = await mapRead<{ data: { layer_id: string; records: RefRecord[]; truncated: boolean; fetched_at: string }[] | null; error: unknown }>(() => db.from('public_gis_tiles').select('layer_id, records, truncated, fetched_at').in('layer_id', keys).eq('z', z).eq('x', x).eq('y', y));
    if (r === 'slow') return out; // the tile then comes from the publisher
    const { data, error } = r;
    if (error) { dbCacheFault(); return out; }
    for (const d of data ?? []) {
      const at = Date.parse(d.fetched_at);
      if (Array.isArray(d.records) && Number.isFinite(at)) out.set(d.layer_id, { records: d.layer_id.startsWith('d-') ? d.records.map(checked) : d.records, truncated: d.truncated, fetchedAt: d.fetched_at, at });
    }
  } catch { dbCacheFault(); }
  return out;
}
/** Reads the stored tiles of these layers that this server does not already hold in memory. */
export const storedFor = (db: Db | null, layers: { id: string; url?: string }[], z: number, x: number, y: number, ov: boolean) =>
  storedTiles(db, layers.map((l) => cacheIdOf(l, ov)).filter((id) => !memory.has(`${id}/${z}/${x}/${y}`)), z, x, y);

/** Writes wait their turn, two at a time: a dense city must not crowd out sign-in and saved work in the same database. */
let writing = 0;
const waiting: (() => void)[] = [];
const MAX_WAITING = 300;
async function inTurn(job: () => Promise<void>): Promise<void> {
  if (writing >= 2) { if (waiting.length >= MAX_WAITING) return; await new Promise<void>((go) => waiting.push(go)); } else writing++;
  let limit: ReturnType<typeof setTimeout> | undefined;
  // A write that hangs gives up its turn, so it never blocks the ones after it.
  try { await Promise.race([job(), new Promise<void>((r) => { limit = setTimeout(r, 15_000); })]); } finally { clearTimeout(limit); const next = waiting.shift(); if (next) next(); else writing--; }
}
const dbPut = (db: Db | null, key: string, z: number, x: number, y: number, r: TileResult) => inTurn(() => putTile(db, key, z, x, y, r));
async function putTile(db: Db | null, key: string, z: number, x: number, y: number, r: TileResult) {
  if (!db || !dbCacheOk()) return;
  const [w, s, e, n] = tileBBox(z, x, y);
  try {
    const { error } = await db.from('public_gis_tiles').upsert({ layer_id: key, z, x, y, records: r.records, truncated: r.truncated, record_count: r.records.length, fetched_at: r.fetchedAt, west: w, south: s, east: e, north: n });
    if (error) dbCacheFault();
  } catch { dbCacheFault(); }
}

/**
 * Publishers that are not answering. A silent service would otherwise hold every tile of its layers for a minute (three
 * tries of 20 s), and the area's status with it. One layer waits at most TILE_LIMIT, and a service that failed twice
 * in a row is left alone for QUIET: its layers say so at once, and the map asks again by itself.
 */
export const TILE_LIMIT = 22_000, QUIET = 60_000;
const trouble = new Map<string, { n: number; until: number }>();
const serviceOf = (url = '') => url.replace(/\/\d+$/, '');
async function askPublisher<T>(service: string, ask: () => Promise<T>): Promise<T> {
  const t = trouble.get(service);
  if (t && t.until > Date.now()) throw new HttpError(503, 'The data service is not answering. It is asked again in a minute.');
  let limit: ReturnType<typeof setTimeout> | undefined;
  try {
    const r = await Promise.race([ask(), new Promise<never>((_, no) => { limit = setTimeout(() => no(new HttpError(502, 'The data service did not answer in time. Try again or zoom in.')), TILE_LIMIT); })]);
    trouble.delete(service);
    return r;
  } catch (e) {
    // Only silence counts. A layer that answers with an error of its own says nothing about its neighbors.
    if (e instanceof HttpError && /did not answer in time|is busy/.test(e.message)) {
      const n = (trouble.get(service)?.n ?? 0) + 1;
      if (trouble.size > 500) trouble.clear();
      trouble.set(service, { n, until: n >= 2 ? Date.now() + QUIET : 0 });
    }
    throw e;
  } finally { clearTimeout(limit); }
}

/** Records of one layer in one tile, from cache when fresh. Failures are returned, never thrown, so other layers still load. */
export async function layerTile(layer: Pick<RefLayer, 'id' | 'layer' | 'noun' | 'symbol' | 'fields' | 'describe' | 'derive' | 'ask' | 'where' | 'adapter' | 'url' | 'coverage'>, cls: RefSource['class'], z: number, x: number, y: number, db: Db | null, store?: LayerMeta, opts: TileOptions = {}): Promise<TileResult> {
  const bbox = tileBBox(z, x, y);
  if (!intersects(bbox, layer.coverage)) return { records: [], truncated: false, fetchedAt: new Date().toISOString() };
  // Immutable public releases already have a spatial index. A tile can be answered locally, even if
  // the remote map service is down. Never substitute today's date for the snapshot's retrieval date.
  if (layer.adapter === 'snapshot') {
    try {
      const { features, fetchedAt } = await snapshotTile(layer.id, z, x, y, bbox);
      const records = normalizeArcGIS(layer, features, {}, bbox);
      return { records: records.slice(0, MAX_PER_LAYER_TILE), truncated: records.length > MAX_PER_LAYER_TILE, fetchedAt, via: 'src' };
    } catch {
      return { records: [], truncated: false, fetchedAt: new Date().toISOString(), error: 'The public dataset could not be read. Try again later.' };
    }
  }
  const ov = !!opts.overview && layer.adapter === 'arcgis';
  // Overview tiles are cached under their own key; their simplified geometry is never written to the PostGIS store,
  // which keeps only full-resolution records.
  const cacheId = cacheIdOf(layer, ov);
  const key = `${cacheId}/${z}/${x}/${y}`;
  // A tile is fresh while within its time limit and newer than the publisher's last edit (incremental refresh).
  const edited = lastEditOf(layer.id);
  const maxAge = Math.min(ttlFor(cls), edited ? Math.max(0, Date.now() - edited) : Infinity);
  const m = memory.get(key);
  if (m && Date.now() - m.at < maxAge) return { ...m, via: 'mem' };
  if (inflight.has(key)) return inflight.get(key)!;
  const p = (async (): Promise<TileResult> => {
    const row = opts.stored ? opts.stored.get(cacheId) ?? null : await dbGet(db, cacheId, z, x, y);
    const cached = row && Date.now() - row.at <= maxAge ? row : null;
    if (cached) { remember(key, cached); return { ...cached, via: 'db' }; }
    try {
      let records: RefRecord[]; let truncated = false;
      if (layer.adapter === 'osm') records = normalizeOsm(await queryOverpass(bbox));
      else {
        // Overview: about half a screen pixel at the most zoomed-in scale the tile is shown at (its zoom + 2).
        const r = await askPublisher(serviceOf(layer.url), () => isSocrata(layer.url!) ? querySocrata(layer.url!, bbox, ov ? MAX_PER_OVERVIEW_TILE : MAX_PER_LAYER_TILE)
          : queryArcGISRaw(layer.url!, bbox, ov ? 360 / (256 * 2 ** (z + 2)) / 2 : undefined, inventoryFields(layer.id) ?? layer.ask, layer.where));
        records = normalizeArcGIS(layer, r.features, r.info, bbox); truncated = r.truncated;
        if (ov) records = overviewRoutes(layer, records, z).map((r) => ({ ...r, id: r.id.replace(`:o${z}:`, `:o${z}/${x}/${y}:`) }));
      }
      const res: TileResult = { records, truncated, fetchedAt: new Date().toISOString() };
      remember(key, { ...res, at: Date.now() });
      // Durable copies: the tile (fast re-serving) and, for connected layers' detail tiles, the records in PostGIS.
      // A catalog layer's records are stored only by the collector, once the layer is approved. Written
      // after the answer is sent where the platform allows it; otherwise waited for, bounded.
      const meta = ov ? undefined : store ?? metaFor(layer.id);
      const writes = Promise.all([dbPut(db, cacheId, z, x, y, res), meta ? inTurn(async () => { await storeRecords(db, meta, records); }) : null]);
      if (!inBackground(writes)) await Promise.race([writes, new Promise((r) => setTimeout(r, 4000))]);
      return { ...res, via: 'src' };
    } catch (e) {
      const stale = m ?? row; // an older copy, with its date, is better than nothing
      const msg = e instanceof HttpError ? e.message : 'The service did not answer.';
      return stale ? { ...stale, error: `${msg} Showing records retrieved ${stale.fetchedAt.slice(0, 10)}.` } : { records: [], truncated: false, fetchedAt: new Date().toISOString(), error: msg };
    }
  })();
  inflight.set(key, p);
  try { return await p; } finally { inflight.delete(key); }
}
/**
 * Zoomed-out display of a line layer: segments that continue each other are joined into routes and simplified to
 * under a screen pixel at the most zoomed-in scale the tile is shown at. Display only: each route names how many
 * source records it joins, and the records themselves (identity, attributes, full geometry) load at street level.
 */
export function overviewRoutes(layer: Pick<RefLayer, 'id' | 'layer' | 'noun'>, records: RefRecord[], z: number): RefRecord[] {
  const lines = records.filter((r): r is RefRecord & { g: { t: 'l' } } => r.g.t === 'l');
  const tol = 360 / (256 * 2 ** (z + 1.5));
  // Compact: the browser names routes from the layer; ids are stable for the same tile and data.
  return mergeLines(lines.map((r) => r.g.c)).map((m, i) => ({
    id: `${layer.id}:o${z}:${i}`, layer: layer.layer, noun: layer.noun, name: '',
    g: { t: 'l' as const, c: simplify(m.path, tol) }, a: { n: String(m.parts) }, s: 1 as const,
  }));
}

function metaFor(layerId: string): LayerMeta | undefined {
  const l = LAYER_INDEX.get(layerId);
  return l && !l.noStore ? { id: l.id, sourceId: l.source.id, agency: l.source.provider, url: l.url, cls: l.source.class, confidence: l.source.confidence, license: l.source.license } : undefined;
}
function remember(key: string, row: CacheRow) {
  if (memory.size >= MAX_MEMORY) memory.delete(memory.keys().next().value!);
  memory.set(key, row);
}

/** Registry layers that cover a tile at its zoom. */
export function registryLayersFor(ids: string[], z: number) {
  return ids.map((id) => LAYER_INDEX.get(id)).filter((l): l is NonNullable<typeof l> => !!l && l.tileZoom === z);
}
/** Registry layers that have simplified overview tiles at this zoom. */
export function registryOverviewLayersFor(ids: string[], z: number) {
  return ids.map((id) => LAYER_INDEX.get(id)).filter((l): l is NonNullable<typeof l> => !!l && overviewZoomOf(l) === z);
}
export { overviewZoomOf };

// ---------------------------------------------------------------- discovery

export const DISCOVERY_TERMS = ['water main', 'sewer main', 'gravity main', 'force main', 'storm sewer', 'storm drain', 'hydrant', 'manhole', 'gas main', 'fiber', 'electric line', 'water line', 'sanitary sewer', 'storm inlet', 'conduit', 'telecommunication'];
const EXCLUDE = /\b(prop_|projected|annotation|label|anno|boundar|area|zone|district|basin|parcel|easement|project|break|leak|odor|survey|report|request|complaint|inspection|test|training|demo|copy|sample|abandon|proposed|future|planned|plan\b|dashboard|tweet|damage|flood|retention|service area|coverage|availability|ccn|buffer|heat ?map|density|grid|index|cip)\w*/i;

/** Words that say who or where a service is about. In a title they block only layers that do not name a pipe or structure
 * themselves: "Sewer District" holding "Gravity Sewer Pipe" is a utility district's network, not its boundary. */
const PLACE_WORDS = /\b(boundar|areas?\b|zones?\b|districts?\b|basins?\b|parcel|easement)\w*/gi;
/** A utility district named in front of its own pipes: "Harris County MUD District Water Mains". Whatever is left must
 * still name a pipe, so "Water District" alone stays a boundary. */
const OWNER_DISTRICT = /^.*?\bdistrict'?s?\b(?!.*\b(boundar|limit|area|zone)\w*)/i;

/** A layer name as words: "wsWater_Main" is "water water main", "ssManhole" is "sanitary sewer manhole". The short
 * prefixes are the usual GIS codes for each network (ss and san sanitary, ws and wtr water, sd and stm storm). */
const CODES: Record<string, string> = { ss: 'sanitary sewer', san: 'sanitary sewer', sswr: 'sanitary sewer', swr: 'sewer', ws: 'water', wtr: 'water', recw: 'reclaimed water', sd: 'storm', stm: 'storm', strm: 'storm' };
/** Towns, not sanitary sewers: "San Ysidro Water Lines", "San_Benito_Mains". */
export const SAN_PLACE = /\bsan(?=[ _]?(ysidro|benito|juan|francisco|diego|jose|antonio|mateo|luis|marcos|bernardino|clemente|bruno|carlos|rafael|ramon|leandro|gabriel|dimas|fernando|jacinto|joaquin|angelo|marino|elijo|miguel|saba|felipe|patricio|pedro|anselmo|pablo|lorenzo|simeon|martin|geronimo|ildefonso|manuel|tan|elizario|augustine|jon|xavier|andreas)\b)/gi;
export const spelled = (full: string) => {
  // A database path in front ("Utilities.SDE.swr_manholes") is not part of the name.
  const name = full.replace(/^(?:[\w$"\\]+\.){1,2}(?=[A-Za-z]\w*$)/, '').replace(SAN_PLACE, 'saint');
  if (/^w[ _](?=(system |control )?valves?\b|hydrants?\b|pump ?stations?\b)/i.test(name)) return `water ${name.slice(2).toLowerCase()}`;
  // Esri's own water utility template: wMain, wPressurizedMain, wLateralLine; swMain, swGravityMain, swCulvert.
  const esri = /^(?:.*\.)?(w|sw)(?=[A-Z][a-z])/.exec(name);
  if (esri) return `${esri[1] === 'w' ? 'water' : 'storm'} ${name.slice(esri[0].length).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase()}`.trim();
  const code = /^([a-z]{2,4})[A-Z]|^([A-Za-z]{2,4})_/.exec(name), c = (code?.[1] ?? code?.[2] ?? '').toLowerCase();
  const words = name.replace(/^([a-z]{2,4})(?=[A-Z])/, '$1 ').replace(/[_-]+/g, ' ').toLowerCase().trim();
  return CODES[c] ? words.replace(/^\S+/, CODES[c]) : words;
};
/** Spanish layer names, as Puerto Rico's agencies write them. Only names that state a pipe or structure. */
const SPANISH: [RegExp, string][] = [
  [/^(l[ií]neas?|tuber[ií]as?) (matriz|matrices|de agua potable)$/i, 'water main'], [/^hidrantes?$/i, 'fire hydrant'],
  [/^(l[ií]neas?|tuber[ií]as?) de gravedad$|^alcantarillado sanitario$/i, 'sewer gravity main'], [/^(l[ií]neas?|tuber[ií]as?) de bombeo$/i, 'sewer force main'],
  [/^alcantarillado pluvial$|^tuber[ií]as? pluvial(es)?$/i, 'storm sewer main'],
];
export const english = (name: string) => SPANISH.find(([re]) => re.test(name.normalize('NFC').replace(/_/g, ' ').trim()))?.[1] ?? name;
/** Classifies a layer from its name and service title; null when it is not a buried or overhead utility network. */
export function classifyLayer(name: string, service: string, geometry: 'line' | 'point', fields: string[] = []): { layer: RefLayerId; noun: string } | null {
  name = english(name);
  const septic = septicNoun(name, service, geometry); if (septic) return { layer: 'sewer', noun: septic };
  if (geometry === 'line' && openDrain(name, service)) return { layer: 'storm', noun: OPEN_DRAIN };
  // A catch basin is a storm inlet; any other "basin" is a drainage area.
  const plain = (t: string) => t.replace(/catch[ _-]?basins?/gi, 'inlet');
  const about = plain(service).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(PLACE_WORDS, ' ');
  const bare = plain(name).replace(/_/g, ' ').replace(/^.*\bdbo\./i, ''), afterDistrict = bare.replace(OWNER_DISTRICT, ' ').trim();
  if (EXCLUDE.test(plain(name)) || afterDistrict !== bare) {
    const c = afterDistrict !== bare && !EXCLUDE.test(afterDistrict) && !EXCLUDE.test(about) ? classifyText(spelled(afterDistrict), geometry) : null;
    return c && c.layer !== 'utility' ? c : null;
  }
  if (EXCLUDE.test(plain(service))) {
    if (EXCLUDE.test(about)) return null;
    const c = classifyText(spelled(name), geometry);
    return c && c.layer !== 'utility' ? c : null;
  }
  // The layer's own name decides first, then its field names (e.g. DRAINAGE_ID), then the headings over it, the nearest
  // first: "Water Distribution / PWBaseMap Sewer" holds water valves. The service title comes last (it often names every
  // network), without catalog category words such as "Utilities & Communication" that say nothing about the network.
  // Lead and Copper Rule service line inventories (required of every community water system): water service lines,
  // one record per connection, known by their name or by the rule's own columns.
  const LCRR_FIELD = /^(ever_?lead|lead_?connector|lead_?solder|gooseneck|(util|cust|sys|pws|private|public)_?(side_?)?(mat(erial)?|matl)|lsl_?\w*|sl_?(mat(erial)?|class(ification)?|category))$/i;
  if (/\b(lcrr|lsli|lsl[ _-]?inventory|lead[ _-]?(and[ _-]?copper|service[ _-]?lines?)|service[ _-]?lines?[ _-]?inventory)\b/i.test(`${name} ${service}`.replace(/_/g, ' ')) || fields.filter((f) => LCRR_FIELD.test(f)).length >= 2)
    return { layer: 'water', noun: 'Water service line (inventory record)' };
  const own = classifyText(spelled(name), geometry);
  if (own && own.layer !== 'utility') return own;
  const byFields = fields.length ? classifyText(`${name} ${fields.join(' ')}`.toLowerCase().replace(/_/g, ' '), geometry) : null;
  if (byFields && byFields.layer !== 'utility') return byFields;
  const under = (text: string) => classifyText(`${name} ${text.replace(/utilit(y|ies)\s*(and|&|_)?\s*communications?/gi, ' ').replace(/_/g, ' ')}`.toLowerCase(), geometry);
  for (const h of headings(service)) if (oneNetwork(h)) { const c = under(h); if (c && c.layer !== 'utility') return c; }
  return under(service) ?? byFields ?? own;
}
/** The headings over a layer, the nearest first, and the title of its service last. */
export const headings = (service: string): string[] => { const p = service.split(' / '), title = p.pop()!; return [...p.reverse(), title]; };
/** Whether a heading speaks of one network only: "Water and Sewer" does not say which one a layer called "Valves" is in. */
const oneNetwork = (h: string) => [/storm|drain/i, /sewer|sanitary|waste ?water/i, /(?<!storm ?|waste ?)water|potable/i].filter((re) => re.test(h.replace(/_/g, ' '))).length === 1;

function classifyText(t: string, geometry: 'line' | 'point'): { layer: RefLayerId; noun: string } | null {
  // Common GIS abbreviations in layer names (Denver UTIL_SANMAIN_L, UTIL_STMMAIN_L; SS_MAINS, SD_PIPES).
  if (geometry === 'line' && /(^|[^a-z])(san|ss|sswr)[ _-]?(main|mains|line|lines|pipe|pipes|gravity|swr|sewer)s?([^a-z]|$)|sanmain|sanswr/.test(t)) return { layer: 'sewer', noun: 'Sewer main' };
  if (geometry === 'line' && /(^|[^a-z])(stm|sd|stw)[ _-]?(main|mains|line|lines|pipe|pipes|swr|sewer)s?([^a-z]|$)|stmmain/.test(t)) return { layer: 'storm', noun: 'Storm sewer' };
  if (geometry === 'point') {
    if (/hydrant/.test(t)) return { layer: 'water', noun: 'Fire hydrant' };
    if (/inlet|catch ?basin/.test(t)) return { layer: 'storm', noun: 'Storm inlet' };
    if (/manhole/.test(t)) return /storm|drain/.test(t) ? { layer: 'storm', noun: 'Storm manhole' } : /sewer|sanitary|waste/.test(t) ? { layer: 'sewer', noun: 'Sewer manhole' } : /\btele(com|phone)?|\bcomm(s|unications?)?\b|fiber/.test(t) ? { layer: 'telecom', noun: 'Telecom manhole' } : { layer: 'utility', noun: 'Manhole' };
    const net = /storm|drain/.test(t) ? 'storm' as const : /sewer|sanitary|waste ?water/.test(t) ? 'sewer' as const : /water/.test(t) ? 'water' as const : null;
    if (/(lift|pump(ing)?) ?stations?/.test(t) && net) return { layer: net, noun: net === 'storm' ? 'Storm pump station' : net === 'sewer' ? 'Sewer lift station' : 'Water pump station' };
    if (/clean ?outs?/.test(t) && net !== 'water') return { layer: net ?? 'sewer', noun: net === 'storm' ? 'Storm cleanout' : 'Sewer cleanout' };
    if (/outfall|discharge point/.test(t) && net !== 'water') return net === 'sewer' ? { layer: 'sewer', noun: 'Sewer outfall' } : { layer: 'storm', noun: 'Storm outfall' };
    if (/culvert/.test(t)) return { layer: 'storm', noun: 'Culvert' };
    if (/\bmeters?\b|watermeter/.test(t) && net === 'water' && !/flow ?meter|parking|rain|stream/.test(t)) return { layer: 'water', noun: 'Water meter' };
    if (/valve/.test(t) && net === 'sewer') return { layer: 'sewer', noun: 'Sewer valve' };
    if (/valve/.test(t) && net === 'storm') return { layer: 'storm', noun: 'Storm structure' };
    if (/structures?\b|junction/.test(t) && net && net !== 'water') return { layer: net, noun: net === 'storm' ? 'Storm structure' : 'Sewer structure' };
    if (/valve/.test(t) && /water/.test(t)) return { layer: 'water', noun: 'Water valve' };
    if (/street ?lights?|light ?poles?|luminaire/.test(t)) return { layer: 'pole', noun: 'Street light' };
    if (/transformer|switch ?gear/.test(t) && !/water|sewer/.test(t)) return { layer: 'electric', noun: /switch ?gear/.test(t) ? 'Electric switchgear' : 'Electric transformer' };
    if (/valve/.test(t) && /\bgas\b/.test(t)) return { layer: 'gas', noun: 'Gas valve' };
    const asset = osp(t); if (asset) return asset;
    if (/\bpoles?\b/.test(t)) return { layer: 'pole', noun: 'Utility pole' };
    return null;
  }
  if (/chilled ?water|\bsteam\b|district (heat|cool|energy)/.test(t) && !/stream/.test(t)) return { layer: 'utility', noun: /steam/.test(t) ? 'Steam line' : 'Chilled water line' };
  if (/duct ?banks?/.test(t.replace(/_/g, ' '))) return /fiber|fibre|tele|comm/.test(t) ? { layer: 'telecom', noun: 'Telecom duct bank' } : /electric|power|primary/.test(t) ? { layer: 'electric', noun: 'Electric duct bank (underground)' } : { layer: 'utility', noun: 'Duct bank (use not stated)' };
  if (/conduit/.test(t) && /electric|signal|street ?light|traffic|lighting/.test(t)) return { layer: 'electric', noun: 'Electric conduit' };
  if (/reclaim|reuse|non-?potable|purple pipe/.test(t)) return { layer: 'water', noun: 'Reclaimed (non-potable) water main' };
  // Service connections are not mains: kept apart so a lateral is never shown as a main.
  if (/lateral|service ?lines?/.test(t) && /water|potable/.test(t) && !/sewer|sanitary|waste/.test(t)) return { layer: 'water', noun: 'Water service line (lateral)' };
  if (/lateral|service ?lines?/.test(t) && /sewer|sanitary|waste/.test(t)) return { layer: 'sewer', noun: 'Sewer service lateral' };
  if (/culvert/.test(t) && !/storm|drain/.test(t)) return { layer: 'storm', noun: 'Culvert' };
  if (/storm|drain|culvert/.test(t)) return { layer: 'storm', noun: 'Storm sewer' };
  if (/sewer|sanitary|wastewater|gravity ?main|force ?main/.test(t)) return { layer: 'sewer', noun: 'Sewer main' };
  if (/\bwaste ?water ?(gravity |force |collection )?(mains?|lines?|pipes?)\b/.test(t)) return { layer: 'sewer', noun: 'Sewer main' };
  if (/water ?(main|line|pipe|distribution|transmission)|watermain|potable/.test(t)) return { layer: 'water', noun: 'Water main' };
  // Names written the other way round ("County Main Line, Water", "Mains - Water"); never surface water features.
  if (/\bwater\b/.test(t) && /\b(mains?|lines?|pipes?|pipelines?)\b/.test(t) && !/watershed|waterway|water ?body|surface water|shoreline|coast/.test(t)) return { layer: 'water', noun: 'Water main' };
  if (/\bgas\b/.test(t)) return { layer: 'gas', noun: 'Gas line' };
  if (/\b(tele)?phone ?(lines?|cables?|conduits?|ug|underground)|\btelephone\b/.test(t)) return { layer: 'telecom', noun: 'Telephone line' };
  if (/\bcatv\b|cable ?(tv|television)/.test(t)) return { layer: 'telecom', noun: 'Cable television line' };
  if (/fiber|fibre|telecom|communication/.test(t)) return { layer: 'telecom', noun: /fiber|fibre/.test(t) ? 'Fiber route' : 'Telecom line' };
  // "Conduit" alone may be a storm pipe, an electric duct or a fiber duct: the fields or the service title decide.
  if (/conduit/.test(t)) return { layer: 'utility', noun: 'Conduit (use not stated)' };
  // "Primary" alone is also a road or a dune line ("Primary Freeway", "Primary Frontal Dunes").
  if (/electric|power line|transmission line|primar(y|ies)[ _]?(line|conductor|oh|ug|overhead|underground|cable)|primaries|overhead/.test(t)) return { layer: 'electric', noun: 'Electric line' };
  return null;
}

export const cellOf = (lat: number, lng: number): BBox => { const sz = 0.2; const w = Math.floor(lng / sz) * sz, s = Math.floor(lat / sz) * sz; return [w, s, w + sz, s + sz].map((v) => Math.round(v * 1000) / 1000) as BBox; };
const discoverMemory = new Map<string, { at: number; layers: DiscoveredLayer[] }>();
const curatedUrls = new Set(SOURCES.flatMap((s) => s.layers.map((l) => (l.url ?? '').toLowerCase())));
/** Sources connected by hand that are one city's own network. A state or federal agency's records (road drains, range
 * pipelines) say nothing about the cities inside its area, so they never stand in for a city's layers. */
const CITY_SOURCES = SOURCES.filter((s) => s.class === 'official_record').flatMap((s) => {
  const name = /^city of ([^,(]+)/i.exec(s.provider)?.[1] ?? /^([^,(]+) city$/i.exec(s.provider)?.[1];
  return name ? [{ layers: s.layers, name: new RegExp(`\\b${name.trim().replace(/[^a-z ]/gi, '.').replace(/ +/g, '\\W*')}\\b`, 'i') }] : [];
});
const officialCovers = (cell: BBox, layer: RefLayerId) => {
  const cx = (cell[0] + cell[2]) / 2, cy = (cell[1] + cell[3]) / 2;
  return CITY_SOURCES.some((s) => s.layers.some((l) => l.layer === layer && l.coverage[0] <= cx && l.coverage[2] >= cx && l.coverage[1] <= cy && l.coverage[3] >= cy));
};
/** What a layer shows, without the detail that sources word differently: gravity and force mains are both sewer mains. */
const assetKind = (noun: string) => noun.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\b(gravity|force) /g, ' ').replace(/^\s*fiber\b.*/, 'fiber').replace(/\s+/g, ' ').trim();
/** The registry source's own agency: its box also holds other cities (Stafford inside Houston's), whose layers are theirs
 * alone. Only the kinds that source shows are left to it: Houston's valves, laterals, ditches and outfalls come from the list. */
export const officialOwns = (cell: BBox, l: Pick<DiscoveredLayer, 'layer' | 'noun' | 'owner'>) =>
  CITY_SOURCES.some((s) => s.name.test(l.owner ?? '') && s.layers.some((x) => x.layer === l.layer && assetKind(x.noun) === assetKind(l.noun) && intersects(x.coverage, cell)));
/** Publishers already in the registry (host, or ArcGIS Online organization): per utility: their other copies would duplicate records. */
const publisherKey = (u: string) => { const x = new URL(u); const org = x.pathname.split('/')[1]; return x.hostname.startsWith('services') && x.hostname.endsWith('.arcgis.com') ? `${x.hostname}/${org}` : x.hostname; };
const curatedPublishers = new Set(SOURCES.filter((s) => s.class === 'official_record').flatMap((s) => s.layers.flatMap((l) => (l.url && l.noun !== 'Water service line (inventory record)' ? [`${publisherKey(l.url)}|${l.layer}`] : []))));

/**
 * Finds public ArcGIS layers for an area: searches the ArcGIS Hub catalog (OGC Records API) for utility terms, keeps
 * local layers, reads each layer's metadata, classifies it, and keeps only layers that actually have records inside
 * the area. Where an official registry source already covers a utility type, copies of it are skipped.
 */
/** Layers accepted per tile request. */
export const MAX_DISCOVERED = 80;
/** Layers offered per area: a metro area holds dozens of cities, and a tile asks only the layers whose own area it touches. */
const MAX_OFFERED = 150;
export async function discoverCell(cell: BBox, db: Db | null = null): Promise<DiscoveredLayer[]> {
  const search = searchCell(cell, db);
  const limit = new Promise<DiscoveredLayer[]>((r) => setTimeout(() => r([]), 5000));
  const [us, cat] = await Promise.all([usLayersFor(cell), catalogLayersFor(db, cell)]);
  // Where the nationwide catalog has this area, its checked layers are shown at once: the live search only adds
  // utilities the catalog lacks here, and gets five seconds (its result is kept for the next visitor).
  const listed = us.filter((l) => !officialOwns(cell, l));
  const have = new Set(listed.map((l) => `${l.layer}:${l.geometry}`));
  if (listed.length) inBackground(search);
  const live = listed.length ? await Promise.race([search, limit]) : await search;
  const found = [...live.filter((l) => !have.has(`${l.layer}:${l.geometry}`)), ...listed];
  // Catalog entries win (they carry review state); layers an administrator rejected or disabled are left out.
  const byId = new Map<string, DiscoveredLayer>();
  for (const l of found) if (!cat.blocked.has(l.id)) byId.set(l.id, l);
  for (const l of cat.layers) {
    const f = byId.get(l.id);
    // The catalog's queue of unreviewed finds adds only utilities not already listed here.
    if (!f && l.reviewed !== 'approved' && have.has(`${l.layer}:${l.geometry}`)) continue;
    byId.set(l.id, { ...l, ...(f?.extent ? { extent: f.extent, terms: f.terms } : {}), countInCell: f?.countInCell ?? l.countInCell, reviewed: f?.reviewed === 'approved' ? 'approved' : l.reviewed });
  }
  // Fiber and telecom layers found automatically are often carrier route maps re-posted by other accounts under
  // unknown terms, and routes are sensitive: they wait for an administrator. The nationwide list holds only fiber an
  // agency publishes itself (build-us-catalog.mts), shown as "not reviewed" until then.
  const ownFiber = new Set(listed.map((l) => l.id));
  for (const [id, l] of byId) if (l.layer === 'telecom' && l.reviewed !== 'approved' && !ownFiber.has(id)) byId.delete(id);
  // Approved layers first among similar ones, but a small approved layer never displaces a city's full network.
  const weight = (l: DiscoveredLayer) => l.countInCell * (l.reviewed === 'approved' ? 3 : 1);
  const ranked = [...byId.values()].sort((a, b) => weight(b) - weight(a));
  return balanced(ranked, MAX_OFFERED);
}

async function searchCell(cell: BBox, db: Db | null): Promise<DiscoveredLayer[]> {
  const key = cell.join(',');
  const WEEK = 7 * 24 * 3600_000;
  const hit = discoverMemory.get(key);
  if (hit && Date.now() - hit.at < WEEK) return hit.layers;
  const stored = await loadDiscoveredCell(db, key, WEEK);
  if (stored) { const ls = stored as DiscoveredLayer[]; discoverMemory.set(key, { at: Date.now(), layers: ls }); return ls; }
  const cands = new Map<string, { title: string; owner: string }>();
  await Promise.all(DISCOVERY_TERMS.map(async (q) => {
    try {
      const d = await fetchJson(`https://hub.arcgis.com/api/search/v1/collections/dataset/items?${new URLSearchParams({ limit: '25', bbox: cell.join(','), q })}`) as { features?: { properties: Record<string, string>; geometry?: { coordinates?: number[][][] } }[] };
      for (const f of d.features ?? []) {
        const p = f.properties; const u = (p.url ?? '').replace(/\/$/, '');
        if (!/^https:\/\/[^/]+\/.*\/(FeatureServer|MapServer)(\/\d+)?$/i.test(u) || !/Feature Service|Map Service|Feature Layer/.test(p.type ?? '')) continue;
        const ring = f.geometry?.coordinates?.[0];
        if (ring) { const xs = ring.map((c) => c[0]), ys = ring.map((c) => c[1]); if (Math.max(...xs) - Math.min(...xs) > 5 || Math.max(...ys) - Math.min(...ys) > 5) continue; }
        if (!cands.has(u)) cands.set(u, { title: p.title ?? '', owner: p.owner ?? '' });
      }
    } catch { /* one failed search does not stop the others */ }
  }));
  const found: DiscoveredLayer[] = [];
  await Promise.all([...cands.entries()].slice(0, 40).map(async ([u, meta]) => {
    try {
      const host = new URL(u).hostname;
      await assertPublicHost(host);
      const svc = await fetchJson(`${u}?f=json`) as { layers?: { id: number; name: string }[]; name?: string; geometryType?: string };
      const layerUrls = /\/\d+$/.test(u) ? [u] : (svc.layers ?? []).slice(0, 10).map((l) => `${u}/${l.id}`);
      for (const lu of layerUrls) {
        if (curatedUrls.has(lu.toLowerCase())) continue;
        const li = (/\/\d+$/.test(u) && lu === u ? svc : await fetchJson(`${lu}?f=json`)) as { name?: string; geometryType?: string; type?: string; fields?: { name?: string }[]; copyrightText?: string; editingInfo?: { lastEditDate?: number; dataLastEditDate?: number }; sourceSpatialReference?: { wkid?: number; latestWkid?: number }; extent?: { spatialReference?: { wkid?: number; latestWkid?: number } } };
        const geometry = li.geometryType === 'esriGeometryPolyline' ? 'line' : li.geometryType === 'esriGeometryPoint' ? 'point' : null;
        if (!geometry) continue;
        const c = classifyLayer(li.name ?? '', meta.title, geometry, (li.fields ?? []).map((f) => String(f.name ?? '')).filter((n) => !/^(objectid|globalid|shape|fid)/i.test(n)).slice(0, 60));
        if (!c || officialCovers(cell, c.layer) || curatedPublishers.has(`${publisherKey(u)}|${c.layer}`)) continue;
        const cnt = await fetchJson(`${lu}/query?${new URLSearchParams({ where: whereOf(lu), geometry: cell.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true', f: 'json' })}`) as { count?: number };
        if (!cnt.count) continue;
        const sr = li.sourceSpatialReference ?? li.extent?.spatialReference; const wk = sr?.latestWkid ?? sr?.wkid;
        const edit = li.editingInfo?.dataLastEditDate ?? li.editingInfo?.lastEditDate;
        found.push({ id: `d-${createHash('sha1').update(lu.toLowerCase()).digest('hex').slice(0, 12)}`, url: lu, title: li.name ?? meta.title, service: meta.title, owner: meta.owner, ...c, geometry, countInCell: cnt.count,
          crs: wk ? `EPSG:${wk}` : undefined, copyright: li.copyrightText?.trim().slice(0, 300) || undefined, lastEdit: edit ? new Date(edit).toISOString() : undefined });
      }
    } catch { /* unreachable or private layer: skipped */ }
  }));
  const layers = [...new Map(found.map((f) => [f.id, f])).values()].sort((a, b) => b.countInCell - a.countInCell).slice(0, 15);
  discoverMemory.set(key, { at: Date.now(), layers });
  const saving = saveDiscoveredCell(db, key, layers);
  if (!inBackground(saving)) await saving;
  return layers;
}

/** Kinds a listed or discovered layer may have: every kind the nationwide catalog holds (usCatalog.test.ts). */
export const DISCOVERED_KINDS: ReadonlySet<string> = new Set<RefLayerId>(['water', 'sewer', 'storm', 'gas', 'pipeline', 'electric', 'telecom', 'utility', 'pole', 'handhole', 'vault', 'cabinet', 'splice_closure']);
/** Re-validates a discovered layer sent back by the browser before fetching from it. */
export async function checkDiscovered(d: unknown): Promise<DiscoveredLayer> {
  const x = d as DiscoveredLayer;
  if (!x || typeof x !== 'object') throw new HttpError(400, 'Bad discovered layer.');
  const u = parsePublicLayer(x.url);
  await assertPublicHost(u.hostname);
  if (!DISCOVERED_KINDS.has(x.layer) || !['line', 'point'].includes(x.geometry)) throw new HttpError(400, 'Bad discovered layer.');
  const id = listedId(u.toString(), x.id, `d-${createHash('sha1').update(u.toString().toLowerCase()).digest('hex').slice(0, 12)}`);
  return { id, url: u.toString(), title: String(x.title ?? '').slice(0, 120), service: String(x.service ?? '').slice(0, 120), owner: String(x.owner ?? '').slice(0, 80), layer: x.layer, noun: String(x.noun ?? 'Utility').slice(0, 60), geometry: x.geometry, countInCell: 0 };
}

/** Counts of where a tile's layer answers came from, e.g. { mem: 3, src: 1 } (timing logs). */
export function tileSources(results: Record<string, TileResult>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of Object.values(results)) { const k = r.via ?? 'store'; out[k] = (out[k] ?? 0) + 1; }
  return out;
}
