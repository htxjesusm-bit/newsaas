import { handler, rateLimit, requireActiveSubscription, requireMember, db } from '../_lib/db.js';
import { HttpError } from '../_lib/stripe.js';
import { assertPublicHost, fetchJson, overpassQuery, overpassToGeoJSON, parseBBox, parseLayerUrl, queryArcGIS, MAX_FEATURES, type PublicSource } from '../_lib/publicGis.js';

/** Roles that may import map data (matches collection_roles for gis.* in the database). */
const IMPORT_ROLES = ['owner', 'admin', 'project_manager', 'foreman'];
const EIA_GAS = 'https://geo.dot.gov/server/rest/services/hosted/Natural_Gas_Pipelines_US_EIA/FeatureServer/0';
// Public Overpass instances (wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances), tried in order when one is at capacity.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

/**
 * POST { companyId, source: 'eia_gas' | 'osm' | 'arcgis', bbox: [w,s,e,n], url? }
 * Returns public reference data for the visible map area as GeoJSON for the import review. Nothing is saved
 * here: the user reviews the records and imports them like a file, under their own company and permissions.
 */
export default handler(['POST'], async (req) => {
  const body = (req.body ?? {}) as { companyId?: unknown; source?: unknown; bbox?: unknown; url?: unknown };
  const m = await requireMember(req, body.companyId, IMPORT_ROLES);
  const { data: co } = await db().from('companies').select('billing_exempt').eq('id', m.companyId).maybeSingle();
  if (!co?.billing_exempt) await requireActiveSubscription(m.companyId, m.userId);
  rateLimit(`gis-public:${m.userId}`, 30, 3600_000);

  const source = body.source as PublicSource;
  if (!['eia_gas', 'osm', 'arcgis'].includes(source)) throw new HttpError(400, 'Unknown data source.');
  const bbox = parseBBox(body.bbox, source);
  const accessed = new Date().toISOString().slice(0, 10);

  if (source === 'eia_gas') {
    const r = await queryArcGIS(EIA_GAS, bbox, '1=1', 'typepipe,operator,status');
    return {
      name: 'EIA natural gas pipelines', features: r.features, truncated: r.truncated, url: EIA_GAS,
      attribution: 'U.S. Energy Information Administration (EIA), Natural Gas Interstate and Intrastate Pipelines; hosted by U.S. DOT', license: 'U.S. government public data',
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

  // Public ArcGIS REST layer chosen by the user.
  const layer = parseLayerUrl(body.url);
  await assertPublicHost(layer.hostname);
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
