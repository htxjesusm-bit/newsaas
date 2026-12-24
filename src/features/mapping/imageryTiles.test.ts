import { describe, expect, it } from 'vitest';
import { BASEMAPS, DEFAULT_BASEMAP, IMAGERY, TILES } from '@/config/map';
import { imageryTile, imageryUrl } from './imageryTiles';

/** Answers with the host asked, or 404 for the hosts listed. */
const server = (missing: string[] = []) => { const asked: string[] = []; const get = (async (u: string) => { asked.push(u); const host = new URL(u).host; return new Response(host, { status: missing.includes(host) ? 404 : 200 }); }) as unknown as typeof fetch; return { asked, get }; };
const at = (id: 'clarity' | 'aerial', z: number) => imageryUrl(id).replace('{z}', String(z)).replace('{x}', '5').replace('{y}', '7');
const text = (b: ArrayBuffer) => new TextDecoder().decode(b), host = (id: keyof typeof TILES) => new URL(TILES[id].url.replace(/[{}]/g, '')).host;

describe('imagery sources', () => {
  it('shows the chosen source where it has a picture, asking no other', async () => {
    const s = server(); expect(text(await imageryTile(at('clarity', 18), undefined, s.get))).toBe(host('clarity')); expect(s.asked).toHaveLength(1); expect(s.asked[0]).toContain('/18/7/5');
  });
  it('falls back to the default source where the chosen one has none', async () => {
    const s = server([host('clarity')]); expect(text(await imageryTile(at('clarity', 18), undefined, s.get))).toBe(host('satellite')); expect(s.asked[1]).toContain('/18/7/5');
  });
  it('falls back closer up than the source goes, without asking it', async () => {
    const s = server(); expect(text(await imageryTile(at('aerial', 16), undefined, s.get))).toBe(host('aerial'));
    const c = server(); expect(text(await imageryTile(at('aerial', 17), undefined, c.get))).toBe(host('satellite')); expect(c.asked).toHaveLength(1);
  });
  it('reports a picture missing everywhere, so the map enlarges the one above', async () => {
    await expect(imageryTile(at('clarity', 19), undefined, server([host('clarity'), host('satellite')]).get)).rejects.toMatchObject({ status: 404 });
  });
  it('does not ask again for a tile the map gave up', async () => {
    const c = new AbortController(); c.abort(); let n = 0; const get = (async () => { n++; throw new DOMException('Aborted', 'AbortError'); }) as unknown as typeof fetch;
    await expect(imageryTile(at('clarity', 18), c.signal, get)).rejects.toThrow(); expect(n).toBe(1);
  });
  it('credits every source, its labels, and the default that fills its gaps', () => {
    expect(IMAGERY.map((i) => i.id)).toContain(DEFAULT_BASEMAP);
    for (const { id } of IMAGERY) { expect(BASEMAPS.some((b) => b.id === id)).toBe(true); expect(TILES[id].attribution).toMatch(/Esri, Vantor, Earthstar Geographics/); expect(TILES[id].attribution).toMatch(/OpenStreetMap contributors/); }
    expect(TILES.aerial.attribution).toMatch(/USDA.*USGS The National Map/);
  });
});
