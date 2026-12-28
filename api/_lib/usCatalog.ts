/**
 * Nationwide catalog of public utility layers: links and facts only, no pipes. Each entry was inspected, its publisher
 * checked to be a public agency, its terms read, and one real map tile loaded (scripts/scan-us-utilities.mts; rules in
 * usApproval.ts). The map loads the records live from the publisher for the area on screen.
 */
import { whereOf } from './layerFilter.js';
import { fetchJson } from './publicGis.js';
import { isSocrata, socrataCount } from './socrata.js';
import type { DiscoveredLayer } from './gisFetch.js';
import type { BBox, RefLayerId } from './gisRegistry.js';
import { US_ROWS, US_TEXT } from './usCatalog.data.js';

/** [id, url, title, service, owner, layer, noun, geometry, extent, records, review, last edit, credit, terms]; text columns index US_TEXT. */
export type UsRow = [string, string, string, number, number, RefLayerId, number, 'l' | 'p', BBox, number, 'a' | 'p', string | 0, number, number];

const toLayer = (r: UsRow): DiscoveredLayer => ({
  id: r[0], url: r[1], title: r[2], service: US_TEXT[r[3]], owner: US_TEXT[r[4]], layer: r[5], noun: US_TEXT[r[6]], geometry: r[7] === 'l' ? 'line' : 'point', extent: r[8], countInCell: 0,
  reviewed: r[10] === 'a' ? 'approved' : 'pending', ...(r[11] ? { lastEdit: r[11] } : {}), ...(US_TEXT[r[12]] ? { copyright: US_TEXT[r[12]] } : {}), ...(US_TEXT[r[13]] ? { terms: US_TEXT[r[13]] } : {}),
});

/** Every catalog layer whose own area reaches a box, the most local first. No request is made. */
export const usLayersIn = (b: BBox, rows: UsRow[] = US_ROWS): DiscoveredLayer[] => {
  const span = (r: UsRow) => (r[8][2] - r[8][0]) * (r[8][3] - r[8][1]);
  return rows.filter((r) => r[8][0] < b[2] && r[8][2] > b[0] && r[8][1] < b[3] && r[8][3] > b[1]).sort((x, y) => span(x) - span(y)).map(toLayer);
};

const MAX_ASKED = 150;
const WEEK = 7 * 24 * 3600_000;
const counted = new Map<string, { at: number; layers: DiscoveredLayer[] }>();

/**
 * Catalog layers with records inside a cell. A city's box is wider than the city, so each publisher is asked how many
 * records it has here; one that does not answer in time is kept (its tiles may still load).
 */
export async function usLayersFor(cell: BBox, rows: UsRow[] = US_ROWS): Promise<DiscoveredLayer[]> {
  const key = cell.join(',');
  const hit = counted.get(key);
  if (hit && Date.now() - hit.at < WEEK) return hit.layers;
  // The most local layers are asked first, at most MAX_ASKED, so a crowded metro area does not mean hundreds of requests.
  const span = (r: UsRow) => (r[8][2] - r[8][0]) * (r[8][3] - r[8][1]);
  const near = rows.filter((r) => r[8][0] < cell[2] && r[8][2] > cell[0] && r[8][1] < cell[3] && r[8][3] > cell[1]).sort((a, b) => Number(a[7] === 'p') - Number(b[7] === 'p') || span(a) - span(b)).slice(0, MAX_ASKED);
  let sure = true;
  const layers = (await Promise.all(near.map(async (r) => {
    const l = toLayer(r);
    try {
      if (isSocrata(l.url)) { const n = await socrataCount(l.url, cell); return n ? { ...l, countInCell: n } : null; }
      const q = new URLSearchParams({ where: whereOf(l.url, l.id), geometry: cell.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true', f: 'json' });
      const c = await fetchJson(`${l.url}/query?${q}`, {}, 100_000, 6000, 0) as { count?: number };
      if (typeof c.count === 'number') return c.count ? { ...l, countInCell: c.count } : null;
    } catch { /* counted as unknown below */ }
    sure = false;
    return l;
  }))).filter((l): l is DiscoveredLayer => !!l).sort((a, b) => b.countInCell - a.countInCell);
  // An incomplete answer is asked again in five minutes.
  if (counted.size > 2000) counted.clear();
  counted.set(key, { at: sure ? Date.now() : Date.now() - WEEK + 300_000, layers });
  return layers;
}

/** At most `max` layers, taking each utility's largest first so one utility never crowds out another. Lines (the mains)
 * get two places for each one a kind of structure gets. */
export function balanced(layers: DiscoveredLayer[], max: number): DiscoveredLayer[] {
  const groups = new Map<string, DiscoveredLayer[]>();
  for (const l of layers) { const k = `${l.geometry}:${l.layer}`; groups.set(k, [...(groups.get(k) ?? []), l]); }
  const lists = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, l]) => [...l]); // lines before points
  const out: DiscoveredLayer[] = [];
  while (out.length < max && lists.some((l) => l.length)) for (const l of lists) for (const x of l.splice(0, l[0]?.geometry === 'line' ? 2 : 1)) if (out.length < max) out.push(x);
  return out;
}
