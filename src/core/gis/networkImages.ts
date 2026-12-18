/**
 * Zoomed-out network images: for public layers whose publisher runs an ArcGIS map service, the service draws the
 * whole network as map tiles in Ractify's layer colors, so water, sewer and storm networks stay visible at city
 * scale. They are pictures of the publisher's records (not clickable, no attributes, not verification of anything);
 * from the layer's overview zoom up, the records themselves load and the images step aside.
 */
import { LAYER_BY_ID } from './meta';
import type { BBox, Catalog } from './reference';
import type { LayerId } from './types';

/** Images are drawn from this zoom (a metro area) up to the zoom where records load. */
export const NETWORK_IMAGE_MIN_ZOOM = 9;
/** Nationwide catalog layers: drawn from this zoom up to where their simplified lines load. */
export const CATALOG_IMAGE_MIN_ZOOM = 10;
export const CATALOG_IMAGE_MAX_ZOOM = 14;
/** Most nationwide images drawn at once (the most local first), so a crowded metro area stays fast. */
export const MAX_CATALOG_IMAGES = 24;
/** [catalog layer id, map service, layer index, utility, extent, records, title, publisher, zoom from which the publisher draws it] (usImages.data.ts). */
/** Like Houston's images, the network's mains: service lines, laterals and private lines only from street level. */
const NOT_MAINS = /lateral|service|private|abandon|retired|proposed|on hold|cured in place|not sj/i;
export type UsImageRow = [string, string, number, string, [number, number, number, number], number, string, string, number];

export interface NetworkImage {
  id: string; sourceId: string; layer: LayerId; title: string; shows: string; provider: string;
  tiles: string; minZoom: number; maxZoom: number; coverage: BBox;
}

const rgb = (hex: string): [number, number, number, number] => {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 255];
};

/** Outline under each line, as on the map's own records: white under dark colors, dark under light ones, so a brown
 * sewer or a dark blue water main stays visible on satellite imagery. */
export function outlineFor(hex: string): [number, number, number, number] {
  const [r, g, b] = rgb(hex).map((v) => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? [24, 24, 27, 120] : [255, 255, 255, 120];
}

/**
 * ArcGIS export tile template: the service's own records, restyled to one color with an outline (dynamic layers;
 * the first entry is drawn on top, so the colored lines come first and their outlines after), 512 px at 2x.
 */
export function imageTiles(service: string, ids: number[], color: string, width: number): string {
  const line = (id: number, c: number[], w: number, of = id) => ({ id, source: { type: 'mapLayer', mapLayerId: of }, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSLS', style: 'esriSLSSolid', color: c, width: w } } } });
  const dyn = [...ids.map((id) => line(id, rgb(color), width)), ...ids.map((id) => line(100_000 + id, outlineFor(color), Math.round((width + 1.2) * 10) / 10, id))];
  return `${service}/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&dpi=192&format=png32&transparent=true&dynamicLayers=${encodeURIComponent(JSON.stringify(dyn))}&f=image`;
}

/**
 * The images to draw: public data on, the source not hidden, the map layer on, and no record filters active
 * (an image cannot be filtered, so it is left out rather than shown unfiltered).
 */
export function networkImages(catalog: Catalog | null, o: { enabled: boolean; hiddenSources: Set<string>; layersOn: Set<string>; filtered: boolean; color?: (layer: LayerId) => string }): NetworkImage[] {
  if (!catalog || !o.enabled || o.filtered) return [];
  const out: NetworkImage[] = [];
  for (const s of catalog.sources) {
    if (o.hiddenSources.has(s.id)) continue;
    for (const l of s.layers) {
      const im = l.overviewImage;
      if (!im || !o.layersOn.has(l.layer) || !im.service.startsWith('https://')) continue;
      const color = o.color?.(l.layer) ?? LAYER_BY_ID[l.layer]?.color ?? '#9ca3af';
      out.push({ id: l.id, sourceId: s.id, layer: l.layer, title: l.title, shows: im.shows, provider: s.provider, tiles: imageTiles(im.service, im.ids, color, im.width), minZoom: NETWORK_IMAGE_MIN_ZOOM, maxZoom: l.overviewZoom ?? l.minZoom, coverage: l.coverage });
    }
  }
  return out;
}

/**
 * The same zoomed-out images for nationwide catalog line layers in view, wherever the publisher's map service can
 * redraw its lines in Ractify's colors (checked by scripts/check-us-images.mts). Pictures only, like Houston's: the
 * records load, clickable, from zoom 14.
 */
export function catalogImages(rows: UsImageRow[] | null, view: { bounds: BBox; zoom: number } | null, o: { enabled: boolean; hiddenSources: Set<string>; layersOn: Set<string>; filtered: boolean; color?: (layer: LayerId) => string; drawFrom?: (layer: string) => number }): NetworkImage[] {
  if (!rows || !view || !o.enabled || o.filtered || view.zoom < CATALOG_IMAGE_MIN_ZOOM - 0.5 || view.zoom >= CATALOG_IMAGE_MAX_ZOOM) return [];
  const [w, s, e, n] = view.bounds;
  // Local networks before statewide ones, then the largest network first (a city's mains before its subsets).
  const statewide = (r: UsImageRow) => Number((r[4][2] - r[4][0]) * (r[4][3] - r[4][1]) > 4);
  return rows
    .filter((r) => r[4][0] < e && r[4][2] > w && r[4][1] < n && r[4][3] > s && o.layersOn.has(r[3]) && !o.hiddenSources.has(`disc:${r[0]}`) && (o.drawFrom?.(r[3]) ?? 0) < CATALOG_IMAGE_MAX_ZOOM && !NOT_MAINS.test(r[6]) && view.zoom >= r[8] - 0.5)
    .sort((a, b) => statewide(a) - statewide(b) || b[5] - a[5])
    .slice(0, MAX_CATALOG_IMAGES)
    .map((r) => {
      const layer = r[3] as LayerId, color = o.color?.(layer) ?? LAYER_BY_ID[layer]?.color ?? '#9ca3af';
      return { id: `img:${r[0]}`, sourceId: `disc:${r[0]}`, layer, title: r[6], shows: `${r[6]} as published`, provider: r[7], tiles: imageTiles(r[1], [r[2]], color, 1.1), minZoom: Math.max(CATALOG_IMAGE_MIN_ZOOM, r[8]), maxZoom: CATALOG_IMAGE_MAX_ZOOM, coverage: r[4] };
    });
}
