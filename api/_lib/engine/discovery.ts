/**
 * Nationwide source discovery and inspection.
 *
 * discover_state   searches the ArcGIS Hub catalog (OGC Records API) inside one state's box for one utility term and
 *                  queues an inspection for each ArcGIS service found.
 * discover_datagov searches catalog.data.gov (CKAN) for one term: ArcGIS REST resources are queued for inspection;
 *                  downloadable files (Shapefile, GeoJSON, KML, GeoPackage, CSV) are catalogued as not yet inspected.
 * inspect_layer    reads a service or layer's own metadata and records, never just its title: geometry type, fields,
 *                  record count, extent, coordinate system, edit date, credit/license text and a sample of records.
 *                  Only layers that look like a utility network (by name and fields) are catalogued, as pending review.
 *
 * Nothing found here is shown as verified, and nothing is harvested until an administrator approves the source.
 */
import { createHash } from 'node:crypto';
import { assertPublicHost, fetchJson } from '../publicGis.js';
import { classifyLayer, DISCOVERY_TERMS } from '../gisFetch.js';
import { whereOf } from '../layerFilter.js';
import { checkPipes, type PipeCheck, type PipeSample } from '../pipeGeometry.js';

/** State sweeps search these: the map's own area terms plus fiber terms that found most of the published networks
 * in the 2026-12-14 nationwide search (cities often name layers "Fiber Optic Line", "Fiber Cable" or "Conduit"). */
export const ENGINE_TERMS = [...DISCOVERY_TERMS, 'fiber optic', 'fiber cable', 'communication conduit', 'signal fiber', 'telecom conduit'];
import { SOURCES } from '../gisRegistry.js';
import type { Db } from '../gisStore.js';
import { enqueue, RetryLater, type Job, type JobContext, type JobOutcome } from './jobs.js';
import { STATE_INDEX, statesIn } from './states.js';

export const layerIdFor = (url: string) => `d-${createHash('sha1').update(url.toLowerCase()).digest('hex').slice(0, 12)}`;
const curated = new Set(SOURCES.flatMap((s) => s.layers.map((l) => (l.url ?? '').toLowerCase())));
const SERVICE_RE = /^https:\/\/[^/]+\/.*\/(FeatureServer|MapServer)(\/\d+)?$/i;
/** Fields that show a layer holds asset attributes, not just a drawing. */
const ASSET_FIELDS = /diam|size|material|matl|pipe|main|install|year|inv(ert)?|elev|owner|operator|volt|kv\b|pressure|fiber|strand|conduit|duct|depth|lifecycle|facilityid|assetid|plan|wall|rim/i;
const SKIP_FIELDS = /^(objectid|globalid|shape|fid|created_|last_edited|st_length|shape_length|shape_area)/i;

// ---------------------------------------------------------------- discovery searches

const HUB = 'https://hub.arcgis.com/api/search/v1/collections/dataset/items';
type HubFeature = { properties: Record<string, string>; geometry?: { coordinates?: number[][][] } };

export async function discoverState(job: Job, { db }: JobContext): Promise<JobOutcome> {
  const st = STATE_INDEX.get(String(job.payload.state));
  const term = String(job.payload.term ?? '');
  if (!st || !ENGINE_TERMS.includes(term)) return { status: 'done', result: { skipped: 'unknown state or term' } };
  const start = Number(job.payload.start ?? 1);
  const q = new URLSearchParams({ limit: '100', startindex: String(start), bbox: st.bbox.join(','), q: term });
  const d = await fetchJson(`${HUB}?${q}`, {}, 8_000_000, 30_000) as { features?: HubFeature[]; numberMatched?: number };
  let queued = 0;
  for (const f of d.features ?? []) {
    const p = f.properties; const u = (p.url ?? '').replace(/\/$/, '');
    if (!SERVICE_RE.test(u) || !/Feature Service|Map Service|Feature Layer/.test(p.type ?? '')) continue;
    const ring = f.geometry?.coordinates?.[0];
    // A dataset covering much more than a state is national or regional: those are curated by hand, not swept.
    if (ring) { const xs = ring.map((c) => c[0]), ys = ring.map((c) => c[1]); if (Math.max(...xs) - Math.min(...xs) > 20 || Math.max(...ys) - Math.min(...ys) > 15) continue; }
    if (curated.has(u.toLowerCase())) continue;
    const id = await enqueue(db, 'inspect_layer', `inspect:${layerIdFor(u)}`, { url: u, title: p.title ?? '', owner: p.owner ?? '', via: 'arcgis_hub', hubId: p.id ?? null, license: p.license ?? null }, { priority: 6 });
    if (id) queued++;
  }
  const got = d.features?.length ?? 0;
  // Further pages, up to 500 results per state and term.
  if (got === 100 && start < 401) await enqueue(db, 'discover_state', `discover:${st.abbr}:${term}:${start + 100}`, { state: st.abbr, term, start: start + 100 }, { priority: 7 });
  if (start === 1) await markStateSearched(db, st.abbr, term);
  return { status: 'done', result: { state: st.abbr, term, results: got, matched: d.numberMatched ?? null, queued } };
}

async function markStateSearched(db: Db, state: string, term: string) {
  const cell = `state:${state}`;
  const { data } = await db.from('public_gis_discovery_cells').select('layer_ids').eq('cell', cell).maybeSingle();
  const terms = new Set<string>([...(data?.layer_ids ?? []), term]);
  await db.from('public_gis_discovery_cells').upsert({ cell, searched_at: new Date().toISOString(), layer_ids: [...terms] });
}

const CKAN = 'https://catalog.data.gov/api/3/action/package_search';
const DOWNLOAD_FORMATS: Record<string, string> = { shapefile: 'shapefile', shp: 'shapefile', 'zip': 'shapefile', geojson: 'geojson', kml: 'kml', kmz: 'kmz', geopackage: 'geopackage', gpkg: 'geopackage', csv: 'csv', wfs: 'wfs' };
type CkanPkg = { id: string; name: string; title: string; license_title?: string; organization?: { title?: string }; metadata_modified?: string; extras?: { key: string; value: string }[]; resources?: { url?: string; format?: string; name?: string; last_modified?: string }[] };

export async function discoverDataGov(job: Job, { db }: JobContext): Promise<JobOutcome> {
  const term = String(job.payload.term ?? '');
  if (!ENGINE_TERMS.includes(term)) return { status: 'done', result: { skipped: 'unknown term' } };
  const start = Number(job.payload.start ?? 0);
  const q = new URLSearchParams({ q: `"${term}"`, rows: '50', start: String(start), fq: 'res_format:(GeoJSON OR Shapefile OR KML OR KMZ OR "Esri REST" OR "ArcGIS GeoServices REST API" OR WFS OR GeoPackage)' });
  const d = await fetchJson(`${CKAN}?${q}`, {}, 10_000_000, 30_000) as { success?: boolean; result?: { count?: number; results?: CkanPkg[] } };
  if (!d.success) throw new RetryLater('catalog.data.gov did not answer the search.', 30 * 60_000);
  let inspected = 0, files = 0;
  for (const pkg of d.result?.results ?? []) {
    const bbox = spatialExtra(pkg);
    for (const r of (pkg.resources ?? []).slice(0, 12)) {
      const url = (r.url ?? '').trim().replace(/\/$/, '');
      if (!/^https:\/\//i.test(url)) continue;
      const fmt = (r.format ?? '').toLowerCase();
      if (SERVICE_RE.test(url) || /esri rest|arcgis geoservices/.test(fmt)) {
        if (SERVICE_RE.test(url) && !curated.has(url.toLowerCase()) && await enqueue(db, 'inspect_layer', `inspect:${layerIdFor(url)}`, { url, title: pkg.title, owner: pkg.organization?.title ?? '', via: 'data_gov', license: pkg.license_title ?? null }, { priority: 6 })) inspected++;
        continue;
      }
      const format = DOWNLOAD_FORMATS[fmt];
      if (!format) continue;
      const layerId = layerIdFor(url);
      const { data: exists } = await db.from('public_gis_sources').select('layer_id').eq('layer_id', layerId).maybeSingle();
      if (exists) continue;
      const suggested = classifyLayer(`${r.name ?? ''} ${pkg.title}`, '', 'line');
      const { error } = await db.from('public_gis_sources').insert({
        layer_id: layerId, source_id: `datagov:${pkg.id}`, kind: 'discovered', url, title: (r.name || pkg.title).slice(0, 200), provider: pkg.organization?.title ?? 'data.gov publisher',
        category: null, data_format: format, discovered_via: 'data_gov', review_status: 'pending', license: pkg.license_title ?? null, license_status: 'unreviewed',
        extent: bbox, states: bbox ? statesIn(bbox) : [], last_edit: r.last_modified ?? pkg.metadata_modified ?? null,
        inspection: { inspected: false, note: 'Downloadable file, not opened yet. Its contents, geometry and coordinate system are checked when an administrator approves it for collection.', suggested: suggested ? `${suggested.noun} (from the dataset title only)` : null, dataset: `https://catalog.data.gov/dataset/${pkg.name}` },
      });
      if (!error) files++;
    }
  }
  const total = d.result?.count ?? 0;
  if (start + 50 < Math.min(total, 500)) await enqueue(db, 'discover_datagov', `datagov:${term}:${start + 50}`, { term, start: start + 50 }, { priority: 7 });
  return { status: 'done', result: { term, start, total, inspectionsQueued: inspected, filesCatalogued: files } };
}

function spatialExtra(pkg: CkanPkg): [number, number, number, number] | null {
  const v = pkg.extras?.find((e) => e.key === 'spatial')?.value;
  if (!v) return null;
  try {
    const g = JSON.parse(v) as { type?: string; coordinates?: number[][][] };
    const ring = g.coordinates?.[0];
    if (!ring?.length) return null;
    const xs = ring.map((c) => c[0]), ys = ring.map((c) => c[1]);
    const b: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    return b.every(Number.isFinite) ? b : null;
  } catch { return null; }
}

// ---------------------------------------------------------------- inspection

type SR = { wkid?: number; latestWkid?: number };
type LayerInfo = {
  error?: { code?: number; message?: string }; name?: string; type?: string; geometryType?: string; description?: string; copyrightText?: string;
  fields?: { name?: string; alias?: string; type?: string }[]; objectIdField?: string;
  extent?: { xmin: number; ymin: number; xmax: number; ymax: number; spatialReference?: SR }; sourceSpatialReference?: SR;
  editingInfo?: { lastEditDate?: number; dataLastEditDate?: number }; layers?: { id: number; name: string; geometryType?: string }[];
  serviceDescription?: string; maxRecordCount?: number; advancedQueryCapabilities?: { supportsPagination?: boolean; supportsOrderBy?: boolean };
};

const merc = (x: number, y: number): [number, number] => [(x / 6378137) * (180 / Math.PI), (Math.atan(Math.exp(y / 6378137)) * 2 - Math.PI / 2) * (180 / Math.PI)];
const wk = (sr?: SR) => sr?.latestWkid ?? sr?.wkid;

/** Layer extent in WGS 84: converted from Web Mercator directly, otherwise asked from the server. */
export async function extent4326(url: string, info: LayerInfo): Promise<[number, number, number, number] | null> {
  const e = info.extent; const w = wk(e?.spatialReference);
  if (e && Number.isFinite(e.xmin)) {
    if (w === 4326 || w === 4269) return [e.xmin, e.ymin, e.xmax, e.ymax];
    if (w === 3857 || w === 102100 || w === 102113) { const a = merc(e.xmin, e.ymin), b = merc(e.xmax, e.ymax); return [a[0], a[1], b[0], b[1]]; }
  }
  try {
    const r = await fetchJson(`${url}/query?${new URLSearchParams({ where: '1=1', returnExtentOnly: 'true', outSR: '4326', f: 'json' })}`, {}, 200_000, 20_000, 0) as { extent?: { xmin: number; ymin: number; xmax: number; ymax: number } };
    const x = r.extent;
    return x && [x.xmin, x.ymin, x.xmax, x.ymax].every(Number.isFinite) ? [x.xmin, x.ymin, x.xmax, x.ymax] : null;
  } catch { return null; }
}

export interface Inspection {
  layerId: string; url: string; title: string; geometry: 'line' | 'point' | 'polygon' | 'none';
  decision: 'catalogued' | 'not_utility' | 'rejected';
  reason: string; category?: string; noun?: string; count?: number | null; fields?: string[]; fieldEvidence?: string[];
  extent?: [number, number, number, number] | null; crs?: string; lastEdit?: string; copyright?: string; sample?: Record<string, number>;
  /** Water, sewer and storm lines: proof that the records are mapped pipes. */
  pipes?: PipeCheck;
}

export const REUSE_FORBIDDEN = /(reuse|redistribution|reproduction|use) of (this|these|the) (data|information|layer)[^.]{0,40}(is|are) (not permitted|prohibited|forbidden)[^.]*|not for (public )?(distribution|redistribution|release)|proprietary and confidential|for internal use only|do not (distribute|redistribute|share)/i;

/** Inspects one layer URL (…/FeatureServer/3). Pure read; the caller stores the result. */
export async function inspectLayer(url: string, serviceTitle: string): Promise<Inspection> {
  const layerId = layerIdFor(url);
  const info = await fetchJson(`${url}?f=json`, {}, 3_000_000, 20_000) as LayerInfo;
  const base = { layerId, url, title: info.name ?? serviceTitle };
  if (info.error) {
    const locked = [498, 499, 401, 403].includes(Number(info.error.code));
    return { ...base, geometry: 'none', decision: 'rejected', reason: locked ? 'The layer requires a login or token. Only publicly accessible layers are collected; access controls are never bypassed.' : `The service returned an error: ${info.error.message ?? 'unknown'}.` };
  }
  const geometry = info.geometryType === 'esriGeometryPolyline' ? 'line' : info.geometryType === 'esriGeometryPoint' || info.geometryType === 'esriGeometryMultipoint' ? 'point' : info.geometryType === 'esriGeometryPolygon' ? 'polygon' : 'none';
  const fields = (info.fields ?? []).map((f) => String(f.name ?? '')).filter((n) => n && !SKIP_FIELDS.test(n)).slice(0, 80);
  if (geometry === 'none') return { ...base, geometry, decision: 'not_utility', reason: 'Table without geometry.', fields };
  // Terms stated by the publisher that forbid reuse are respected: the layer is never collected or shown.
  const terms = `${info.copyrightText ?? ''} ${String(info.description ?? '').replace(/<[^>]+>/g, ' ')}`;
  if (REUSE_FORBIDDEN.test(terms)) return { ...base, geometry, decision: 'rejected', reason: `The publisher's terms forbid reuse: “${(terms.match(REUSE_FORBIDDEN)?.[0] ?? '').trim()}”.`, fields, copyright: info.copyrightText?.trim().slice(0, 400) || undefined, category: 'restricted' };
  const c = classifyLayer(info.name ?? '', serviceTitle, geometry === 'polygon' ? 'line' : geometry, fields);
  if (!c) return { ...base, geometry, decision: 'not_utility', reason: 'Name and fields do not describe a utility network.', fields };
  if (geometry === 'polygon') return { ...base, geometry, decision: 'not_utility', reason: 'Polygon layer: service areas, parcels, easements or boundaries are not utility lines or structures.', fields, category: c.layer };
  const fieldEvidence = fields.filter((f) => ASSET_FIELDS.test(f)).slice(0, 20);
  const [extent, count] = await Promise.all([
    extent4326(url, info),
    fetchJson(`${url}/query?where=1%3D1&returnCountOnly=true&f=json`, {}, 100_000, 20_000, 0).then((r) => (r as { count?: number }).count ?? null).catch(() => null),
  ]);
  const crsW = wk(info.sourceSpatialReference ?? info.extent?.spatialReference);
  const edit = info.editingInfo?.dataLastEditDate ?? info.editingInfo?.lastEditDate;
  const out: Inspection = {
    ...base, geometry, decision: 'catalogued', category: c.layer, noun: c.noun, count, fields, fieldEvidence, extent,
    crs: crsW ? `EPSG:${crsW}` : undefined, lastEdit: edit ? new Date(edit).toISOString() : undefined, copyright: info.copyrightText?.trim().slice(0, 400) || undefined,
    reason: fieldEvidence.length ? `Classified as ${c.noun.toLowerCase()} from the layer name and asset fields (${fieldEvidence.slice(0, 5).join(', ')}).` : `Classified as ${c.noun.toLowerCase()} from the layer name only; no asset fields such as diameter or material. Check before approving.`,
  };
  if (count === 0) return { ...out, decision: 'rejected', reason: 'The layer has no records.' };
  // Sample: share of records with key attributes filled in (completeness indicator), and that geometry comes back.
  try {
    const sample = (near: Record<string, string> = {}) => fetchJson(`${url}/query?${new URLSearchParams({ where: whereOf(url), outFields: '*', returnGeometry: 'true', outSR: '4326', resultRecordCount: '25', ...near, f: 'json' })}`, {}, 3_000_000, 20_000, 0) as Promise<{ features?: { attributes?: Record<string, unknown>; geometry?: unknown }[] }>;
    let feats = (await sample()).features ?? [];
    // Tables often start with rows never mapped: look inside the layer's own area before judging it.
    if (geometry === 'line' && extent && feats.filter((f) => (f.geometry as { paths?: unknown[] } | undefined)?.paths?.length).length < feats.length / 2) {
      const inside = (await sample({ geometry: extent.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects' }).catch(() => null))?.features;
      if (inside?.length) feats = inside;
    }
    if (feats.length) {
      const share = (re: RegExp) => { const k = fields.find((f) => re.test(f)); return k ? Math.round((feats.filter((f) => { const v = f.attributes?.[k]; return v !== null && v !== undefined && v !== '' && v !== 0; }).length / feats.length) * 100) : -1; };
      out.sample = { records: feats.length, withGeometry: feats.filter((f) => f.geometry).length, diameterPct: share(/diam|size/i), materialPct: share(/material|matl/i), installPct: share(/install|year|date/i), ownerPct: share(/owner|operator/i) };
      if (!out.sample.withGeometry) return { ...out, decision: 'rejected', reason: 'Records come back without geometry.' };
      // Mains and drains must be mapped pipes: lines with length and coordinates, never an outline of a served area.
      if (geometry === 'line' && ['water', 'sewer', 'storm'].includes(c.layer)) {
        out.pipes = checkPipes(info.geometryType, feats as PipeSample[]);
        if (!out.pipes.ok) return { ...out, decision: 'rejected', reason: `Not pipe geometry: ${out.pipes.reason}.` };
      }
    }
  } catch { /* sample is extra */ }
  return out;
}

const completenessText = (i: Inspection) => {
  const parts = [i.count != null ? `${i.count.toLocaleString('en-US')} records` : 'record count not reported'];
  const s = i.sample;
  if (s) for (const [k, label] of [['diameterPct', 'size'], ['materialPct', 'material'], ['installPct', 'install date'], ['ownerPct', 'owner']] as const) if (s[k] >= 0) parts.push(`${label} on ${s[k]}% of sample`);
  return parts.join('; ');
};

/** inspect_layer job: a service is expanded into its layers; each layer is inspected and catalogued if it qualifies. */
export async function inspectJob(job: Job, ctx: JobContext): Promise<JobOutcome> {
  const { db } = ctx;
  const url = String(job.payload.url ?? '').replace(/\/$/, '');
  if (!SERVICE_RE.test(url)) return { status: 'done', result: { skipped: 'not an ArcGIS service URL' } };
  await assertPublicHost(new URL(url).hostname);
  const title = String(job.payload.title ?? '');
  let layerUrls = [url];
  if (!/\/\d+$/.test(url)) {
    const svc = await fetchJson(`${url}?f=json`, {}, 3_000_000, 20_000) as LayerInfo;
    if (svc.error) {
      const locked = [498, 499, 401, 403].includes(Number(svc.error.code));
      await saveRejected(db, { layerId: layerIdFor(url), url, title, geometry: 'none', decision: 'rejected', reason: locked ? 'The service requires a login or token. Only public services are collected.' : `Service error: ${svc.error.message ?? 'unknown'}.` }, job);
      return { status: 'done', result: { rejected: url } };
    }
    layerUrls = (svc.layers ?? []).filter((l) => l.geometryType !== 'esriGeometryPolygon').slice(0, 25).map((l) => `${url}/${l.id}`);
  }
  const done = new Set<string>((job.payload.done as string[] | undefined) ?? []);
  const results: Record<string, string> = {};
  for (const lu of layerUrls) {
    if (done.has(lu) || curated.has(lu.toLowerCase())) continue;
    if (Date.now() > ctx.deadline) return { status: 'continue', payload: { ...job.payload, done: [...done] }, result: results };
    try {
      const i = await inspectLayer(lu, title);
      results[lu] = i.decision;
      if (i.decision === 'catalogued') await saveCatalogued(db, i, job);
      else if (i.decision === 'rejected' && i.category) await saveRejected(db, i, job);
    } catch (e) { results[lu] = `error: ${e instanceof Error ? e.message : e}`; }
    done.add(lu);
  }
  return { status: 'done', result: results };
}

async function saveCatalogued(db: Db, i: Inspection, job: Job) {
  const { data: prev } = await db.from('public_gis_sources').select('layer_id, review_status, kind').eq('layer_id', i.layerId).maybeSingle();
  const inspection = { inspected: true, at: new Date().toISOString(), geometry: i.geometry, reason: i.reason, fieldEvidence: i.fieldEvidence, sample: i.sample ?? null, noun: i.noun, count: i.count };
  const row = {
    url: i.url, title: i.title.slice(0, 200), category: i.category, geometry_type: i.geometry, crs: i.crs ?? null, extent: i.extent ?? null,
    states: i.extent ? statesIn(i.extent) : [], last_edit: i.lastEdit ?? null, record_count: i.count ?? null, fields: i.fields ?? [], utility_types: i.category ? [i.category] : [],
    data_format: /MapServer/i.test(i.url) ? 'arcgis_map' : 'arcgis_feature', completeness: completenessText(i), inspection,
    attribution: i.copyright ?? null, updated_at: new Date().toISOString(),
  };
  if (prev) { await db.from('public_gis_sources').update(row).eq('layer_id', i.layerId); return; }
  const owner = String(job.payload.owner ?? '');
  const { error } = await db.from('public_gis_sources').insert({
    ...row, layer_id: i.layerId, source_id: `disc:${i.layerId}`, kind: 'discovered', provider: owner || new URL(i.url).hostname, review_status: 'pending',
    discovered_via: String(job.payload.via ?? 'arcgis_hub'), license: job.payload.license ? String(job.payload.license).slice(0, 300) : null, license_status: 'unreviewed',
    meta: { service: String(job.payload.title ?? ''), owner, noun: i.noun, counts: {} },
  });
  if (error) throw new Error(`Could not save source: ${error.message}`);
}

async function saveRejected(db: Db, i: Inspection, job: Job) {
  const { data: prev } = await db.from('public_gis_sources').select('layer_id').eq('layer_id', i.layerId).maybeSingle();
  const inspection = { inspected: true, at: new Date().toISOString(), geometry: i.geometry, reason: i.reason };
  if (prev) { await db.from('public_gis_sources').update({ inspection, review_status: 'rejected', review_note: `Automatic: ${i.reason}`, ...(/forbid reuse/.test(i.reason) ? { license_status: 'restricted' } : {}), updated_at: new Date().toISOString() }).eq('layer_id', i.layerId); return; }
  await db.from('public_gis_sources').insert({
    layer_id: i.layerId, source_id: `disc:${i.layerId}`, kind: 'discovered', url: i.url, title: i.title.slice(0, 200), provider: String(job.payload.owner ?? '') || new URL(i.url).hostname,
    category: i.category === 'restricted' ? null : i.category ?? null, review_status: 'rejected', review_note: `Automatic: ${i.reason}`, discovered_via: String(job.payload.via ?? 'arcgis_hub'),
    auth_required: /login|token/.test(i.reason), license_status: /login|token|forbid reuse/.test(i.reason) ? 'restricted' : 'unreviewed', inspection, status: 'unknown',
  });
}

/** Queues discovery for some states (all terms), and data.gov for every term. */
export async function queueDiscovery(db: Db, states: string[], by = 'schedule', includeDataGov = false) {
  let n = 0;
  for (const s of states) for (const term of ENGINE_TERMS) if (await enqueue(db, 'discover_state', `discover:${s}:${term}:1`, { state: s, term, start: 1 }, { priority: 6, by })) n++;
  if (includeDataGov) for (const term of ENGINE_TERMS) if (await enqueue(db, 'discover_datagov', `datagov:${term}:0`, { term, start: 0 }, { priority: 7, by })) n++;
  return n;
}
