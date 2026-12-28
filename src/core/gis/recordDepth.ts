import { waterPoint, wellDepthFt } from './waterPoints.js';
import type { GisFeature } from './types';

/**
 * Reads depths and elevations from the field names public agencies actually use (about 1,900 utility layers were
 * sampled on 2026-12-17: UPSTREAMINVERT, US_INV, INVERT_IN, UPDEPTH, DSMH_RIM_EL, MHDEPTH, RIM_TO_INVERT ...).
 *
 * Nothing is computed here that the record does not state. Units: most agencies name none. Of 372 agencies' manhole
 * layers whose unlabelled rim elevation was compared with the USGS ground elevation at the same spot, 361 agreed in
 * feet and none in meters, so a value without a unit is read as feet and marked `assumed`, which the map says.
 * A depth without a unit that could as well be inches (36, 48) is not used at all.
 */
export type VerticalKind = 'invert' | 'rim' | 'crown' | 'depth' | 'cover' | 'center_depth' | 'invert_depth' | 'crown_depth';
export interface VerticalField { key: string; raw: string; kind: VerticalKind; end: 'up' | 'down' | null; m: number; assumed: boolean; navd88: boolean; old: boolean }

const FT = 0.3048;
const UNITS: [RegExp, number][] = [[/^(feet|foot|ft|')$/i, FT], [/^(inch(es)?|in|")$/i, 0.0254], [/^(met(er|re)s?|m)$/i, 1], [/^(centimet(er|re)s?|cm)$/i, 0.01], [/^(millimet(er|re)s?|mm)$/i, 0.001]];
const VALUE = /^\s*(-?\d+(?:\.\d+)?)\s*(feet|foot|ft|'|inch(?:es)?|in|"|met(?:er|re)s?|m|cm|mm)?\.?\s*$/i;
/** Fields about the structure or the record, not its height. */
const NOT_VERTICAL = /SOURCE|SRC|DATE|YEAR|TYPE|UNIT|METHOD|COND|MATE?R?I?A?L?$|DIRECTION|\dDIR$|SLOPE|SIZE|DIA|SHAPE|STATUS|NUMBER|COUNT|POS$|OWNER|INVEST|INVENT|QA$|QUAL|ACCUR|OLD$|PLAN|WEIR|SUMP|SED|FLOWDEPTH|WATERDEPTH|WATERLEVEL|SURCHARGE|LATERAL|TAP|DROP|LINER|COVERAGE|LOCK|THICK|CUTDEPTH|OVERFLOW|GROUNDWAT|CONTOUR|DEM|LIDAR|SURFACECOVER|GROUNDCOVER|HOLES|BOLT|DIFF|CHIMNEY|BARREL|PERIM|PRIMA|TRIM|^OLD|MODEL|CAPDEPTH|VELOC|CHANNEL|[CL]OF\d?|HEADWALL|DEBRIS|CURB|BENCH|CONNECTION|COST|NUMOF|^NUM|RIMNUM|ACC$|BASE$|DIST$|CONF|RIMTOG|HEIGHT|INOUT|SZ|CTLN|CRWN|(INVERT|INV)\d?(DI|SI|MA|SL|PI|PUBPRI|MD)$|(^P|PIPE|IN|OUT)\d+DEPTH|DEPTH[NSEW]$|^[NSEW]DEPTH/;

const unitOfKey = (key: string): number | null => {
  const t = key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-]+/g, ' ');
  if (/\b(feet|foot|ft)\b/i.test(t)) return FT;
  if (/inch/i.test(t) || /\(in\b/i.test(key) || /depth.*\bin\s*$/i.test(t)) return 0.0254;
  if (/\bmet(er|re)s?\b|\(m\b/i.test(t) || /\bm\s*$/.test(t)) return 1;
  return null;
};

function kindOf(s: string, point: boolean): VerticalKind | null {
  const depth = /DEPTH|DEP$|MEASUREDOWN/.test(s);
  if (/INVDEPTH/.test(s) || (/INV|BOTTOM/.test(s) && depth)) return 'invert_depth';
  if (/CROWN|SOFFIT/.test(s)) return depth ? 'crown_depth' : 'crown';
  if (/CENTERLINE|CENTRELINE|^CL|CL$/.test(s)) return depth ? 'center_depth' : null;
  if (/COV(ER)?ELE?V|RIM|GROUNDELE|GRNDELE|SURFACEELE|SURFELE|M(AN)?H(OLE)?ELE|TOPELE|LIDELE|GRATEELE/.test(s)) return depth ? 'depth' : 'rim';
  if (/INV|FLOWELE|FLOWLINEELE|^FLELE|BOTTO?MELE/.test(s)) return 'invert';
  if (/COVER|BURY|BURIED/.test(s)) return point && depth ? 'depth' : 'cover';
  if (depth) return 'depth';
  // "Upstream elevation" on a pipe is its invert (the Esri utility model, used by most agencies).
  if (!point && /ELE?V/.test(s) && endOf(s)) return 'invert';
  return null;
}
/** Which end of the pipe a field is about, from what is left of its name without the words for height. */
function endOf(s: string): 'up' | 'down' | null {
  const rest = s.replace(/INVERT|INVR?T|INVER|INV|RIM|DEPTH|ELEVATION|ELEVAT\w?|ELE?V|EL$|MANHOLE|STRUCTURE|PIPE|MAIN|MH|\d+|FEET|FT$|RECORD|NEW$/g, '');
  const up = /UPSTR|UPST|UPPER|FROM|START|STRT|BEGIN|INLET|HIGH/.test(rest) || /^(\w{0,7}(UPS?|US|FRM|BEG)O?|FR|IN|INFLUENT)$/.test(rest);
  const down = /DOWN|DNST|DWNST|LOWE?R?|OUTLET|STOP/.test(rest) || /^(\w{0,7}(DWN?|DN|DS|STP|DOW)O?|TO|OUT|END|EFFLUENT|OUTFLOW)$/.test(rest);
  return up === down ? null : up ? 'up' : 'down';
}

/** One attribute as a height or depth, or null when it is neither, has no usable number, or its unit is doubtful. */
export function readVertical(key: string, raw: string, opts: { point: boolean; maxBareDepthFt: number }): VerticalField | null {
  if (/water ?depth/i.test(key)) return null;
  let s = key.replace(/\([^)]*\)/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  // "Rim to invert" and "depth to crown" are depths, whatever else the words contain.
  s = s.replace(/RIM(TO|_)?INV(ERT)?/, 'INVDEPTH').replace(/DEPTH(FROMRIM)?TO(INV(ERT)?|BOTTOM)/, 'INVDEPTH').replace(/DEPTHTO(CROWN|TOP)/, 'CROWNDEPTH');
  if (!/INV|RIM|DEPTH|DEP$|ELE?V|COVER|BURY|CROWN/.test(s) || NOT_VERTICAL.test(s)) return null;
  const v = VALUE.exec(raw.replace(/,/g, ''));
  if (!v) return null;
  const n = Number(v[1]);
  if (!Number.isFinite(n) || n === 0 || /^-?9{3,}$/.test(String(Math.trunc(n))) || Math.abs(n) > 20_000) return null; // 0, -999, 9999: "not recorded"
  const kind = kindOf(s, opts.point);
  if (!kind) return null;
  const isDepth = /depth|cover/.test(kind);
  const stated = (v[2] ? UNITS.find(([re]) => re.test(v[2]))?.[1] : undefined) ?? unitOfKey(key);
  if (!stated && isDepth && Math.abs(n) > opts.maxBareDepthFt) return null;
  // No elevation is recorded in inches: "INVERT_IN" is the invert coming in.
  const unit = stated && !(stated === 0.0254 && !isDepth) ? stated : null;
  return { key, raw, kind, end: isDepth && /depth_?in$/i.test(key) ? null : endOf(s), m: n * (unit ?? FT), assumed: !unit, navd88: /navd\s*_?-?\s*(19)?88|88$/i.test(`${key} ${raw}`), old: /29$/.test(s) };
}

const stem = (key: string) => key.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/INVERT|INVRT|INVT|INV|ELEVATION|ELEV|ELV/g, '');
/**
 * Some agencies write the invert as the distance measured down from the rim, and the elevation beside it (Snohomish
 * County WA: GRATE_ELEV 117.969, POT_INVRT 7.467, POT_ELEV 110.502). The record's own sum shows which it is.
 */
function isMeasureDown(x: VerticalField, all: VerticalField[], d: Record<string, unknown>): boolean {
  const n = parseFloat(x.raw), name = stem(x.key);
  const beside = Object.entries(d).filter(([k]) => k !== x.key && /ELE?V/i.test(k) && !/INV|DEPTH/i.test(k) && stem(k) === name).map(([, v]) => parseFloat(String(v)));
  return all.some((r) => r.kind === 'rim' && beside.some((e) => Math.abs(parseFloat(r.raw) - e - n) < 0.02));
}

/** Largest depth without a unit still read as feet. Beyond it the number may be inches. */
const bareLimit = (f: GisFeature) => (f.layer === 'sewer' ? 30 : f.layer === 'storm' ? 20 : 12);

const cache = new WeakMap<object, VerticalField[]>();
/** Every height and depth the record states (kept per record: the 3D view asks often). */
export function verticalFields(f: GisFeature): VerticalField[] {
  const d = f.details ?? {};
  const hit = cache.get(d);
  if (hit) return hit;
  const opts = { point: f.geometry.kind === 'point', maxBareDepthFt: bareLimit(f) };
  const all = Object.entries(d).flatMap(([k, v]) => (typeof v === 'string' ? readVertical(k, v, opts) ?? [] : []));
  // Where a record gives a height in the old datum (1929) as well as the current one, only the current one counts.
  const current = all.filter((x) => !x.old || !all.some((y) => !y.old && y.kind === x.kind && y.end === x.end));
  const out = current.map((x) => (x.kind === 'invert' && isMeasureDown(x, current, d) ? { ...x, kind: 'invert_depth' as const } : x));
  cache.set(d, out);
  return out;
}

export const UNIT_NOTE = 'no unit on record; read as feet, the unit of nearly all U.S. agencies';

export interface StructureDepth { m: number; note: string; basis: 'measured' | 'rim_invert' | 'record_depth'; assumedUnit: boolean }
/** How deep a structure (manhole, inlet, valve) goes, when its own record states it; null otherwise (never estimated). */
export function structureDepth(f: GisFeature): StructureDepth | null {
  if (f.geometry.kind !== 'point') return null;
  if (typeof f.depthM === 'number') return f.depthM > 0 && f.depthM < 60 ? { m: f.depthM, note: f.depthSource ?? 'recorded', basis: 'measured', assumedUnit: false } : null;
  if (waterPoint(f)) {
    const ft = wellDepthFt(f);
    return ft ? { m: ft * FT, note: 'reported well depth below the ground', basis: 'record_depth', assumedUnit: false } : null;
  }
  const v = verticalFields(f);
  const ok = (m: number) => m > 0.15 && m < 40;
  const note = (xs: VerticalField[]) => xs.map((x) => `${x.key}: ${x.raw}`).join(', ') + (xs.some((x) => x.assumed) ? ` (${UNIT_NOTE})` : '');
  const rim = v.find((x) => x.kind === 'rim');
  const inv = v.filter((x) => x.kind === 'invert').sort((a, b) => a.m - b.m)[0];
  // Very deep only because the invert is a small number: it may be a distance down, not an elevation. Not used.
  const doubtful = !!rim && !!inv && inv.assumed && rim.m - inv.m > 12 && Math.abs(inv.m) < 30 * FT;
  if (rim && inv && !doubtful && rim.assumed === inv.assumed && ok(rim.m - inv.m)) return { m: rim.m - inv.m, note: `rim minus lowest invert (${note([rim, inv])})`, basis: 'rim_invert', assumedUnit: rim.assumed };
  const d = v.filter((x) => x.kind === 'invert_depth').sort((a, b) => Math.abs(b.m) - Math.abs(a.m))[0] ?? v.find((x) => x.kind === 'depth');
  return d && ok(Math.abs(d.m)) ? { m: Math.abs(d.m), note: note([d]), basis: 'record_depth', assumedUnit: d.assumed } : null;
}
