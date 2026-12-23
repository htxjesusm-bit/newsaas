import { isCloseUp, SCALE_BAR_PX } from './mapScale';

/**
 * Utilities are drawn, and public records requested, only at street level: once the map's own scale bar reads 100 ft
 * (config/mapScale.ts). Farther out the map is the plain basemap. The rule is the ground scale, not a zoom number, so it
 * is the same street everywhere: about zoom 17.2 in Key West, 17.0 in Houston, 16.6 in Seattle and 15.6 in Utqiagvik.
 * 3D is offered from the same scale, so a utility visible in one mode is visible in the other.
 */
export const utilitiesVisible = isCloseUp;

/** Map style layers that hold utilities, structures, construction, field records and conflict markers. */
export const UTILITY_STYLE_LAYERS = [
  'poly-fill', 'poly-case', 'poly-line', 'line-hl', 'line-sel', 'line-sel2', 'line-casing', 'line-solid', 'line-dash', 'line-dot', 'line-dashdot', 'line-aerial',
  'line-util', 'line-hit', 'actual', 'structs', 'struct-pins', 'clusters', 'pins', 'line-label', 'warn',
] as const;
/** Georeferenced utility drawings follow the same rule; their layers are added later, one per drawing. */
export const isUtilityStyleLayer = (id: string) => (UTILITY_STYLE_LAYERS as readonly string[]).includes(id) || id.startsWith('dwg-');

/** A zoom close enough to show utilities at this latitude (half a level inside the threshold). */
export const streetZoom = (lat: number) => Math.log2((40075016.686 * Math.cos((lat * Math.PI) / 180) * SCALE_BAR_PX) / (512 * 60.96)) + 0.5;
