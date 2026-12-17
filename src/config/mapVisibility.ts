/**
 * Map layers drawn only when the map is close. Rendering only: the records stay loaded, searchable and analysed
 * (conflict checks, AI search, details) at every zoom; they are just not drawn until the map is this close.
 *
 * Water mains and storm sewers are dense city-wide networks that bury everything else at wider zooms, so they come in
 * two steps: the lines from the neighborhood (15.5: about 1:13,000), and their hydrants, valves, inlets and manholes
 * from the street (17: about 1:4,500, single lots readable). Points a company placed or imported itself (pins) are
 * never hidden this way: they stay on the map at every zoom, grouped into counted clusters when close together.
 * Change the zooms here, or set VITE_WATER_STORM_MIN_ZOOM (points) at build time.
 */
const fromEnv = Number(import.meta.env.VITE_WATER_STORM_MIN_ZOOM);
export const WATER_STORM_MIN_ZOOM = Number.isFinite(fromEnv) && fromEnv >= 10 && fromEnv <= 22 ? fromEnv : 17;
export const WATER_STORM_LINE_ZOOM = Math.min(15.5, WATER_STORM_MIN_ZOOM);

/** Map layer id → the zooms from which its lines and its points are drawn (2D, labels, network pictures and 3D pipes). */
const CLOSE_ZOOM_LAYERS: Readonly<Record<string, { line: number; point: number }>> = Object.fromEntries(['water', 'storm'].map((l) => [l, { line: WATER_STORM_LINE_ZOOM, point: WATER_STORM_MIN_ZOOM }]));

/** The zoom from which a layer's lines are drawn (0: always). */
export const drawMinZoom = (layer: string): number => CLOSE_ZOOM_LAYERS[layer]?.line ?? 0;

/** What is not drawn at this zoom, as a stable key ("water", "water points"), changing only when a threshold is crossed. */
export const hiddenLayersAt = (zoom: number): string[] => Object.entries(CLOSE_ZOOM_LAYERS).flatMap(([id, z]) => [...(zoom < z.line ? [id] : []), ...(zoom < z.point ? [`${id} points`] : [])]).sort();

/** What to draw when `hidden` is too dense for the zoom: lines and public records go, company pins stay. */
export const drawnFeatures = <T extends { layer: string; reference?: unknown; geometry: { kind: string } }>(features: T[], hidden: ReadonlySet<string>): T[] =>
  hidden.size ? features.filter((f) => { const point = f.geometry.kind === 'point'; return !hidden.has(point ? `${f.layer} points` : f.layer) || (point && !f.reference); }) : features;
