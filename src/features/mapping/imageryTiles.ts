import { TILES, type BaseMapId } from '@/config/map';

/**
 * Pictures of the ground from a source other than the default one, tile by tile. Where that source has no picture, at a place
 * or this close up, the default source's tile is used, so the map never shows a blank square. Tiles are passed on as they
 * come: nothing is stored here, changed or filtered.
 */
export const SCHEME = 'imagery';
export const imageryUrl = (id: BaseMapId) => `${SCHEME}://${id}/{z}/{x}/{y}`;
const fill = (url: string, [z, x, y]: number[]) => url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));

export async function imageryTile(url: string, signal?: AbortSignal, get: typeof fetch = fetch): Promise<ArrayBuffer> {
  const [id, ...zxy] = url.slice(SCHEME.length + 3).split('/'), at = zxy.map(Number), own = TILES[id as BaseMapId];
  if (at[0] <= (own.nativeZoom ?? own.maxZoom)) {
    // The source being down counts as having no picture. A request the map itself gave up is not asked again.
    const r = await get(fill(own.url, at), { signal }).catch((e) => { if (signal?.aborted) throw e; return null; });
    if (r?.ok) return r.arrayBuffer();
  }
  const r = await get(fill(TILES.satellite.url, at), { signal });
  if (!r.ok) throw Object.assign(new Error(`No picture (${r.status})`), { status: r.status }); // 404: the map enlarges the next picture up
  return r.arrayBuffer();
}
