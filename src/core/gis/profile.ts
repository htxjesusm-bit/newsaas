import { crossings, geometryPoints, pathLengthM, proximity, stationOf } from './geo';
import { isUtilityLayer } from './meta';
import type { DepthPoint, GisFeature } from './types';

/**
 * Bore / trench profile along a line: only depths that are on file. Nothing is interpolated beyond the recorded
 * stations and nothing is invented for records without depth: they are listed with "depth unknown".
 */
export interface ProfileCrossing {
  feature: GisFeature;
  stationM: number;
  /** Depth of the crossing record at that point, when recorded. */
  depthM?: number;
  depthSource?: string;
  /** Vertical separation from the profile, only when both depths are on file at that station. */
  separationM?: number;
  /** Profile depth at that station, when it can be read between two recorded stations. */
  profileDepthM?: number;
  crosses: boolean;
  offsetM: number;
}

export interface Profile {
  lengthM: number;
  points: DepthPoint[];
  crossings: ProfileCrossing[];
  /** Fraction of the line covered by recorded depth stations (first to last). */
  coverage: number;
}

/** Depth at a station by linear interpolation between recorded stations; undefined outside them. */
export function depthAt(points: DepthPoint[], stationM: number): number | undefined {
  const p = [...points].sort((a, b) => a.stationM - b.stationM);
  if (!p.length || stationM < p[0].stationM || stationM > p[p.length - 1].stationM) return undefined;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1];
    if (stationM >= a.stationM && stationM <= b.stationM) {
      const t = b.stationM === a.stationM ? 0 : (stationM - a.stationM) / (b.stationM - a.stationM);
      return a.depthM + t * (b.depthM - a.depthM);
    }
  }
  return p[p.length - 1].stationM === stationM ? p[p.length - 1].depthM : undefined;
}

/** Depth of another record at a plan-view point: its point depth, or its own profile at the nearest station. */
function recordDepth(f: GisFeature, at: [number, number]): { depthM?: number; source?: string } {
  if (typeof f.depthM === 'number') return { depthM: f.depthM, source: f.depthSource ?? 'record' };
  if (f.geometry.kind === 'line' && f.depthProfile?.length) {
    const d = depthAt(f.depthProfile, stationOf(f.geometry.path, at).stationM);
    if (typeof d === 'number') return { depthM: d, source: 'profile' };
  }
  const ev = (f.evidence ?? []).filter((e) => typeof e.depthM === 'number');
  if (ev.length) return { depthM: ev[ev.length - 1].depthM, source: `evidence: ${ev[ev.length - 1].method}` };
  return {};
}

export function buildProfile(line: GisFeature, all: GisFeature[], nearM = 3): Profile | null {
  if (line.geometry.kind !== 'line') return null;
  const path = line.geometry.path;
  const lengthM = pathLengthM(path);
  const points = [...(line.depthProfile ?? [])].sort((a, b) => a.stationM - b.stationM);
  const out: ProfileCrossing[] = [];
  for (const f of all) {
    if (f.id === line.id || f.layer === 'boundary' || f.layer === 'excavation') continue;
    if (!isUtilityLayer(f.layer) && !['conduit', 'duct_bank', 'fiber_route', 'bore_path', 'trench', 'handhole', 'vault'].includes(f.layer)) continue;
    const pts = geometryPoints(f.geometry);
    const xs = f.geometry.kind === 'line' ? crossings(path, pts) : [];
    const hits: { at: [number, number]; crosses: boolean; offsetM: number }[] = xs.map((at) => ({ at, crosses: true, offsetM: 0 }));
    if (!hits.length) {
      const { distanceM } = proximity(path, pts);
      if (distanceM > nearM) continue;
      const closest = pts.reduce((b, p) => (stationOf(path, p).offsetM < stationOf(path, b).offsetM ? p : b), pts[0]);
      hits.push({ at: closest, crosses: false, offsetM: distanceM });
    }
    for (const h of hits) {
      const stationM = stationOf(path, h.at).stationM;
      const rd = recordDepth(f, h.at);
      const profileDepthM = depthAt(points, stationM);
      out.push({
        feature: f, stationM, depthM: rd.depthM, depthSource: rd.source, crosses: h.crosses, offsetM: h.offsetM, profileDepthM,
        separationM: typeof rd.depthM === 'number' && typeof profileDepthM === 'number' ? Math.abs(profileDepthM - rd.depthM) : undefined,
      });
    }
  }
  const coverage = points.length >= 2 && lengthM > 0 ? Math.min(1, (points[points.length - 1].stationM - points[0].stationM) / lengthM) : 0;
  return { lengthM, points, crossings: out.sort((a, b) => a.stationM - b.stationM), coverage };
}
