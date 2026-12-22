/**
 * Map delivery from the catalog and the PostGIS store.
 * - Discovered layers an administrator rejected or disabled are never served.
 * - Approved layers that have been harvested are served from the store (spatial index, versions, evidence fields)
 *   instead of the publisher's server.
 * - The catalog adds its reviewed and pending layers to area discovery, so the map finds them without a new search.
 */
import { fiberFacts } from '../fiber.js';
import type { DiscoveredLayer, RefRecord, TileResult } from '../gisFetch.js';
import type { BBox, RefLayerId } from '../gisRegistry.js';
import type { Db } from '../gisStore.js';
import { answerWithin, dbResting, mapRead } from '../dbLimit.js';
import { statesIn } from './states.js';

export interface CatalogState { review: string; harvested: boolean; evidence?: string | null; title?: string | null }
const KNOWN_FOR = 60_000;
const known = new Map<string, { at: number; s: CatalogState | null }>();
/** Layers being asked about right now: the tiles of one map view arrive together and share the question. */
const asking = new Map<string, Promise<void>>();
let catalogOff = 0; // set for a minute after an error

async function askStates(db: Db, ids: string[]) {
  const { data, error } = await db.from('public_gis_sources').select('layer_id, review_status, last_harvest_at, evidence_class, title').in('layer_id', ids);
  if (error) throw new Error(error.message);
  type Row = { layer_id: string; review_status?: string; last_harvest_at?: string | null; evidence_class?: string | null; title?: string | null };
  const rows = new Map<string, Row>((data ?? []).map((r: Row) => [r.layer_id, r]));
  for (const id of ids) {
    const r = rows.get(id);
    known.delete(id); // set again, so the oldest answers are dropped first
    known.set(id, { at: Date.now(), s: r ? { review: r.review_status ?? 'pending', harvested: !!r.last_harvest_at, evidence: r.evidence_class, title: r.title } : null });
  }
  while (known.size > 5000) known.delete(known.keys().next().value!);
}

/**
 * Review state of discovered layers (cached one minute). Unknown layers return null (not catalogued yet). While the
 * database does not answer, the last known state counts, however old: a layer withdrawn earlier stays hidden.
 */
export async function catalogStates(db: Db | null, ids: string[]): Promise<Map<string, CatalogState | null>> {
  const old = ids.filter((id) => Date.now() - (known.get(id)?.at ?? 0) >= KNOWN_FOR);
  if (db && old.length && !dbResting() && Date.now() >= catalogOff) {
    const fresh = old.filter((id) => !asking.has(id));
    if (fresh.length) {
      const ask = askStates(db, fresh);
      const done = () => { for (const id of fresh) if (asking.get(id) === ask) asking.delete(id); };
      ask.then(done, done);
      for (const id of fresh) asking.set(id, ask);
    }
    try { if (await mapRead(() => Promise.all(old.map((id) => asking.get(id)))) === 'slow') for (const id of old) asking.delete(id); }
    catch { catalogOff = Date.now() + 60_000; }
  }
  return new Map(ids.map((id) => [id, known.get(id)?.s ?? null]));
}

type StoreRow = {
  layer_id: string; source_record_id: string; category: string; noun: string | null; name: string | null; label: string | null; owner: string | null; agency: string;
  source_url: string | null; source_class: string; evidence_class: string; verification_method: string | null; positional_accuracy: string | null; source_crs: string | null;
  attributes: Record<string, string>; source_updated: string | null; retrieved_at: string; version: number; geojson: string;
};

/** Evidence details carried with a record from the store. */
export interface RecordEvidence { cls: string; v: number; ret: string; upd?: string; vm?: string; acc?: string; crs?: string; url?: string }

export function storeRowToRecord(r: StoreRow): RefRecord[] {
  let g: { type: string; coordinates: unknown };
  try { g = JSON.parse(r.geojson); } catch { return []; }
  const e: RecordEvidence = { cls: r.evidence_class, v: r.version, ret: r.retrieved_at, ...(r.source_updated ? { upd: r.source_updated } : {}), ...(r.verification_method ? { vm: r.verification_method } : {}),
    ...(r.positional_accuracy ? { acc: r.positional_accuracy } : {}), ...(r.source_crs ? { crs: r.source_crs } : {}), ...(r.source_url ? { url: r.source_url } : {}) };
  const x = r.category === 'telecom' ? fiberFacts(r.attributes ?? {}) : undefined;
  const base = { layer: r.category as RefLayerId, noun: r.noun ?? 'Utility record', name: r.name ?? `${r.noun ?? 'Record'} ${r.source_record_id}`, label: r.label ?? undefined, a: r.attributes ?? {}, e, ...(x ? { x } : {}) };
  const id = `${r.layer_id}:${r.source_record_id}`;
  const c = g.coordinates as number[] | number[][] | number[][][];
  const pt = (p: number[]) => [p[0], p[1]] as [number, number];
  if (g.type === 'Point') return [{ ...base, id, g: { t: 'p', c: pt(c as number[]) } }];
  if (g.type === 'LineString') return [{ ...base, id, g: { t: 'l', c: (c as number[][]).map(pt) } }];
  if (g.type === 'MultiLineString') return (c as number[][][]).map((l, i) => ({ ...base, id: `${id}:${i}`, g: { t: 'l' as const, c: l.map(pt) } }));
  if (g.type === 'MultiPoint') return (c as number[][]).map((p, i) => ({ ...base, id: `${id}:${i}`, g: { t: 'p' as const, c: pt(p) } }));
  return [];
}

/** Records of harvested layers in a box, from PostGIS. */
export async function storeTile(db: Db, layerIds: string[], b: BBox, max = 4000): Promise<Record<string, TileResult>> {
  const out: Record<string, TileResult> = {};
  const fetchedAt = new Date().toISOString();
  const read = dbResting() ? 'slow' : await answerWithin<{ data: unknown; error: unknown }>(db.rpc!('public_gis_store_tile', { west: b[0], south: b[1], east: b[2], north: b[3], layers: layerIds, max_rows: max * layerIds.length }), 5000);
  if (read === 'slow' || read.error) { for (const id of layerIds) out[id] = { records: [], truncated: false, fetchedAt, error: 'Stored records could not be read.' }; return out; }
  for (const id of layerIds) out[id] = { records: [], truncated: false, fetchedAt };
  for (const r of (read.data ?? []) as StoreRow[]) out[r.layer_id]?.records.push(...storeRowToRecord(r));
  for (const id of layerIds) if (out[id].records.length >= max) out[id].truncated = true;
  return out;
}

interface SourceRow {
  layer_id: string; url: string | null; title: string | null; provider: string | null; category: string | null; geometry_type: 'line' | 'point'; crs: string | null; attribution: string | null;
  last_edit: string | null; extent: number[] | null; review_status: string | null; last_harvest_at: string | null;
  meta: { service?: string; owner?: string; noun?: string } | null; inspection: { noun?: string } | null;
}
const areas = new Map<string, { at: number; rows: SourceRow[] }>();
const areaAsking = new Map<string, Promise<SourceRow[]>>();

/** Catalogued layers of these states: one question a minute, however many areas the map crosses. Without an answer in five seconds (the live search next to it gets the same), the last known list counts. */
async function sourcesIn(db: Db, states: string[]): Promise<SourceRow[]> {
  const key = states.join(), had = areas.get(key);
  if (had && Date.now() - had.at < KNOWN_FOR) return had.rows;
  if (dbResting() || Date.now() < catalogOff) return had?.rows ?? [];
  let ask = areaAsking.get(key);
  if (!ask) {
    const mine = ask = (async () => {
      const { data, error } = await db.from('public_gis_sources').select('layer_id, url, title, provider, category, geometry_type, crs, attribution, last_edit, extent, review_status, last_harvest_at, meta, inspection')
        .eq('kind', 'discovered').not('url', 'is', null).in('geometry_type', ['line', 'point'])
        .overlaps('states', states).limit(2000);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as SourceRow[];
      areas.delete(key); areas.set(key, { at: Date.now(), rows });
      if (areas.size > 12) areas.delete(areas.keys().next().value!);
      return rows;
    })();
    areaAsking.set(key, mine);
    const done = () => { if (areaAsking.get(key) === mine) areaAsking.delete(key); };
    mine.then(done, done);
  }
  const rows = await answerWithin(ask, 5000).catch(() => 'slow' as const);
  if (rows !== 'slow') return rows;
  if (areaAsking.get(key) === ask) areaAsking.delete(key);
  return had?.rows ?? [];
}

/** Catalogued (approved or pending) discovered layers whose extent covers a discovery cell. */
export async function catalogLayersFor(db: Db | null, cell: BBox): Promise<{ layers: DiscoveredLayer[]; blocked: Set<string> }> {
  const blocked = new Set<string>(), layers: DiscoveredLayer[] = [], states = statesIn(cell);
  if (!db || !states.length) return { layers, blocked };
  for (const r of await sourcesIn(db, states)) {
    if (r.review_status === 'rejected' || r.review_status === 'disabled') { blocked.add(r.layer_id); continue; }
    if (!r.url || !/\/(FeatureServer|MapServer)\/\d+$/i.test(r.url)) continue;
    const e = r.extent;
    if (!Array.isArray(e) || !(e[0] < cell[2] && e[2] > cell[0] && e[1] < cell[3] && e[3] > cell[1])) continue;
    layers.push({ id: r.layer_id, url: r.url, title: r.title ?? 'Utility layer', service: r.meta?.service ?? '', owner: r.meta?.owner ?? r.provider ?? '', layer: (r.category ?? 'utility') as RefLayerId,
      noun: r.inspection?.noun ?? r.meta?.noun ?? 'Utility', geometry: r.geometry_type, countInCell: 0, crs: r.crs ?? undefined, copyright: r.attribution ?? undefined, lastEdit: r.last_edit ?? undefined,
      reviewed: r.review_status === 'approved' ? 'approved' : 'pending', stored: !!r.last_harvest_at });
  }
  return { layers, blocked };
}
