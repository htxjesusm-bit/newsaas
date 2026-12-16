/**
 * Map layers shown only at close street-level zoom. Rendering only: the records stay loaded, searchable and
 * analysed (conflict checks, AI search, details) at every zoom; they are just not drawn until the map is this close.
 *
 * Water mains and storm sewers (with their hydrants, valves, inlets and manholes) are dense city-wide networks that
 * bury everything else at wider zooms. Points a company placed or imported itself (pins) are never hidden this way:
 * they stay on the map at every zoom, grouped into counted clusters when they are close together. Change the zoom here, or set VITE_WATER_STORM_MIN_ZOOM at build time.
 * Zoom 17 is about 1:4,500: a few blocks across, individual streets and lots readable.
 */
const fromEnv = Number(import.meta.env.VITE_WATER_STORM_MIN_ZOOM);
export const WATER_STORM_MIN_ZOOM = Number.isFinite(fromEnv) && fromEnv >= 10 && fromEnv <= 22 ? fromEnv : 17;

/** Map layer id → the zoom from which it is drawn (2D lines, points, labels, network pictures and 3D pipes). */
export const CLOSE_ZOOM_LAYERS: Readonly<Record<string, number>> = { water: WATER_STORM_MIN_ZOOM, storm: WATER_STORM_MIN_ZOOM };

/** The zoom from which a layer is drawn (0: always). */
export const drawMinZoom = (layer: string): number => CLOSE_ZOOM_LAYERS[layer] ?? 0;

/** Close-zoom layers not drawn at this zoom, as a stable key (changes only when a threshold is crossed). */
export const hiddenLayersAt = (zoom: number): string[] => Object.entries(CLOSE_ZOOM_LAYERS).filter(([, z]) => zoom < z).map(([id]) => id).sort();

/** What to draw when `hidden` layers are too dense for the zoom: their lines and public records go, company pins stay. */
export const drawnFeatures = <T extends { layer: string; reference?: unknown; geometry: { kind: string } }>(features: T[], hidden: ReadonlySet<string>): T[] =>
  hidden.size ? features.filter((f) => !hidden.has(f.layer) || (!f.reference && f.geometry.kind === 'point')) : features;
