/**
 * The real area of a layer, for the source scan.
 *
 * Many city tables hold a few records typed in wrong or never placed: they sit at 0,0 or across the world and stretch
 * the area of a city's network over several continents. The list refuses anything wider than a state, so until
 * 2026-12-23 one such point kept a whole network off the map (Laredo's sewer manholes, Missoula's, Odessa's valves).
 */
export type Area = [number, number, number, number];
/** Degrees. A layer wider than this belongs to no single agency's network, unless it stays inside one of the wider states. */
export const STATE_WIDE = 12;
/** Alaska, Montana and Texas are wider themselves. Until 2026-12-23 their own statewide layers were turned away for it. */
const WIDER: Area[] = [[-180, 51, -129.9, 71.6], [-116.3, 44.2, -103.7, 49.2], [-106.8, 25.7, -93.4, 36.7]];
export const tooWide = (e: Area) => (e[2] - e[0] > STATE_WIDE || e[3] - e[1] > STATE_WIDE)
  && !WIDER.some((w) => e[0] >= w[0] && e[1] >= w[1] && e[2] <= w[2] && e[3] <= w[3]);
/** Half the width of the boxes tried around the records: a city or county, a region, a state. */
const BOXES = [1, 3, 5.9];
/** Share of the records a box has to hold. The rest are strays: they stay in the publisher's table and out of the area. */
const MOST = 0.9;

export async function areaOfRecords({ url, count, stated, sample, get }: {
  url: string; count: number;
  /** What the server says, or null where it says nothing usable. */
  stated: Area | null;
  /** Positions of a few records, read already. */
  sample: number[][];
  get: (url: string) => Promise<Record<string, any>>; // publisher JSON, checked field by field
}): Promise<Area | null> {
  if (stated && !tooWide(stated)) return stated;
  const middle = (axis: number) => sample.map((p) => p[axis]).sort((a, b) => a - b)[Math.floor(sample.length / 2)];
  const x = middle(0), y = middle(1);
  if (!sample.length || !(count > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return stated;
  for (const r of BOXES) {
    const box: Area = [x - r, y - r, x + r, y + r];
    const ask = (what: Record<string, string>) => get(`${url}/query?${new URLSearchParams({
      where: '1=1', geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outSR: '4326', f: 'json', ...what })}`).catch(() => null);
    if (!(Number((await ask({ returnCountOnly: 'true' }))?.count) >= count * MOST)) continue;
    const e = (await ask({ returnExtentOnly: 'true' }))?.extent;
    if (!e || ![e.xmin, e.ymin, e.xmax, e.ymax].every(Number.isFinite)) return stated;
    // A line drawn from the city to 0,0 crosses the box and still reports its full length.
    return [Math.max(e.xmin, box[0]), Math.max(e.ymin, box[1]), Math.min(e.xmax, box[2]), Math.min(e.ymax, box[3])];
  }
  return stated;
}
