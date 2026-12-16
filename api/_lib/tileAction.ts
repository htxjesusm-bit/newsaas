import { HttpError } from './stripe.js';
import type { Db } from './gisStore.js';
import { checkDiscovered, layerTile, MAX_DISCOVERED, registryLayersFor, registryOverviewLayersFor, tileBBox, validTile, type TileResult } from './gisFetch.js';
import { catalogStates, storeTile } from './engine/serve.js';
import { layerIdFor } from './engine/discovery.js';

export interface TileRequest { z?: unknown; x?: unknown; y?: unknown; layers?: unknown; discovered?: unknown; overview?: unknown }

/**
 * Records of the requested layers in one map tile. `onLayer` is called as each layer's answer is ready, so a caller
 * can send it on at once (a slow publisher never holds back the others). Returns every answer when all are in.
 */
export async function tileAction(body: TileRequest, cache: Db | null, onLayer?: (id: string, r: TileResult) => void) {
  const [z, x, y] = validTile(body.z, body.x, body.y);
  const ids = Array.isArray(body.layers) ? body.layers.filter((v): v is string => typeof v === 'string').slice(0, 20) : [];
  const disc = Array.isArray(body.discovered) ? body.discovered.slice(0, MAX_DISCOVERED) : [];
  const results: Record<string, TileResult> = {};
  const put = (id: string, r: TileResult) => { results[id] = r; onLayer?.(id, r); };
  const overview = body.overview === true;
  const opts = { overview };
  const states = await catalogStates(cache, disc.flatMap((d) => (d && typeof (d as { url?: unknown }).url === 'string' ? [layerIdFor(String((d as { url: string }).url))] : [])));
  await Promise.all([
    ...(overview ? registryOverviewLayersFor(ids, z) : registryLayersFor(ids, z)).map(async (l) => put(l.id, await layerTile(l, l.source.class, z, x, y, cache, undefined, opts))),
    ...(z === (overview ? 14 : 16) ? disc.map(async (d) => {
      try {
        const v = await checkDiscovered(d);
        const st = states.get(v.id);
        if (st && (st.review === 'rejected' || st.review === 'disabled')) return put(v.id, { records: [], truncated: false, fetchedAt: new Date().toISOString(), error: 'This layer was withdrawn after review.' });
        // Approved and collected: served from Ractify's store (versions and evidence included). Overview tiles still
        // come simplified from the publisher, which keeps the store free of generalized geometry.
        if (st?.review === 'approved' && st.harvested && !overview) { for (const [id, r] of Object.entries(await storeTile(cache!, [v.id], tileBBox(z, x, y)))) put(id, r); return; }
        if (overview && v.geometry !== 'line') return;
        const host = new URL(v.url).hostname;
        put(v.id, await layerTile({ id: v.id, layer: v.layer, noun: v.noun, adapter: 'arcgis', url: v.url, coverage: [-180, -85, 180, 85], symbol: v.geometry === 'point' ? v.noun[0] : undefined }, 'discovered', z, x, y, cache,
          { id: v.id, sourceId: `disc:${v.id}`, agency: v.owner ? `${v.owner} (${host})` : host, url: v.url, cls: 'discovered', confidence: 'unknown' }, opts));
      } catch (e) { put(String((d as { id?: string })?.id ?? 'discovered'), { records: [], truncated: false, fetchedAt: new Date().toISOString(), error: e instanceof HttpError ? e.message : 'Layer rejected.' }); }
    }) : []),
  ]);
  return { z, x, y, overview, layers: ids.length + disc.length, results };
}
