import { waterPoint, wellDepthFt } from './waterPoints.js';
import type { GisFeature, LayerId } from './types';

/**
 * Depth of underground assets for display (asset panel, 3D view).
 *
 * A recorded depth is the feature's own `depthM` (depth to top, entered or imported, with its source) or its depth
 * profile. Where neither exists, a typical cover depth for the asset type is shown, always labelled "estimated".
 * Estimates are computed here at display time and never written to the record, so conflict checks and quality
 * scoring (which ask "is a depth on file?") keep treating the asset as having no depth.
 */
export const FT_PER_M = 3.280839895;

/** Typical depth to top of asset, feet: a planning assumption, not a measurement. Overhead-capable types need a
 * stated underground placement before a depth is assumed. */
export const TYPICAL_DEPTH_FT: Partial<Record<LayerId, { ft: number; needsUnderground?: boolean }>> = {
  water: { ft: 4 },
  gas: { ft: 3 },
  pipeline: { ft: 3 },
  sewer: { ft: 6 },
  storm: { ft: 4 },
  fiber_route: { ft: 2 },
  conduit: { ft: 2 },
  duct_bank: { ft: 3 },
  bore_path: { ft: 4 },
  telecom: { ft: 2, needsUnderground: true },
  electric: { ft: 3, needsUnderground: true },
};

export interface AssetDepth { ft: number; kind: 'recorded' | 'profile' | 'estimated'; note: string }

const UNDERGROUND_TEXT = /\b(underground|buried|direct.?bur\w*|ug|conduit|duct|bore\w*)\b/i;
const AERIAL_TEXT = /\b(aerial|overhead|pole|above.?ground|exposed)\b|^\s*oh\s*$/i;

/** Whether the feature is placed underground, as far as its own data says. */
export function statedPlacement(f: GisFeature): 'underground' | 'aerial' | undefined {
  const fp = f.reference?.fiber?.place;
  if (fp === 'underground' || fp === 'submarine') return 'underground';
  if (fp === 'aerial') return 'aerial';
  for (const [k, v] of Object.entries(f.details ?? {})) {
    if (!/placement|aerial|underground|install|type|construction/i.test(k)) continue;
    if (AERIAL_TEXT.test(v) && !UNDERGROUND_TEXT.test(v)) return 'aerial';
    if (UNDERGROUND_TEXT.test(v)) return 'underground';
  }
  // The layer the publisher keeps the record in ("Underground electric line") states it when the record itself does not.
  const noun = f.reference?.noun ?? '';
  if (/\b(overhead|aerial|above.?ground|open drainage)\b/i.test(noun)) return 'aerial';
  if (/\b(underground|conduit)\b/i.test(noun)) return 'underground';
  return undefined;
}

export function depthOf(f: GisFeature): AssetDepth | null {
  if (typeof f.depthM === 'number') return { ft: f.depthM * FT_PER_M, kind: 'recorded', note: f.depthSource ? `recorded (${f.depthSource})` : 'recorded' };
  if (f.depthProfile?.length) {
    const avg = f.depthProfile.reduce((s, p) => s + p.depthM, 0) / f.depthProfile.length;
    return { ft: avg * FT_PER_M, kind: 'profile', note: `average of ${f.depthProfile.length} profile station${f.depthProfile.length === 1 ? '' : 's'}` };
  }
  if (waterPoint(f)) {
    const ft = wellDepthFt(f);
    return ft ? { ft, kind: 'recorded', note: 'reported well depth below the ground' } : null;
  }
  if (f.geometry?.kind === 'point' && (f.details?.['FAA obstacle ID'] || /^(?:Combined sewer|Permitted stormwater|Permitted wastewater) outfall$/i.test(f.reference?.noun ?? f.name))) return null;
  if (f.layer === 'storm' && /elevated|at or near the surface|underwater|canal or ditch/i.test(f.details?.['USGS feature type'] ?? '')) return null;
  const t = TYPICAL_DEPTH_FT[f.layer];
  if (!t) return null;
  // Under the sea, land cover depths do not apply.
  if (/\b(offshore|submarine)\b/i.test(f.reference?.noun ?? '')) return null;
  const place = statedPlacement(f);
  if (place === 'aerial') return null;
  if (t.needsUnderground && place !== 'underground') return null;
  return { ft: t.ft, kind: 'estimated', note: `estimated: typical depth for this asset type; no depth on file` };
}
