/**
 * Read published lines for the offline surveys from the same pages served to the map.
 * A route can occur in many map tiles. Each survey square gets it once, and only its
 * midpoint square counts it. Its full path remains available for street comparisons.
 */
import { tileBBox } from '../api/_lib/gisFetch.js';
import { LAYER_INDEX } from '../api/_lib/gisRegistry.js';
import { snapshotInfo, snapshotPages, snapshotTile } from '../api/_lib/usSnapshots.js';

type Line = { geometry: { paths: number[][][] } };
const releases = new Map<string, Promise<Map<string, Line[]>>>();
export const localLine = (id: string) => {
  const l = LAYER_INDEX.get(id);
  return l?.adapter === 'snapshot' && l.geometry === 'line';
};

async function load(id: string) {
  const seen = new Set<unknown>(), grid = new Map<string, Line[]>();
  for await (const { z, x, y } of snapshotPages(id)) {
    const { features } = await snapshotTile(id, z, x, y, tileBBox(z, x, y));
    for (const { attributes: a, geometry } of features) {
      if (!('paths' in geometry) || a.OBJECTID == null) throw Error('Invalid line in ' + id);
      if (seen.has(a.OBJECTID)) continue;
      seen.add(a.OBJECTID);
      const squares = new Set<string>();
      const mark = (x: number, y: number) => squares.add(Math.floor(x * 10) + ',' + Math.floor(y * 10));
      for (const path of geometry.paths) {
        for (let i = 1; i < path.length; i++) {
          const [ax, ay] = path[i - 1], [bx, by] = path[i];
          mark(ax, ay); mark(bx, by);
          // A straight segment remains in the same square between successive grid crossings.
          const cuts = [0, 1];
          for (const [a, b] of [[ax, bx], [ay, by]]) {
            for (let k = Math.floor(Math.min(a, b) * 10) + 1; k < Math.max(a, b) * 10; k++)
              cuts.push((k / 10 - a) / (b - a));
          }
          cuts.sort((a, b) => a - b);
          for (let j = 1; j < cuts.length; j++) {
            const t = (cuts[j - 1] + cuts[j]) / 2;
            mark(ax + (bx - ax) * t, ay + (by - ay) * t);
          }
        }
      }
      const line = { geometry };
      for (const s of squares) (grid.get(s) ?? grid.set(s, []).get(s)!).push(line);
    }
  }
  if (seen.size !== (await snapshotInfo(id)).count) throw Error('Incomplete line release for ' + id);
  return grid;
}

export function snapshotLines(id: string) {
  if (!localLine(id)) throw Error('Unknown local line layer ' + id);
  if (!releases.has(id)) releases.set(id, load(id));
  return releases.get(id)!;
}
