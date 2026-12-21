/**
 * Count the published point snapshots against the actual Census block-group outlines.
 *   TIGER_CACHE=WORK node --import tsx scripts/audit-us-snapshots.mts WORK
 * Pre-downloaded Census BG files are optional. The point count supplements the street survey, never
 * promotes a point to a main, and never increments a prior snapshot count when this is run again.
 */
import fs from 'node:fs';
import type { SnapshotCount } from './snapshotCounts.mjs';
import { blockGroups, within } from './censusAreas.mjs';
import { LAYER_INDEX } from '../api/_lib/gisRegistry.js';
import { gridKindOf } from '../api/_lib/usGrid.js';
import { hoodKindOf, HOOD_KINDS } from '../api/_lib/engine/neighborhoods.js';
import { FIPS } from '../api/_lib/usCoverage.js';
import { snapshotPages, snapshotTile, snapshotInfo } from '../api/_lib/usSnapshots.js';
import { normalizeArcGIS, tileBBox } from '../api/_lib/gisFetch.js';
import { originOf, toFeature, type CatalogSource } from '../src/core/gis/reference';
import { lineVertical, structure3d } from '../src/core/gis/stand3d';

const dir = process.argv[2];
const report: Record<string, SnapshotCount> = {};
for (const l of LAYER_INDEX.values()) {
  if (l.adapter !== 'snapshot') continue;
  const { count } = await snapshotInfo(l.id);
  const origin = originOf(l.source as unknown as CatalogSource, l.id);
  const kind = HOOD_KINDS.indexOf(hoodKindOf(l.layer, l.noun)!);
  const grid = new Map<string, number[]>(), tiles = new Map<number, number>();
  const ids = new Set<string>(), b = l.coverage;
  let n = 0, pages = 0, depths = 0, markers = 0;
  for await (const { z, x, y } of snapshotPages(l.id)) {
    const bbox = tileBBox(z, x, y);
    const { features, fetchedAt } = await snapshotTile(l.id, z, x, y, bbox);
    const normalized = normalizeArcGIS(l, features, {}, bbox);
    if (!normalized.length || normalized.length !== features.length) throw Error(`Bad page ${l.id} ${z}/${x}/${y}`);
    pages++;
    for (const r of normalized) {
      const f = toFeature(r, origin, fetchedAt);
      if (r.g.t === 'l') {
        const v = lineVertical(f);
        if (!v?.note || !r.g.c.every(([lng, lat]) => Math.abs(lng) <= 180 && Math.abs(lat) <= 85)) throw Error(r.id);
        ids.add(r.id);
        continue;
      }
      const [lng, lat] = r.g.c, body = structure3d(f);
      if (!body || !(lng >= b[0] && lat >= b[1] && lng < b[2] && lat < b[3])) throw Error(r.id);
      if (body.basis === 'record_depth') depths++;
      if (body.basis === 'marker') markers++;
      const key = Math.floor(lng * 10) + ',' + Math.floor(lat * 10);
      const coords = grid.get(key) ?? [];
      coords.push(lng, lat);
      grid.set(key, coords);
      const scale = 2 ** l.tileZoom;
      const tile = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * scale) * scale + Math.floor((lng + 180) / 360 * scale);
      tiles.set(tile, (tiles.get(tile) ?? 0) + 1);
      n++;
    }
  }
  if (l.geometry === 'line') n = ids.size;
  let maxTile = 0;
  for (const size of tiles.values()) maxTile = Math.max(maxTile, size);
  console.log(l.id, { n, pages, depths, markers, maxTile, squares: grid.size });
  if (n !== count || maxTile > 4000) throw Error('Some records were lost or the tile size needs changing');
  if (l.geometry !== 'point') continue;
  if (kind < 0) {
    report[l.id] = { kind, areas: {}, count, k: gridKindOf(l.layer, l.noun), grid: [...grid.keys()] };
    continue;
  }
  const areas: Record<string, number> = {};
  let matched = 0;
  for (const st of Object.keys(FIPS).sort()) {
    const by = await blockGroups(st);
    let total = 0;
    for (const groups of by.values()) for (const area of groups) {
      const [w, s, e, n] = area.b;
      let found = 0;
      for (let x = Math.floor(Math.max(w, b[0]) * 10); x <= Math.floor(Math.min(e, b[2]) * 10); x++)
        for (let y = Math.floor(Math.max(s, b[1]) * 10); y <= Math.floor(Math.min(n, b[3]) * 10); y++) {
          const xy = grid.get(x + ',' + y);
          if (!xy) continue;
          for (let i = 0; i < xy.length; i += 2) if (within(xy[i], xy[i + 1], area)) found++;
        }
      if (found) { areas[area.id] = found; total += found; }
    }
    matched += total;
    console.log(st, FIPS[st], total, 'records in land areas');
  }
  if (matched > count) throw Error('A point counted more than once');
  console.log(l.id, Object.keys(areas).length, 'areas with points,', count - matched, 'outside the measured land areas');
  report[l.id] = { kind, areas, count, k: gridKindOf(l.layer, l.noun), grid: [...grid.keys()] };
}
fs.writeFileSync(dir + '/snapshot-counts.json', JSON.stringify(report));
