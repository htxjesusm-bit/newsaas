import { waterPoint } from './waterPoints';
import { statedPlacement } from './depth';
import { structureDepth, type StructureDepth } from './recordDepth';
import type { GisFeature, LayerId } from './types';
import { drawsAsPipe, LEAST_COVER_M, pipeDiameter, pipeVertical, type PipeVertical } from './vertical';

/**
 * Every utility in 3D. Underground lines are placed by vertical.ts; this adds what it leaves out, so nothing is missing
 * from the 3D map, and says plainly which heights are typical values and which placements no record states:
 *
 *   overhead   the record says aerial: drawn at a typical wire height, banded as an estimate
 *   unplaced   electric, telecom and other lines whose record states neither: drawn just under the surface so they are
 *              seen without floating over the map, and labeled as having no placement or depth on record
 *   surface    pipes their record calls exposed or above ground: drawn lying on the ground
 *   structures without a depth on record: a typical size for their kind, in a lighter color than recorded ones
 */
const FT = 0.3048;
/** Typical height of the lowest wires on a street pole: planning values, not clearances. */
const WIRE_FT: Partial<Record<LayerId, number>> = { electric: 30, telecom: 20, fiber_route: 20, aerial: 20 };
/** Line types that are utilities. Trenches, excavations and boundaries are work areas, and stay flat. */
const UTILITY_LINES = new Set<LayerId>(['fiber_route', 'aerial', 'conduit', 'duct_bank', 'bore_path', 'water', 'sewer', 'storm', 'gas', 'pipeline', 'electric', 'telecom', 'utility']);

/** Lines drawn by the 3D engine, and so not as flat lines in 3D. */
export const drawsIn3d = (f: GisFeature): boolean => drawsAsPipe(f) || (f.geometry.kind === 'line' && f.geometry.path.length >= 2 && UTILITY_LINES.has(f.layer));

/** Vertical placement of any utility line: below the ground where vertical.ts places it, else overhead or on the ground. */
export function lineVertical(f: GisFeature, points: GisFeature[] = []): PipeVertical | null {
  // A ditch, swale or lined channel is open to the sky: it lies on the ground, whatever its "depth" column says of its banks.
  if (f.layer === 'storm' && f.geometry.kind === 'line' && (/^open drainage channel/i.test(f.reference?.noun ?? '') || f.details?.['USGS feature type'] === 'Stormwater canal or ditch'))
    return { basis: 'surface', diameterM: 0.3, diameterStated: false, diameterNote: 'Drawn as a thin line; its width is in the record where stated', note: 'Open channel on record; drawn lying on the ground, not as a buried pipe', centerZ: (g) => g.map((z) => z + 0.15) };
  const nhd = f.details?.['USGS feature type'];
  if (f.geometry.kind === 'line' && f.layer === 'storm' && nhd && /elevated|at or near the surface|underwater/i.test(nhd)) {
    const d = pipeDiameter(f);
    if (/underwater/i.test(nhd)) return { basis: 'unplaced', diameterM: d.m, diameterStated: d.stated, diameterNote: d.note,
      note: 'Underwater on record. The route is shown just below the surface because its depth is unknown', centerZ: (g) => g.map((z) => z - LEAST_COVER_M - d.m / 2) };
    return { basis: 'surface', diameterM: d.m, diameterStated: d.stated, diameterNote: d.note,
      note: /elevated/i.test(nhd) ? 'Elevated on record. Height unavailable. The route is shown at the surface' : 'At or near the surface on record',
      centerZ: (g) => g.map((z) => z + d.m / 2) };
  }
  const under = pipeVertical(f, points);
  if (under || !drawsIn3d(f)) return under;
  const d = pipeDiameter(f), base = { diameterM: d.m, diameterStated: d.stated, diameterNote: d.note };
  const ft = WIRE_FT[f.layer];
  if (ft && (f.layer === 'aerial' || statedPlacement(f) === 'aerial'))
    return { ...base, basis: 'overhead', note: `Overhead on record; drawn at a typical ${ft} ft, the height is not on record`, centerZ: (g) => g.map((z) => z + ft * FT) };
  if (statedPlacement(f) === 'aerial')
    return { ...base, basis: 'surface', note: 'Above ground on record; drawn lying on the ground, its height is not on record', centerZ: (g) => g.map((z) => z + d.m / 2) };
  return { ...base, basis: 'unplaced', note: 'Depth unknown: the record gives no depth and does not say whether this line is underground or overhead. It is drawn just under the surface only so it can be seen', centerZ: (g) => g.map((z) => z - LEAST_COVER_M - d.m / 2) };
}

export interface Structure3d { m: number; up: boolean; estimated: boolean; note: string; basis: StructureDepth['basis'] | 'record_height' | 'estimated' | 'marker'; assumedUnit: boolean }
/** Typical sizes, feet: above the ground, or from the surface down. First match on the record's kind wins. */
const UP: [RegExp, number][] = [[/hydrant/i, 2.5], [/street ?light|light ?pole/i, 25], [/\bpoles?\b/i, 35], [/cabinet|pedestal|switch ?gear|transformer/i, 4]];
const DOWN: [RegExp, number][] = [[/hand ?hole|pull ?box|meter/i, 2], [/vault/i, 7], [/lift station|pump station/i, 12], [/clean ?out/i, 4]];
const BY_LAYER: Partial<Record<LayerId, { ft: number; up?: boolean }>> = { pole: { ft: 35, up: true }, cabinet: { ft: 4, up: true }, fdp: { ft: 4, up: true }, handhole: { ft: 2 }, vault: { ft: 7 }, splice_closure: { ft: 2 }, water: { ft: 4 }, sewer: { ft: 6 }, storm: { ft: 4 }, gas: { ft: 3 }, pipeline: { ft: 3 }, conduit: { ft: 2 }, duct_bank: { ft: 3 } };

/** A structure's body: to the depth its record states, else a typical size marked estimated; null when its kind says nothing. */
export function structure3d(f: GisFeature): Structure3d | null {
  if (f.geometry.kind !== 'point') return null;
  // USWTDB already reports metres. Model the tower to its hub without adding rotor radius.
  if (f.layer === 'electric' && f.details?.['USWTDB case ID']) {
    const hub = Number(f.details['Hub height (m)']);
    if (hub > 0 && hub <= 200) return { m: hub, up: true, estimated: false, basis: 'record_height', assumedUnit: false,
      note: `USWTDB hub height ${hub} m above ground. Blade reach is excluded.` };
  }
  if (f.layer === 'electric' && (f.details?.['USWTDB case ID'] || f.details?.['EIA plant code']))
    return { m: 0, up: false, estimated: true, basis: 'marker', assumedUnit: false, note: 'Surface location only. No structure height available.' };
  // FAA height is AGL, never an elevation above sea level or a burial depth.
  const height = Number(/^(\d+(?:\.\d+)?) ft$/.exec(f.details?.['Height above ground'] ?? '')?.[1]);
  if (f.details?.['FAA obstacle ID'] && height > 0 && height < 2000) {
    return { m: height * FT, up: true, estimated: false, basis: 'record_height', assumedUnit: false,
      note: `FAA height above ground ${height} ft, vertical tolerance ±${f.details['Vertical tolerance ±']}` };
  }
  const site = waterPoint(f);
  if (site) {
    const depth = structureDepth(f);
    if (depth) return { ...depth, up: false, estimated: false };
    return { m: 0, up: false, estimated: true, basis: 'marker', assumedUnit: false,
      note: site === 'well' ? 'Surface marker. No usable well depth on record.' : 'Service inventory location. Route and depth unavailable.' };
  }
  const kind = f.reference?.noun ?? f.name, aerial = statedPlacement(f) === 'aerial';
  // A permit or parcel says the property has a septic system, not where its tank and drain field lie.
  if (/^septic system \(property record\)$/i.test(kind))
    return { m: 0, up: false, estimated: true, basis: 'marker', assumedUnit: false, note: 'This property has a septic system on record. The places of its tank and drain field are not in this record.' };
  const up = UP.find(([re]) => re.test(kind));
  if (!up && !aerial && !BY_LAYER[f.layer]?.up) { const d = structureDepth(f); if (d) return { ...d, up: false, estimated: false }; }
  const typical = up ? { ft: up[1], up: true } : aerial && f.layer !== 'pole' ? null : (() => { const d = DOWN.find(([re]) => re.test(kind)); return d && !BY_LAYER[f.layer]?.up ? { ft: d[1], up: false } : BY_LAYER[f.layer] ?? null; })();
  if (/^(?:Combined sewer|Permitted stormwater|Permitted wastewater) outfall$/i.test(kind) || (!typical && UTILITY_LINES.has(f.layer) && f.reference)) {
    return { m: 0, up: false, estimated: true, basis: 'marker', assumedUnit: false, note: 'Surface marker. Depth and height unavailable.' };
  }
  if (!typical) return null;
  return { m: typical.ft * FT, up: !!typical.up, estimated: true, basis: 'estimated', assumedUnit: false, note: `typical ${typical.ft} ft ${typical.up ? 'tall' : 'deep'} for this kind, not on record` };
}
