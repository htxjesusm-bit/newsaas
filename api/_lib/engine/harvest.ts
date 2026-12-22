/**
 * Harvest: collects every record of an APPROVED public source into the PostGIS store, page by page, with versions.
 *
 * - ArcGIS layers are read in object-ID order (where OID > last, ordered), so a harvest resumes exactly where a
 *   previous run stopped and never re-reads pages. Geometry is requested in WGS 84 (EPSG:4326) from the publisher.
 * - GeoJSON files are read whole (size-capped) and each feature keeps its own id where it has one.
 * - Only after a COMPLETE pass are records the publisher no longer serves marked removed (kept, never deleted).
 * - Requests to one host are spaced out; a 429 / busy answer postpones the job instead of retrying hard.
 * Sources that are not approved, or are disabled or restricted, are never harvested.
 */
import { createHash } from 'node:crypto';
import { assertPublicHost, fetchJson } from '../publicGis.js';
import { normalizeArcGIS, type RefRecord } from '../gisFetch.js';
import { LAYER_INDEX, type RefLayerId } from '../gisRegistry.js';
import { storeRecords, type Db, type LayerMeta } from '../gisStore.js';
import { enqueue, RetryLater, type Job, type JobContext, type JobOutcome } from './jobs.js';

const PAGE = 1000;
const MAX_PER_HARVEST = 2_000_000;
const PAUSE_MS = 300; // between pages to the same publisher
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface SourceRow {
  layer_id: string; source_id: string; kind: string; url: string | null; title: string | null; provider: string | null; category: string | null;
  geometry_type: string | null; crs: string | null; license: string | null; license_status: string; review_status: string; data_format: string | null;
  evidence_class: string | null; refresh_hours: number; meta: { noun?: string } | null; inspection: { noun?: string } | null;
}

export function harvestable(s: Pick<SourceRow, 'review_status' | 'license_status' | 'url' | 'data_format'>): string | null {
  if (s.review_status !== 'approved') return 'The source is not approved.';
  if (s.license_status === 'restricted') return 'The source is restricted.';
  if (!s.url) return 'The source has no address.';
  if (!['arcgis_feature', 'arcgis_map', 'geojson', null].includes(s.data_format)) return `Collecting ${s.data_format} files is not supported yet; the source stays in the catalog.`;
  return null;
}

function metaOf(s: SourceRow): LayerMeta {
  const reg = LAYER_INDEX.get(s.layer_id);
  const cls = reg ? reg.source.class : 'discovered';
  return { id: s.layer_id, sourceId: s.source_id, agency: s.provider ?? 'Unknown publisher', url: s.url ?? undefined, cls, confidence: reg ? reg.source.confidence : 'unknown',
    license: s.license ?? undefined, evidenceClass: s.evidence_class ?? undefined, crs: s.crs ?? undefined };
}

type EsriPage = { features?: { attributes?: Record<string, unknown>; geometry?: unknown }[]; exceededTransferLimit?: boolean; error?: { code?: number; message?: string } };

export async function harvestJob(job: Job, ctx: JobContext): Promise<JobOutcome> {
  const { db } = ctx;
  const layerId = String(job.payload.layerId ?? '');
  const { data: s } = await db.from('public_gis_sources').select('*').eq('layer_id', layerId).maybeSingle() as { data: SourceRow | null };
  if (!s) return { status: 'done', result: { skipped: 'unknown source' } };
  const why = harvestable(s);
  if (why) return { status: 'done', result: { skipped: why } };
  await assertPublicHost(new URL(s.url!).hostname);
  const started = String(job.payload.started ?? new Date().toISOString());
  let stored = Number(job.payload.stored ?? 0);

  if (s.data_format === 'geojson') {
    const json = await fetchJson(s.url!, {}, 25_000_000, 60_000) as { features?: { id?: unknown; properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } }[] };
    const records = geojsonRecords(s, json.features ?? []);
    stored = (await storeRecords(db, metaOf(s), records)) ?? 0;
    return finish(db, s, started, stored, false);
  }

  const reg = LAYER_INDEX.get(layerId);
  const info = await fetchJson(`${s.url}?f=json`, {}, 3_000_000, 20_000) as { objectIdField?: string; fields?: { name: string; type: string }[]; error?: { message?: string } };
  if (info.error) throw new Error(`Layer description failed: ${info.error.message ?? 'error'}`);
  const oid = info.objectIdField ?? info.fields?.find((f) => f.type === 'esriFieldTypeOID')?.name ?? 'OBJECTID';
  let last = Number(job.payload.lastOid ?? -1);
  const shape = { id: layerId, layer: (reg?.layer ?? s.category ?? 'utility') as RefLayerId, noun: reg?.noun ?? s.inspection?.noun ?? s.meta?.noun ?? 'Utility record', symbol: reg?.symbol, fields: reg?.fields, describe: reg?.describe };
  let truncated = false;
  for (;;) {
    if (Date.now() > ctx.deadline) return { status: 'continue', payload: { ...job.payload, layerId, lastOid: last, started, stored }, result: { stored, lastOid: last } };
    const q = new URLSearchParams({ where: `${oid} > ${last}`, orderByFields: `${oid} ASC`, outFields: '*', returnGeometry: 'true', outSR: '4326', resultRecordCount: String(PAGE), f: 'json' });
    let page: EsriPage;
    try { page = await fetchJson(`${s.url}/query?${q}`, {}, 30_000_000, 60_000) as EsriPage; }
    catch (e) { if (/429|busy|503/.test(String(e))) throw new RetryLater('The publisher asked to slow down.', 30 * 60_000); throw e; }
    if (page.error) throw new Error(`Query refused: ${page.error.message ?? 'error'}`);
    const feats = page.features ?? [];
    if (!feats.length) break;
    // Records keep the layer's own object id, so re-harvests update the same rows.
    const recs: RefRecord[] = normalizeArcGIS(shape, feats.map((f) => ({ ...f, attributes: { ...f.attributes, OBJECTID: f.attributes?.[oid] } })) as never);
    const n = await storeRecords(db, metaOf(s), recs);
    if (n === null) throw new Error('The PostGIS store is not available (migration not applied?).');
    stored += n;
    last = Math.max(last, ...feats.map((f) => Number(f.attributes?.[oid])).filter(Number.isFinite));
    if (stored >= MAX_PER_HARVEST) { truncated = true; break; }
    if (feats.length < PAGE && !page.exceededTransferLimit) break;
    await sleep(PAUSE_MS);
  }
  return finish(db, s, started, stored, truncated);
}

async function finish(db: Db, s: SourceRow, started: string, stored: number, truncated: boolean): Promise<JobOutcome> {
  let removed = 0;
  if (!truncated) {
    const { data, error } = await db.rpc!('public_gis_mark_removed', { layer: s.layer_id, harvest_started: started });
    if (!error) removed = Number(data) || 0;
  }
  const now = new Date();
  await db.from('public_gis_sources').update({ last_harvest_at: now.toISOString(), harvested_records: stored, harvest: {}, updated_at: now.toISOString() }).eq('layer_id', s.layer_id);
  // Next refresh, on the source's schedule.
  await enqueue(db, 'harvest_layer', `harvest:${s.layer_id}`, { layerId: s.layer_id }, { priority: 6, after: new Date(now.getTime() + Math.max(24, s.refresh_hours || 168) * 3600_000) });
  await enqueue(db, 'conflate_area', `conflate-layer:${s.layer_id}`, { layerId: s.layer_id }, { priority: 7 });
  return { status: 'done', result: { stored, removed, truncated } };
}

type GjFeature = { id?: unknown; properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } };
/** GeoJSON features to stored records (points and lines; multi-parts split). Features without usable geometry are skipped. */
export function geojsonRecords(s: Pick<SourceRow, 'layer_id' | 'category' | 'inspection' | 'meta'>, feats: GjFeature[]): RefRecord[] {
  const out: RefRecord[] = [];
  const noun = s.inspection?.noun ?? s.meta?.noun ?? 'Utility record';
  const ok = (c: unknown): c is [number, number] => Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(Number(c[0])) <= 180 && Math.abs(Number(c[1])) <= 90;
  feats.forEach((f, i) => {
    const p = f.properties ?? {};
    const own = f.id ?? p.OBJECTID ?? p.objectid ?? p.FID ?? p.id ?? p.FACILITYID;
    const id = own !== undefined && own !== null && own !== '' ? String(own) : createHash('sha1').update(JSON.stringify(f.geometry ?? i)).digest('hex').slice(0, 16);
    const a: Record<string, string> = {};
    for (const [k, v] of Object.entries(p).slice(0, 40)) if (v !== null && v !== undefined && v !== '' && typeof v !== 'object') a[k] = String(v).slice(0, 200);
    const base = { layer: (s.category ?? 'utility') as RefLayerId, noun, name: `${noun} ${id}`, a };
    const g = f.geometry; const c = g?.coordinates as unknown;
    const lines = g?.type === 'LineString' ? [c] : g?.type === 'MultiLineString' ? (c as unknown[]) : [];
    const points = g?.type === 'Point' ? [c] : g?.type === 'MultiPoint' ? (c as unknown[]) : [];
    lines.forEach((l, k) => { const path = (Array.isArray(l) ? l : []).filter(ok).map((q) => [Number(q[0]), Number(q[1])] as [number, number]); if (path.length > 1) out.push({ ...base, id: `${s.layer_id}:${id}${lines.length > 1 ? `:${k}` : ''}`, g: { t: 'l', c: path } }); });
    points.forEach((q, k) => { if (ok(q)) out.push({ ...base, id: `${s.layer_id}:${id}${points.length > 1 ? `:${k}` : ''}`, g: { t: 'p', c: [Number(q[0]), Number(q[1])] } }); });
  });
  return out;
}
