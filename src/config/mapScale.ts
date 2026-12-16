/**
 * When the map is close enough for 3D. Decided from the ground scale, not a zoom number: the same zoom shows twice as
 * much ground at the equator as at 60° north. The measure is the map's own scale bar (at most SCALE_BAR_PX wide):
 * 3D is offered once that width covers 200 ft (61 m) or less, which is when the bar reads 100 ft and 50 m.
 */
export const SCALE_BAR_PX = 120;
const ENTER_M = 60.96;
/** A little farther out than ENTER_M, so a view resting on the threshold does not flicker between 2D and 3D. */
const LEAVE_M = 67;

/** Ground meters per screen pixel at the map center (MapLibre's 512 px tiles). */
export const metersPerPixel = (lat: number, zoom: number) => (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);

/** Whether the view is close enough for 3D; `was` is the answer for the previous view. */
export const isCloseUp = (lat: number, zoom: number, was = false) => metersPerPixel(lat, zoom) * SCALE_BAR_PX <= (was ? LEAVE_M : ENTER_M);
