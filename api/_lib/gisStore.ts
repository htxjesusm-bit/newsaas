/**
 * Durable side of public reference data (Supabase / PostGIS, migration 20261213000006):
 * - normalized records written through to public_gis_features after each retrieval (spatially indexed);
 * - the source catalog with health, publisher edit dates, coordinate systems and licenses (public_gis_sources);
 * - incremental refresh: a cached tile older than the publisher's last edit is fetched again.
 * Everything degrades to memory when the tables are not there yet; a failure here never blocks the map.
 */
import { fetchJson } from './publicGis.js';
import { answerWithin, dbResting, mapRead } from './dbLimit.js';
import { snapshotInfo } from './usSnapshots.js';
import { ALL_LAYERS, LAYER_INDEX, SOURCES } from './gisRegistry.js';

/** Minimal Supabase client surface used here. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = { from: (t: string) => any; rpc?: (fn: string, args: object) => any };
export interface StoredRecord {
  id: string; layer: string; noun: string; name: string; label?: string;
  g: { t: 'p'; c: [number, number] } | { t: 'l'; c: [number, number][] }; a: Record<string, string>;
}
export interface LayerMeta {
  id: string; sourceId: string; agency: string; url?: string; cls: string; confidence: string; license?: string;
  /** Evidence class given to the records (default from the source class, in the database). */
  evidenceClass?: string;
  /** Coordinate system the publisher stores the data in. */
  crs?: string;
}
export interface SourceHealth {
  layerId: string; status: 'ok' | 'degraded' | 'down' | 'unknown'; lastChecked?: string; lastOk?: string; lastError?: string;
  lastEdit?: string; recordCount?: number; crs?: string; failures: number;
}

let storeOffUntil = 0; // set after an error (e.g. migration not applied); retried after 10 minutes
const off = () => Date.now() < storeOffUntil;
const pause = (e: unknown) => { storeOffUntil = Date.now() + 600_000; console.error('[public-gis] store unavailable:', e instanceof Error ? e.message : e); };

const health = new Map<string, SourceHealth>();
let healthLoadedAt = 0;

/** Publisher's last edit (ms) for a layer, when known: cached tiles older than this are refreshed. */
export const lastEditOf = (layerId: string) => { const e = health.get(layerId)?.lastEdit; return e ? Date.parse(e) : 0; };
export const healthOf = (layerId: string) => health.get(layerId);

// ---------------------------------------------------------------- records

const geojson = (g: StoredRecord['g']) => (g.t === 'p' ? { type: 'Point', coordinates: g.c } : { type: 'LineString', coordinates: g.c });
const pickAttr = (a: Record<string, string>, re: RegExp) => Object.entries(a).find(([k]) => re.test(k))?.[1];

export function toRows(meta: LayerMeta, records: StoredRecord[]) {
  const edited = lastEditOf(meta.id);
  // One row per source record: a batch naming the same record twice (paged answers that overlap, or a layer
  // without object ids) would fail the whole upsert ("ON CONFLICT DO UPDATE ... a second time").
  const byId = new Map<string, StoredRecord>();
  for (const r of records) byId.set(r.id.slice(meta.id.length + 1) || r.id, r);
  return [...byId.values()].map((r) => ({
    layer_id: meta.id, source_record_id: r.id.slice(meta.id.length + 1) || r.id, source_id: meta.sourceId, category: r.layer, noun: r.noun, name: r.name, label: r.label ?? null,
    owner: pickAttr(r.a, /^(owner|operator)$/i) ?? null, agency: meta.agency, source_url: meta.url ?? null, source_class: meta.cls, confidence: meta.confidence,
    license: meta.license ?? null, attributes: r.a, installed: pickAttr(r.a, /install|year built|start_date/i) ?? null,
    source_updated: edited ? new Date(edited).toISOString().slice(0, 10) : null, geojson: JSON.stringify(geojson(r.g)),
    evidence_class: meta.evidenceClass ?? null, source_crs: meta.crs ?? healthOf(meta.id)?.crs ?? null,
    // Only what the source itself states: a collection / data-source code or a stated accuracy. Never derived.
    verification_method: pickAttr(r.a, /^(data ?source|data source \(city code\)|datasourcetype|source ?method|collection ?method|capture ?method|val_method|validation method)$/i) ?? null,
    positional_accuracy: pickAttr(r.a, /^(horiz(ontal)?[ _]?acc(uracy)?|positional[ _]accuracy|accuracy|gps[ _]accuracy)$/i) ?? null,
  }));
}

/** Writes retrieved records to PostGIS (batches of 1000). Returns rows stored, or null when the store is unavailable. */
export async function storeRecords(db: Db | null, meta: LayerMeta, records: StoredRecord[]): Promise<number | null> {
  if (!db?.rpc || off() || !records.length) return null;
  let n = 0;
  try {
    const rows = toRows(meta, records);
    for (let i = 0; i < rows.length; i += 1000) {
      const { data, error } = await db.rpc('public_gis_upsert_features', { rows: rows.slice(i, i + 1000) });
      if (error) { pause(error.message); return null; }
      n += Number(data) || 0;
    }
    return n;
  } catch (e) { pause(e); return null; }
}

/** Per-layer record counts stored for an area (coverage tracking). */
export async function coverage(db: Db | null, b: [number, number, number, number]): Promise<{ layer_id: string; category: string; records: number; last_retrieved: string }[] | null> {
  if (!db?.rpc || off()) return null;
  try {
    const read = await answerWithin<{ data: { layer_id: string; category: string; records: number | string; last_retrieved: string }[] | null; error: { message: string } | null }>(db.rpc('public_gis_coverage', { west: b[0], south: b[1], east: b[2], north: b[3] }), 10_000);
    if (read === 'slow') return null;
    if (read.error) { pause(read.error.message); return null; }
    return (read.data ?? []).map((r) => ({ ...r, records: Number(r.records) }));
  } catch (e) { pause(e); return null; }
}

// ---------------------------------------------------------------- source health

/** Loads stored health (at most every 10 minutes per server instance). */
export async function loadHealth(db: Db | null) {
  if (!db || off() || dbResting() || Date.now() - healthLoadedAt < 600_000) return;
  healthLoadedAt = Date.now();
  // The map's list of layers waits for this, so it has a limit; a late answer is still filled in.
  await mapRead(() => readHealth(db));
}
async function readHealth(db: Db) {
  try {
    const { data, error } = await db.from('public_gis_sources').select('layer_id, status, last_checked, last_ok, last_error, last_edit, record_count, crs, consecutive_failures');
    if (error) { pause(error.message); return; }
    for (const r of data ?? []) health.set(r.layer_id, { layerId: r.layer_id, status: r.status, lastChecked: r.last_checked ?? undefined, lastOk: r.last_ok ?? undefined, lastError: r.last_error ?? undefined, lastEdit: r.last_edit ?? undefined, recordCount: r.record_count ?? undefined, crs: r.crs ?? undefined, failures: r.consecutive_failures ?? 0 });
  } catch (e) { pause(e); }
}

type LayerInfo = { error?: { message?: string }; editingInfo?: { lastEditDate?: number; dataLastEditDate?: number }; extent?: { xmin: number; ymin: number; xmax: number; ymax: number; spatialReference?: { wkid?: number; latestWkid?: number } }; sourceSpatialReference?: { wkid?: number; latestWkid?: number }; copyrightText?: string; geometryType?: string; name?: string };

/** Checks one ArcGIS layer: reachable, publisher's last edit, coordinate system, total records. */
type Probe = Omit<SourceHealth, 'layerId' | 'failures'> & { copyright?: string; extent?: number[] | null };
export async function probeArcGIS(url: string): Promise<Probe> {
  const now = new Date().toISOString();
  try {
    const info = await fetchJson(`${url}?f=json`, {}, 2_000_000, 15_000) as LayerInfo;
    if (info.error) return { status: 'down', lastChecked: now, lastError: info.error.message ?? 'Service error' };
    const sr = info.sourceSpatialReference ?? info.extent?.spatialReference;
    const wk = sr?.latestWkid ?? sr?.wkid;
    const editMs = info.editingInfo?.dataLastEditDate ?? info.editingInfo?.lastEditDate;
    // Serving check: one record must come back (this is what the map needs). The total count is extra: some large
    // hosted layers are slow to count everything, so it gets a short limit and its absence is not a failure.
    let serves = false; let recordCount: number | undefined;
    const [sample, count] = await Promise.allSettled([
      fetchJson(`${url}/query?where=1%3D1&outFields=*&resultRecordCount=1&returnGeometry=true&outSR=4326&f=json`, {}, 2_000_000, 20_000, 1) as Promise<{ features?: unknown[]; error?: unknown }>,
      fetchJson(`${url}/query?where=1%3D1&returnCountOnly=true&f=json`, {}, 100_000, 10_000, 0) as Promise<{ count?: number }>,
    ]);
    if (sample.status === 'fulfilled' && !sample.value.error && Array.isArray(sample.value.features)) serves = true;
    if (count.status === 'fulfilled' && typeof count.value.count === 'number') recordCount = count.value.count;
    const e = info.extent;
    return {
      status: serves ? 'ok' : 'degraded', lastChecked: now, lastOk: serves ? now : undefined, lastEdit: editMs ? new Date(editMs).toISOString() : undefined, recordCount, crs: wk ? `EPSG:${wk}` : undefined,
      copyright: info.copyrightText?.trim().slice(0, 300) || undefined, extent: e && sr && (wk === 4326) ? [e.xmin, e.ymin, e.xmax, e.ymax] : null,
      lastError: serves ? undefined : 'The service describes the layer but did not return records.',
    };
  } catch (err) {
    return { status: 'down', lastChecked: now, lastError: err instanceof Error ? err.message : 'Unreachable' };
  }
}

async function probeSnapshot(id: string, crs: string): Promise<Probe> {
  const now = new Date().toISOString();
  try {
    const { count } = await snapshotInfo(id);
    return { status: 'ok', lastChecked: now, lastOk: now, recordCount: count, crs };
  } catch {
    return { status: 'down', lastChecked: now, lastError: 'The public map dataset could not be read.' };
  }
}

async function probeOverpass(): Promise<Probe> {
  const now = new Date().toISOString();
  for (const ep of ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter']) {
    try {
      const r = await fetchJson(ep, { method: 'POST', body: new URLSearchParams({ data: '[out:json][timeout:10];node(1);out ids;' }), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 100_000, 25_000, 0) as { elements?: unknown[] };
      if (Array.isArray(r.elements)) return { status: 'ok', lastChecked: now, lastOk: now, crs: 'EPSG:4326' };
    } catch { /* next */ }
  }
  return { status: 'down', lastChecked: now, lastError: 'All public OpenStreetMap (Overpass) servers were busy or unreachable.' };
}

/**
 * Background job: checks every registry layer and stored discovered layer (up to `discoveredLimit`, least recently
 * checked first), records health and publisher edit dates, and logs failures. Returns the results.
 */
export async function checkSources(db: Db | null, discoveredLimit = 40): Promise<SourceHealth[]> {
  await loadHealth(db);
  const jobs: { layerId: string; sourceId: string; kind: 'registry' | 'discovered'; url?: string; title?: string; provider?: string; category?: string; license?: string; attribution?: string }[] =
    ALL_LAYERS.map((l) => ({ layerId: l.id, sourceId: l.source.id, kind: 'registry' as const, url: l.url, title: l.title, provider: l.source.provider, category: l.layer, license: l.source.license, attribution: l.source.attribution }));
  if (db && !off()) {
    try {
      const { data } = await db.from('public_gis_sources').select('layer_id, source_id, url, title, provider, category').eq('kind', 'discovered').order('last_checked', { ascending: true, nullsFirst: true }).limit(discoveredLimit);
      for (const d of data ?? []) jobs.push({ layerId: d.layer_id, sourceId: d.source_id, kind: 'discovered', url: d.url, title: d.title, provider: d.provider, category: d.category });
    } catch { /* registry only */ }
  }
  let osmDone: Promise<Probe> | null = null;
  const rows: Record<string, unknown>[] = [];
  const out = await Promise.all(jobs.map(async (j) => {
    const registry = j.kind === 'registry' ? LAYER_INDEX.get(j.layerId) : undefined;
    const r: Probe = registry?.adapter === 'snapshot' ? await probeSnapshot(j.layerId, registry.source.crs)
      : j.url ? await probeArcGIS(j.url) : await (osmDone ??= probeOverpass());
    const prev = health.get(j.layerId);
    const h: SourceHealth = { layerId: j.layerId, status: r.status, lastChecked: r.lastChecked, lastOk: r.lastOk ?? prev?.lastOk, lastError: r.lastError, lastEdit: r.lastEdit ?? prev?.lastEdit, recordCount: r.recordCount ?? prev?.recordCount, crs: r.crs ?? prev?.crs, failures: r.status === 'down' ? (prev?.failures ?? 0) + 1 : 0 };
    if (h.status === 'down') console.error(`[public-gis] source down: ${j.layerId} (${j.url ?? 'overpass'}): ${h.lastError} — ${h.failures} check(s) in a row`);
    health.set(j.layerId, h);
    rows.push({
      layer_id: j.layerId, source_id: j.sourceId, kind: j.kind, url: j.url ?? null, title: j.title ?? null, provider: j.provider ?? null, category: j.category ?? null,
      crs: h.crs ?? null, license: j.license ?? null, attribution: j.attribution ?? r.copyright ?? null, last_edit: h.lastEdit ?? null, status: h.status,
      last_checked: h.lastChecked, last_ok: h.lastOk ?? null, last_error: h.lastError ?? null, consecutive_failures: h.failures, record_count: h.recordCount ?? null,
      ...(r.extent ? { extent: r.extent } : {}), updated_at: new Date().toISOString(),
    });
    return h;
  }));
  // One write after the other, 100 sources at a time: 227 single writes at one moment made sign-in wait. Sources whose
  // area was not stated go apart, since rows written together share their columns and the stored area would be emptied.
  for (const same of [rows.filter((r) => 'extent' in r), rows.filter((r) => !('extent' in r))]) for (let i = 0; db && !off() && i < same.length; i += 100) {
    try { const { error } = await db.from('public_gis_sources').upsert(same.slice(i, i + 100)); if (error) pause(error.message); } catch (e) { pause(e); }
  }
  return out;
}

// ---------------------------------------------------------------- discovered catalog

export interface DiscoveredRow { id: string; url: string; title: string; service: string; owner: string; layer: string; noun: string; geometry: 'line' | 'point'; countInCell: number; crs?: string; copyright?: string; lastEdit?: string }

export async function loadDiscoveredCell(db: Db | null, cell: string, maxAgeMs: number): Promise<DiscoveredRow[] | null> {
  if (!db || off()) return null;
  const found = await mapRead(() => readDiscoveredCell(db, cell, maxAgeMs));
  return found === 'slow' ? null : found;
}
async function readDiscoveredCell(db: Db, cell: string, maxAgeMs: number): Promise<DiscoveredRow[] | null> {
  try {
    const { data, error } = await db.from('public_gis_discovery_cells').select('searched_at, layer_ids').eq('cell', cell).maybeSingle();
    if (error) { pause(error.message); return null; }
    if (!data || Date.now() - Date.parse(data.searched_at) > maxAgeMs) return null;
    if (!data.layer_ids?.length) return [];
    const { data: rows, error: e2 } = await db.from('public_gis_sources').select('layer_id, url, title, provider, category, geometry_type, crs, attribution, last_edit, meta').in('layer_id', data.layer_ids);
    if (e2) { pause(e2.message); return null; }
    return (rows ?? []).map((r: { layer_id: string; url: string; title: string; provider: string; category: string; geometry_type: 'line' | 'point'; crs?: string; attribution?: string; last_edit?: string; meta?: { service?: string; owner?: string; noun?: string; counts?: Record<string, number> } }) => ({
      id: r.layer_id, url: r.url, title: r.title, service: r.meta?.service ?? '', owner: r.meta?.owner ?? '', layer: r.category, noun: r.meta?.noun ?? 'Utility', geometry: r.geometry_type,
      countInCell: r.meta?.counts?.[cell] ?? 0, crs: r.crs, copyright: r.attribution, lastEdit: r.last_edit,
    }));
  } catch (e) { pause(e); return null; }
}

export async function saveDiscoveredCell(db: Db | null, cell: string, layers: DiscoveredRow[]) {
  if (!db || off() || dbResting()) return;
  try {
    for (const l of layers) {
      const { data: prev } = await db.from('public_gis_sources').select('meta').eq('layer_id', l.id).maybeSingle();
      const counts = { ...(prev?.meta?.counts ?? {}), [cell]: l.countInCell };
      const { error } = await db.from('public_gis_sources').upsert({
        layer_id: l.id, source_id: `disc:${l.id}`, kind: 'discovered', url: l.url, title: l.title, provider: l.owner || new URL(l.url).hostname, category: l.layer, geometry_type: l.geometry,
        crs: l.crs ?? null, attribution: l.copyright ?? null, last_edit: l.lastEdit ?? null, meta: { service: l.service, owner: l.owner, noun: l.noun, counts }, updated_at: new Date().toISOString(),
      });
      if (error) { pause(error.message); return; }
    }
    const { error } = await db.from('public_gis_discovery_cells').upsert({ cell, searched_at: new Date().toISOString(), layer_ids: layers.map((l) => l.id) });
    if (error) pause(error.message);
  } catch (e) { pause(e); }
}

/** Registry sources with their current health, for the catalog. */
export const sourceHealthList = () => SOURCES.flatMap((s) => s.layers.map((l) => health.get(l.id) ?? { layerId: l.id, status: 'unknown' as const, failures: 0 }));
/** Test hook. */
export const _resetStore = () => { health.clear(); healthLoadedAt = 0; storeOffUntil = 0; };
export const _setHealth = (h: SourceHealth) => health.set(h.layerId, h);
