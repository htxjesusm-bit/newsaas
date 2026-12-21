import type { GisFeature } from './types';

/** A bore and a service inventory address are both water points. Neither locates a distribution pipe. */
export function waterPoint(f: Pick<GisFeature, 'layer' | 'name'> & Partial<GisFeature>): 'well' | 'inventory' | undefined {
  if (f.layer !== 'water' || f.geometry?.kind !== 'point') return;
  const noun = f.reference?.noun ?? f.name;
  if (/^Domestic water well\b/i.test(noun) || f.details?.['SynDWell ID'] || f.details?.['TWDB record ID']) return 'well';
  if (/service line \(inventory record\)|^Water service inventory\b/i.test(noun)) return 'inventory';
}

/** Depth of the bore below land surface. Never interpret it as cover on a water supply pipe. */
export function wellDepthFt(f: GisFeature): number | undefined {
  if (waterPoint(f) !== 'well') return;
  const raw = f.details?.['Well depth'] ?? '';
  const depth = Number(/^(\d+(?:\.\d+)?) ft$/.exec(raw)?.[1]);
  if (depth > 0 && depth <= 10_200) return depth;
}
