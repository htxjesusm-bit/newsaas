/**
 * GIS Cloud actions on /api/gis/public (one function, to stay within the deployment's function count):
 *   { action: 'cloud_status' }                       any member: connection state and the layers on the map (never the key)
 *   { action: 'cloud_tile', z, x, y, layers: [ids] } any member: records of the company's enabled layers in one tile
 *   { action: 'cloud_connect', apiKey }              owner/admin: check the key with GIS Cloud, then store it (server only)
 *   { action: 'cloud_disconnect' }                   owner/admin: remove the key and layers
 *   { action: 'cloud_browse' }                       owner/admin: every map layer the key can read, with suggested types
 *   { action: 'cloud_layers', layers: [...] }        owner/admin: choose layers for the map and their utility types
 *   { action: 'cloud_check' }                        owner/admin: ask each enabled layer for a record (troubleshooting)
 * Every change is written to the company's audit log.
 */
import type { VercelRequest } from '@vercel/node';
import { db, rateLimit, requireActiveSubscription, requireMember } from './db.js';
import { HttpError } from './stripe.js';
import { tileBBox, validTile, type TileResult } from './gisFetch.js';
import { cloudTile, featureParams, forgetCompany, gcGet, isUtilityLayerId, listLayers, listOf, type CloudLayer, type Fetcher } from './giscloud.js';

const ADMIN = ['owner', 'admin'];
type Row = { company_id: string; api_key: string; layers: CloudLayer[]; connected_at: string; updated_at: string; last_ok_at: string | null; last_error: string | null; last_error_at: string | null };
let tableMissing = false;

async function load(companyId: string): Promise<Row | null> {
  const { data, error } = await db().from('gis_cloud_connections').select('*').eq('company_id', companyId).maybeSingle();
  if (error) { if (/does not exist|schema cache/i.test(error.message)) { tableMissing = true; return null; } throw new HttpError(500, 'Could not read the GIS Cloud connection.'); }
  tableMissing = false;
  return (data as Row | null) ?? null;
}
async function audit(companyId: string, actor: string, summary: string) {
  await db().from('audit_log').insert({ company_id: companyId, actor, action: 'gis_cloud', collection: 'gis.cloud', summary: summary.slice(0, 500) });
}
let lastNote = new Map<string, number>();
/** Records the last outcome for admins (at most once a minute per company). */
async function note(companyId: string, error: string | null) {
  const k = `${companyId}|${error ? 'e' : 'ok'}`; if (Date.now() - (lastNote.get(k) ?? 0) < 60_000) return; lastNote.set(k, Date.now());
  if (lastNote.size > 5000) lastNote = new Map();
  const now = new Date().toISOString();
  await db().from('gis_cloud_connections').update(error ? { last_error: error.slice(0, 300), last_error_at: now } : { last_ok_at: now }).eq('company_id', companyId);
}
const publicLayers = (r: Row | null, all: boolean) => (r?.layers ?? []).filter((l) => all || l.enabled).map(({ id, mapId, mapName, title, layer, noun, geometry, enabled, extent }) => ({ id, mapId, mapName, title, layer, noun, geometry, enabled, extent }));

export async function cloudAction(req: VercelRequest, body: Record<string, unknown>, fetcher?: Fetcher) {
  const action = String(body.action);
  const admin = ['cloud_connect', 'cloud_disconnect', 'cloud_browse', 'cloud_layers', 'cloud_check'].includes(action);
  const m = await requireMember(req, body.companyId, admin ? ADMIN : undefined);
  const { data: co } = await db().from('companies').select('billing_exempt').eq('id', m.companyId).maybeSingle();
  if (!co?.billing_exempt) await requireActiveSubscription(m.companyId, m.userId);
  const canManage = ADMIN.includes(m.role);

  if (action === 'cloud_status') {
    rateLimit(`gc-status:${m.userId}`, 240, 3600_000);
    const r = await load(m.companyId);
    if (tableMissing) return { connected: false, canManage, setupNeeded: 'Run the migration 20261214000001_gis_cloud.sql in Supabase to enable GIS Cloud connections.', layers: [] };
    return { connected: !!r, canManage, layers: publicLayers(r, canManage), connectedAt: r?.connected_at, ...(canManage && r ? { lastOkAt: r.last_ok_at, lastError: r.last_error, lastErrorAt: r.last_error_at } : {}) };
  }

  if (action === 'cloud_tile') {
    rateLimit(`gc-tile:${m.userId}`, 3000, 3600_000);
    const [z, x, y] = validTile(body.z, body.x, body.y);
    const ids = Array.isArray(body.layers) ? body.layers.filter((v): v is string => typeof v === 'string').slice(0, 20) : [];
    const r = await load(m.companyId);
    const results: Record<string, TileResult> = {};
    if (!r) { for (const id of ids) results[id] = { records: [], truncated: false, fetchedAt: new Date().toISOString(), error: 'GIS Cloud is not connected for this company.' }; return { z, x, y, results }; }
    const bbox = tileBBox(z, x, y);
    await Promise.all(ids.map(async (id) => {
      const l = r.layers.find((x) => `gc:${x.id}` === id && x.enabled);
      results[id] = l ? await cloudTile(m.companyId, r.api_key, l, bbox, `${z}/${x}/${y}`, fetcher) : { records: [], truncated: false, fetchedAt: new Date().toISOString(), error: 'This GIS Cloud layer is not enabled.' };
    }));
    const err = Object.values(results).find((t) => t.error)?.error ?? null;
    await note(m.companyId, err).catch(() => {});
    return { z, x, y, results };
  }

  rateLimit(`gc-admin:${m.userId}`, 60, 3600_000);
  if (action === 'cloud_connect') {
    const key = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(key)) throw new HttpError(400, 'Paste the API key from GIS Cloud (My Account → API Access). It is letters and numbers only.');
    // The key is checked with GIS Cloud before it is stored.
    const maps = listOf(await gcGet('/maps.json', key, { perpage: 1 }, fetcher));
    const prev = await load(m.companyId);
    if (tableMissing) throw new HttpError(503, 'GIS Cloud connections are not set up yet: run the migration 20261214000001_gis_cloud.sql in Supabase.');
    const now = new Date().toISOString();
    const { error } = await db().from('gis_cloud_connections').upsert({ company_id: m.companyId, api_key: key, layers: prev?.layers ?? [], connected_by: m.userId, connected_at: prev?.connected_at ?? now, updated_at: now, last_ok_at: now, last_error: null, last_error_at: null });
    if (error) throw new HttpError(500, 'Could not save the GIS Cloud connection.');
    forgetCompany(m.companyId);
    await audit(m.companyId, m.userId, prev ? 'GIS Cloud API key replaced.' : 'GIS Cloud connected.');
    return { connected: true, maps: maps.total ?? maps.items.length };
  }
  const r = await load(m.companyId);
  if (!r) throw new HttpError(400, tableMissing ? 'GIS Cloud connections are not set up yet: run the migration 20261214000001_gis_cloud.sql in Supabase.' : 'Connect GIS Cloud first.');
  if (action === 'cloud_disconnect') {
    await db().from('gis_cloud_connections').delete().eq('company_id', m.companyId);
    forgetCompany(m.companyId);
    await audit(m.companyId, m.userId, `GIS Cloud disconnected (${r.layers.length} layer settings removed).`);
    return { connected: false };
  }
  if (action === 'cloud_browse') return { layers: await listLayers(r.api_key, fetcher) };
  if (action === 'cloud_layers') {
    const wanted = Array.isArray(body.layers) ? body.layers.slice(0, 100) as Record<string, unknown>[] : [];
    // Only layers the key can actually read, with the geometry GIS Cloud reports for them.
    const available = new Map((await listLayers(r.api_key, fetcher)).map((l) => [l.id, l]));
    const layers: CloudLayer[] = [];
    for (const w of wanted) {
      const a = available.get(String(w.id ?? ''));
      if (!a || !a.geometry) throw new HttpError(400, `Layer ${String(w.id ?? '?')} is not a line or point layer this GIS Cloud key can read.`);
      if (!isUtilityLayerId(w.layer)) throw new HttpError(400, `Choose a utility type for “${a.title}”.`);
      const noun = typeof w.noun === 'string' && w.noun.trim() ? w.noun.trim().slice(0, 60) : a.suggested?.noun ?? a.title;
      layers.push({ id: a.id, mapId: a.mapId, mapName: a.mapName, title: a.title, layer: w.layer, noun, geometry: a.geometry, enabled: w.enabled !== false, ...(a.extent ? { extent: a.extent } : {}) });
    }
    const { error } = await db().from('gis_cloud_connections').update({ layers, updated_at: new Date().toISOString() }).eq('company_id', m.companyId);
    if (error) throw new HttpError(500, 'Could not save the layer choices.');
    forgetCompany(m.companyId);
    await audit(m.companyId, m.userId, `GIS Cloud map layers set: ${layers.filter((l) => l.enabled).map((l) => `${l.title} (${l.layer})`).join(', ') || 'none enabled'}.`);
    return { layers: publicLayers({ ...r, layers }, true) };
  }
  if (action === 'cloud_check') {
    const out = await Promise.all(r.layers.filter((l) => l.enabled).map(async (l) => {
      try {
        const x = listOf(await gcGet(`/layers/${encodeURIComponent(l.id)}/features.json`, r.api_key, featureParams({ perpage: 1 }), fetcher));
        return { id: l.id, title: l.title, ok: true, total: x.total };
      } catch (e) { return { id: l.id, title: l.title, ok: false, error: e instanceof HttpError ? e.message : 'GIS Cloud did not answer.' }; }
    }));
    await note(m.companyId, out.find((o) => !o.ok)?.error ?? null).catch(() => {});
    return { layers: out };
  }
  throw new HttpError(400, 'Unknown GIS Cloud action.');
}
