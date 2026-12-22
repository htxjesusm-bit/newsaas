import { HttpError } from './stripe.js';
import type { Db } from './gisStore.js';
import { checkDiscovered, layerTile, MAX_DISCOVERED, registryLayersFor, registryOverviewLayersFor, storedFor, tileBBox, validTile, type TileResult } from './gisFetch.js';
import { catalogStates, storeTile } from './engine/serve.js';
import { layerIdFor } from './engine/discovery.js';
import { listedId, whereOf } from './layerFilter.js';

const idOf = (d: unknown, url: string) => listedId(url, (d as { id?: unknown }).id, layerIdFor(url));

export interface TileRequest { z?: unknown; x?: unknown; y?: unknown; layers?: unknown; discovered?: unknown; overview?: unknown }

/**
 * Records of the requested layers in one map tile. `onLayer` is called as each layer's answer is ready, so a caller
 * can send it on at once (a slow publisher never holds back the others). Returns every answer when all are in.
 * `keep: false` (background sweeps, which pass over the whole country) reads and writes no stored tiles or records: that
 * traffic starved the database that sign-in and saved work share. Review decisions are still read and respected.
 */
export async function tileAction(body: TileRequest, cache: Db | null, onLayer?: (id: string, r: TileResult) => void, { keep = true }: { keep?: boolean } = {}) {
  const tiles = keep ? cache : null;
  const [z, x, y] = validTile(body.z, body.x, body.y);
  const ids = Array.isArray(body.layers) ? body.layers.filter((v): v is string => typeof v === 'string').slice(0, 40) : [];
  const disc = Array.isArray(body.discovered) ? body.discovered.slice(0, MAX_DISCOVERED) : [];
  const results: Record<string, TileResult> = {};
  const put = (id: string, r: TileResult) => { results[id] = r; onLayer?.(id, r); };
  const overview = body.overview === true;
  const opts = { overview };
  const atZoom = z === (overview ? 14 : 16);
  const known = atZoom ? disc.flatMap((d) => { const u = (d as { url?: unknown } | null)?.url; return typeof u === 'string' ? [{ id: idOf(d, u), url: u }] : []; }) : [];
  const [stored, states] = await Promise.all([
    storedFor(tiles, known, z, x, y, overview),
    catalogStates(cache, disc.flatMap((d) => (d && typeof (d as { url?: unknown }).url === 'string' ? [idOf(d, (d as { url: string }).url)] : []))),
  ]);
  await Promise.all([
    ...(overview ? registryOverviewLayersFor(ids, z) : registryLayersFor(ids, z)).map(async (l) => put(l.id, await layerTile(l, l.source.class, z, x, y, tiles, undefined, opts))),
    ...(atZoom ? disc.map(async (d) => {
      try {
        const v = await checkDiscovered(d);
        const st = states.get(v.id);
        if (st && (st.review === 'rejected' || st.review === 'disabled')) return put(v.id, { records: [], truncated: false, fetchedAt: new Date().toISOString(), error: 'This layer was withdrawn after review.' });
        // Approved and collected: served from Ractify's store (versions and evidence included). Overview tiles still
        // come simplified from the publisher, which keeps the store free of generalized geometry.
        // When the store cannot be read, the publisher is asked, as for every other layer.
        if (st?.review === 'approved' && st.harvested && !overview) { const r = (await storeTile(cache!, [v.id], tileBBox(z, x, y)))[v.id]; if (!r.error) return put(v.id, r); }
        if (overview && v.geometry !== 'line') return;
        put(v.id, await layerTile({ id: v.id, layer: v.layer, noun: v.noun, adapter: 'arcgis', url: v.url, where: whereOf(v.url, v.id), coverage: [-180, -85, 180, 85], symbol: v.geometry === 'point' ? v.noun[0] : undefined }, 'discovered', z, x, y, tiles,
          undefined, { ...opts, stored }));
      } catch (e) { put(String((d as { id?: string })?.id ?? 'discovered'), { records: [], truncated: false, fetchedAt: new Date().toISOString(), error: e instanceof HttpError ? e.message : 'Layer rejected.' }); }
    }) : []),
  ]);
  return { z, x, y, overview, layers: ids.length + disc.length, results };
}
