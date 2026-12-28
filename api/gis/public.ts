import { handler, rateLimit, requireActiveSubscription, requireMember, requireViewer, db } from '../_lib/db.js';
import { HttpError } from '../_lib/stripe.js';
import { cloudAction } from '../_lib/giscloudRoutes.js';
import { assertPublicHost, fetchJson, geojsonInBox, overpassQuery, overpassToGeoJSON, parseBBox, parseSourceUrl, queryArcGIS, queryWFS, MAX_FEATURES, type PublicSource } from '../_lib/publicGis.js';
import { checkSources, coverage, loadHealth, sourceHealthList } from '../_lib/gisStore.js';
import { SOURCES, UNCONNECTED, overviewZoomOf } from '../_lib/gisRegistry.js';
import { cellOf, discoverCell, tileSources, validTile, type TileResult } from '../_lib/gisFetch.js';
import { propertyAt } from '../_lib/property.js';
import { addressReport } from '../_lib/addressReport.js';
import { ownersAt } from '../_lib/utilityOwners.js';
import { tileAction } from '../_lib/tileAction.js';
import { estimateTile } from '../_lib/estimateTile.js';
import { ESTIMATE_VERSION } from '../../src/core/gis/serviceLines.js';
import { detectInBox, imageryStatus } from '../_lib/imagery.js';
import { opsAction } from '../_lib/engine/ops.js';
import { documentAction } from '../_lib/engine/documents.js';
import { workerAuthorized, workerTick } from '../_lib/engine/worker.js';

/** Roles that may import map data (matches collection_roles for gis.* in the database). */
const IMPORT_ROLES = ['owner', 'admin', 'project_manager', 'foreman'];
const EIA_GAS = 'https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/Natural_Gas_Interstate_and_Intrastate_Pipelines_1/FeatureServer/0';
// Public Overpass instances (wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances), tried in order when one is at capacity.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

function position(at: unknown): [number, number] {
  if (!Array.isArray(at) || at.length !== 2 || !at.every((n) => typeof n === 'number' && Number.isFinite(n)) || Math.abs(at[0]) > 85 || Math.abs(at[1]) > 180) throw new HttpError(400, 'at must be [lat, lng].');
  return at as [number, number];
}
/** How far from the point a building may be and still be the one meant, in meters. */
const nearOf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(60, v)) : 0);

/** The registry as sent to the browser (no functions). */
const CATALOG = {
  sources: SOURCES.map(({ layers, ...src }) => ({ ...src, layers: layers.map(({ describe: _d, fields: _f, derive: _v, ...l }) => ({ ...l, overviewZoom: overviewZoomOf(l) })) })),
  unconnected: UNCONNECTED,
};

/**
 * Automatic public reference data (any member may view; it is the same for every company and cached once):
 *   { action: 'catalog' }                                   registry of connected and unconnected sources
 *   { action: 'tile', z, x, y, layers: [ids], discovered?, overview? } records of those layers in one map tile;
 *                                                            overview: simplified lines for a zoomed-out view
 *   { action: 'estimate', v, z, x, y }                      streets, buildings and homes of a tile, for laying out estimated pipes (no records)
 *   { action: 'discover', at: [lat, lng] }                  further public layers found for the area
 *   { action: 'owners', at: [lat, lng] }                    water, electric and gas companies serving a point
 *   { action: 'property', at: [lat, lng], near? }           the building and address there, and who serves it
 *   { action: 'report', at: [lat, lng], near?, label? }     everything on record about an address, written out (addressReport.ts)
 *
 * Manual import (map editors only):
 * POST { companyId, source: 'eia_gas' | 'osm' | 'arcgis', bbox: [w,s,e,n], url? }
 * Returns public reference data for the visible map area as GeoJSON for the import review. Nothing is saved
 * here: the user reviews the records and imports them like a file, under their own company and permissions.
 */
export default handler(['POST', 'GET'], async (req, res) => {
  // Scheduled background job (Vercel Cron, daily): source health, publisher edit dates, failure logging.
  if (req.method === 'GET') {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) throw new HttpError(401, 'Not authorized.');
    if (req.query?.job !== 'health') throw new HttpError(400, 'Unknown job.');
    const results = await checkSources(db());
    // The same daily call also works the data engine queue (backup for the database scheduler).
    let worker: unknown = null;
    try { worker = await workerTick(db(), 200_000); } catch (e) { worker = { error: e instanceof Error ? e.message : 'worker failed' }; }
    return { checked: results.length, down: results.filter((r) => r.status === 'down').map((r) => r.layerId), degraded: results.filter((r) => r.status === 'degraded').map((r) => r.layerId), worker };
  }
  // Data engine worker, started by pg_cron in the database every 10 minutes (migration 20261214000003).
  if (req.query?.job === 'worker') {
    if (!(await workerAuthorized(req, db()))) throw new HttpError(401, 'Not authorized.');
    return { worker: await workerTick(db()) };
  }

  // Company GIS Cloud connection (own roles, own per-company cache): see giscloudRoutes.ts.
  if (typeof (req.body as { action?: unknown } | undefined)?.action === 'string' && String((req.body as { action: string }).action).startsWith('cloud_')) return cloudAction(req, req.body as Record<string, unknown>);
  const act = String((req.body as { action?: unknown } | undefined)?.action ?? '');
  // Data operations center (platform administrators) and drawing extraction (company map editors).
  if (act.startsWith('ops_')) return opsAction(req, req.body as Record<string, unknown>);
  if (act.startsWith('doc_')) return documentAction(req, req.body as Record<string, unknown>);
  const body = (req.body ?? {}) as { companyId?: unknown; source?: unknown; bbox?: unknown; url?: unknown; action?: unknown; z?: unknown; x?: unknown; y?: unknown; layers?: unknown; discovered?: unknown; at?: unknown; near?: unknown; label?: unknown; overview?: unknown; stream?: unknown };
  const viewing = body.action === 'catalog' || body.action === 'estimate' || body.action === 'tile' || body.action === 'discover' || body.action === 'coverage' || body.action === 'owners' || body.action === 'property' || body.action === 'report' || body.action === 'imagery_detect';
  const t0 = performance.now();
  let m: Awaited<ReturnType<typeof requireViewer>>;
  if (viewing) m = await requireViewer(req, body.companyId);
  else {
    m = await requireMember(req, body.companyId, IMPORT_ROLES);
    await requireActiveSubscription(m.companyId, m.userId); // passes billing-exempt companies too
  }
  const authMs = performance.now() - t0;

  if (body.action === 'catalog') {
    rateLimit(`gis-catalog:${m.userId}`, 120, 3600_000);
    await loadHealth(db());
    return { ...CATALOG, health: sourceHealthList() };
  }
  if (body.action === 'imagery_detect') {
    const st = imageryStatus();
    if (!st.configured) return { status: 'needs_license', ...st, records: [], requests: 0 };
    rateLimit(`gis-imagery:${m.userId}`, 120, 3600_000);
    return detectInBox(parseBBox(body.bbox, 'arcgis') as [number, number, number, number]);
  }
  if (body.action === 'coverage') {
    rateLimit(`gis-coverage:${m.userId}`, 300, 3600_000);
    const b = parseBBox(body.bbox, 'arcgis');
    return { stored: await coverage(db(), b) };
  }
  if (body.action === 'tile') {
    rateLimit(`gis-tile:${m.userId}`, 4000, 3600_000);
    validTile(body.z, body.x, body.y); // a bad tile is a 400 before any answer starts
    const log = (z: number, ov: boolean, layers: number, results: Record<string, TileResult>) => {
      const n = Object.values(results).reduce((a, r) => a + r.records.length, 0);
      console.info(`[tile-perf] ${JSON.stringify({ z, ov, layers, records: n, authMs: Math.round(authMs), workMs: Math.round(performance.now() - t0 - authMs), src: tileSources(results), stream: body.stream === true })}`);
    };
    // Streamed: one JSON line per layer as soon as it is ready, then {"done":true}. A slow publisher never holds back
    // the layers that are ready, and the browser draws each as it arrives.
    if (body.stream === true) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Server-Timing', `auth;dur=${authMs.toFixed(0)}`);
      res.status(200);
      res.flushHeaders?.();
      try {
        const out = await tileAction(body, db(), (id, r) => { res.write(`${JSON.stringify({ id, r })}\n`); });
        res.end(`${JSON.stringify({ done: true })}\n`);
        log(out.z, out.overview, out.layers, out.results);
      } catch (e) {
        // The answer has started, so the error goes in the stream: layers not yet sent are retried by the browser.
        console.error(e);
        res.end(`${JSON.stringify({ error: e instanceof HttpError ? e.message : 'Unexpected server error.' })}\n`);
      }
      return;
    }
    const out = await tileAction(body, db());
    res.setHeader('Server-Timing', `auth;dur=${authMs.toFixed(0)}, tile;dur=${(performance.now() - t0 - authMs).toFixed(0)}`);
    log(out.z, out.overview, out.layers, out.results);
    return { z: out.z, x: out.x, y: out.y, results: out.results };
  }
  if (body.action === 'estimate') {
    rateLimit(`gis-estimate:${m.userId}`, 2000, 3600_000);
    const [z, x, y] = validTile(body.z, body.x, body.y);
    // A page opened before the lines were last changed would lay them out the old way: it gets none until it is reloaded.
    if ((body as { v?: unknown }).v !== ESTIMATE_VERSION) throw new HttpError(409, 'Reload the page to see the estimated pipes.');
    return { tile: await estimateTile(z, x, y) };
  }
  if (body.action === 'owners') {
    rateLimit(`gis-owners:${m.userId}`, 900, 3600_000);
    const at = position(body.at);
    return { owners: await ownersAt(at[0], at[1]) };
  }
  if (body.action === 'property') {
    rateLimit(`gis-property:${m.userId}`, 600, 3600_000);
    const at = position(body.at);
    const [property, owners] = await Promise.all([propertyAt(at[0], at[1], nearOf(body.near)), ownersAt(at[0], at[1])]);
    return { property, owners };
  }
  if (body.action === 'report') {
    rateLimit(`gis-report:${m.userId}`, 300, 3600_000);
    const at = position(body.at), label = typeof body.label === 'string' ? body.label.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    return { report: await addressReport(at, { near: nearOf(body.near), ...(label ? { label } : {}) }) };
  }
  if (body.action === 'discover') {
    rateLimit(`gis-discover:${m.userId}`, 240, 3600_000);
    const at = position(body.at);
    const cell = cellOf(at[0], at[1]);
    return { cell, layers: await discoverCell(cell, db()) };
  }

  rateLimit(`gis-public:${m.userId}`, 30, 3600_000);

  const source = body.source as PublicSource;
  if (!['eia_gas', 'osm', 'arcgis'].includes(source)) throw new HttpError(400, 'Unknown data source.');
  const bbox = parseBBox(body.bbox, source);
  const accessed = new Date().toISOString().slice(0, 10);

  if (source === 'eia_gas') {
    const r = await queryArcGIS(EIA_GAS, bbox, '1=1', 'TYPEPIPE,Operator,Status');
    return {
      name: 'EIA natural gas pipelines', features: r.features, truncated: r.truncated, url: EIA_GAS,
      attribution: 'U.S. Energy Information Administration (EIA), Natural Gas Interstate and Intrastate Pipelines', license: 'U.S. government public data',
      note: `Regional-scale map of major gas pipelines (accessed ${accessed}). Positions can be off by hundreds of feet and local distribution mains are not included. Never use it to locate a pipe.`,
    };
  }

  if (source === 'osm') {
    let json: unknown;
    for (const endpoint of OVERPASS) {
      try {
        const r = await fetchJson(endpoint, { method: 'POST', body: new URLSearchParams({ data: overpassQuery(bbox) }), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }) as { elements?: unknown };
        if (Array.isArray(r.elements)) { json = r; break; }
      } catch (e) {
        if (e instanceof HttpError && e.status === 413) throw e;
      }
    }
    if (!json) throw new HttpError(503, 'The OpenStreetMap servers are busy. Try again in a few minutes.');
    const features = overpassToGeoJSON(json as never);
    return {
      name: 'OpenStreetMap power lines and pipelines', features, truncated: features.length >= MAX_FEATURES, url: 'https://www.openstreetmap.org/copyright',
      attribution: '© OpenStreetMap contributors', license: 'ODbL 1.0 (opendatacommons.org/licenses/odbl)',
      note: `Community-mapped (accessed ${accessed}). Most power lines here are overhead; underground cables and pipelines are mapped only where volunteers recorded them. Coverage and accuracy vary.`,
    };
  }

  // Public data URL chosen by the user: an ArcGIS REST layer, a WFS feature type, or a GeoJSON file.
  const src = parseSourceUrl(body.url);
  await assertPublicHost(src.url.hostname);
  if (src.kind !== 'arcgis') {
    const r = src.kind === 'wfs' ? await queryWFS(src.url, src.typeName!, bbox) : geojsonInBox(await fetchJson(src.url.toString()), bbox);
    return {
      name: src.kind === 'wfs' ? src.typeName : decodeURIComponent(src.url.pathname.split('/').pop() ?? 'GeoJSON'), features: r.features, truncated: r.truncated, url: src.url.toString(),
      attribution: `${src.url.hostname} (publisher did not state a credit line)`, license: 'As published by the data owner; check their terms of use',
      note: `Published by ${src.url.hostname} as ${src.kind === 'wfs' ? 'an OGC WFS service' : 'a GeoJSON file'} (accessed ${accessed})${r.swapped ? '; latitude/longitude order was corrected' : ''}. Treat as a reference record until verified.`,
    };
  }
  const layer = src.url;
  const info = await fetchJson(`${layer}?f=json`) as { name?: string; type?: string; geometryType?: string; copyrightText?: string; error?: { code?: number; message?: string } };
  if (info.error) throw new HttpError(400, info.error.code === 499 || info.error.code === 498 ? 'This layer needs a login; only public layers can be used.' : `The layer could not be read: ${info.error.message ?? 'error'}.`);
  if (info.type && !/Feature Layer|Table/i.test(info.type)) throw new HttpError(400, `This is a ${info.type}, not a feature layer. Use the address of a layer that holds features.`);
  if (!info.geometryType) throw new HttpError(400, 'This layer has no geometry.');
  const r = await queryArcGIS(layer.toString(), bbox);
  return {
    name: info.name ?? 'ArcGIS layer', features: r.features, truncated: r.truncated, url: layer.toString(),
    attribution: info.copyrightText?.trim().slice(0, 300) || `${layer.hostname} (publisher did not state a credit line)`, license: 'As published by the data owner; check their terms of use',
    note: `Published by ${layer.hostname} (accessed ${accessed}). Treat as a reference record until verified.`,
  };
});
