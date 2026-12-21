/** Temporary results from audit-us-snapshots.mts. Layer ids must still be in the registry. */
import fs from 'node:fs';
import { LAYER_INDEX } from '../api/_lib/gisRegistry.js';
import { hoodKindOf, HOOD_KINDS } from '../api/_lib/engine/neighborhoods.js';
import { gridKindOf } from '../api/_lib/usGrid.js';

export interface SnapshotCount {
  kind: number;
  areas: Record<string, number>;
  count: number;
  grid: string[];
  k: number;
}

export function snapshotCounts(dir: string) {
  const file = dir + '/snapshot-counts.json';
  const totals: Record<string, SnapshotCount> = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  return [...LAYER_INDEX.values()].flatMap((l) => {
    // Point snapshots are measured locally. The USGS lines are already in the street/land surveys.
    if (l.adapter !== 'snapshot' || l.geometry !== 'point') return [];
    const metric = totals[l.id];
    if (!metric || !(metric.count > 0)) throw Error('Run audit-us-snapshots.mts for this survey before publishing ' + l.id);
    const kind = HOOD_KINDS.indexOf(hoodKindOf(l.layer, l.noun)!);
    if (metric.kind !== kind || metric.k !== gridKindOf(l.layer, l.noun)) throw Error('Stale classification for ' + l.id);
    return [{ ...metric, id: l.id, bounds: l.coverage }];
  });
}

type StoredCell = [string, number, number, number, number];
/** Apply to a fresh read of the survey, never the saved work files. Preserve all street and line counts. */
export function addSnapshotPoints(
  hood: { id: string; at: [number, number]; u: StoredCell[] },
  why: Record<string, string>,
  snapshots: ReturnType<typeof snapshotCounts>,
) {
  for (const { areas, kind, bounds } of snapshots) {
    if (kind < 0) continue;
    const n = areas[hood.id] || 0;
    const cell = hood.u[kind];
    if (n) {
      cell[4] += n;
      if (cell[0] === '-' || cell[0] === '?') cell[0] = cell[0] === '?' ? 'o?' : 'o';
    }
    const old = why[hood.id];
    // A point can fill a gap without resolving a different publisher's outage.
    if (!old || old[kind] === 's') continue;
    const [lat, lng] = hood.at;
    const reaches = lng >= bounds[0] && lng <= bounds[2] && lat >= bounds[1] && lat <= bounds[3];
    const code = n ? '.' : reaches && old[kind] === 'n' ? 'h' : old[kind];
    why[hood.id] = old.slice(0, kind) + code + old.slice(kind + 1);
  }
}
