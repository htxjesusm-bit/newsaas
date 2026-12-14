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

export interface NetworkImage {
  id: string; sourceId: string; layer: LayerId; title: string; shows: string; provider: string;
  tiles: string; minZoom: number; maxZoom: number; coverage: BBox;
}

const rgb = (hex: string): [number, number, number, number] => {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 255];
};

/** ArcGIS export tile template: the service's own records, restyled to one color (dynamic layers), 512 px at 2x. */
export function imageTiles(service: string, ids: number[], color: string, width: number): string {
  const dyn = ids.map((id) => ({ id, source: { type: 'mapLayer', mapLayerId: id }, drawingInfo: { renderer: { type: 'simple', symbol: { type: 'esriSLS', style: 'esriSLSSolid', color: rgb(color), width } } } }));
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
