import proj4 from 'proj4';
import { LAYER_BY_ID, isUtilityLayer } from './meta';
import { geometryPoints, haversine } from './geo';
import type { RawRecord } from './importers';
import type { Confidence, Geometry, GisFeature, LatLng, LayerId } from './types';

/** Coordinate systems offered when a file does not state its own. */
export const CRS_PRESETS: { id: string; label: string; def: string }[] = [
  { id: 'EPSG:4326', label: 'WGS 84 latitude/longitude (EPSG:4326)', def: 'EPSG:4326' },
  { id: 'EPSG:3857', label: 'Web Mercator (EPSG:3857)', def: 'EPSG:3857' },
  { id: 'EPSG:2278', label: 'NAD83 Texas South Central, US ft (EPSG:2278)', def: '+proj=lcc +lat_0=27.8333333333333 +lon_0=-99 +lat_1=30.2833333333333 +lat_2=28.3833333333333 +x_0=600000 +y_0=4000000 +datum=NAD83 +units=us-ft +no_defs' },
  { id: 'EPSG:2277', label: 'NAD83 Texas Central, US ft (EPSG:2277)', def: '+proj=lcc +lat_0=29.6666666666667 +lon_0=-100.333333333333 +lat_1=31.8833333333333 +lat_2=30.1166666666667 +x_0=700000 +y_0=3000000 +datum=NAD83 +units=us-ft +no_defs' },
  { id: 'EPSG:2276', label: 'NAD83 Texas North Central, US ft (EPSG:2276)', def: '+proj=lcc +lat_0=31.6666666666667 +lon_0=-98.5 +lat_1=33.9666666666667 +lat_2=32.1333333333333 +x_0=600000 +y_0=2000000 +datum=NAD83 +units=us-ft +no_defs' },
  { id: 'EPSG:2279', label: 'NAD83 Texas South, US ft (EPSG:2279)', def: '+proj=lcc +lat_0=25.6666666666667 +lon_0=-98.5 +lat_1=27.8333333333333 +lat_2=26.1666666666667 +x_0=300000 +y_0=5000000 +datum=NAD83 +units=us-ft +no_defs' },
  { id: 'EPSG:2275', label: 'NAD83 Texas North, US ft (EPSG:2275)', def: '+proj=lcc +lat_0=34 +lon_0=-101.5 +lat_1=36.1833333333333 +lat_2=34.65 +x_0=200000 +y_0=1000000 +datum=NAD83 +units=us-ft +no_defs' },
  ...[10, 11, 12, 13, 14, 15, 16, 17, 18, 19].map((z) => ({ id: `EPSG:269${z}`, label: `NAD83 UTM zone ${z}N, meters (EPSG:269${z})`, def: `+proj=utm +zone=${z} +datum=NAD83 +units=m +no_defs` })),
];

/** Resolves a CRS (EPSG code, proj4 string or WKT) to a converter into [lng, lat], or null when unknown. */
export function converter(crs: string | undefined): ((p: [number, number]) => [number, number]) | null {
  if (!crs) return null;
  const preset = CRS_PRESETS.find((p) => p.id === crs.trim().toUpperCase());
  if (crs === 'EPSG:4326' || /^GEOGCS\["(GCS_)?WGS[ _]?(19)?84"/i.test(crs.trim())) return (p) => p;
  try {
    const def = preset?.def ?? crs;
    const t = proj4(def, 'EPSG:4326');
    return (p) => t.forward(p) as [number, number];
  } catch { return null; }
}

export type RowStatus = 'ready' | 'warning' | 'duplicate' | 'error';
export interface ImportRow {
  key: string;
  sourceIndex: number;
  name: string;
  geometry?: Geometry;
  props: Record<string, string>;
  status: RowStatus;
  issues: string[];
  duplicateOf?: string;
}

export interface ImportOptions {
  layer: LayerId;
  nameField?: string;
  crs?: string;
  swapXY?: boolean;
  existing: GisFeature[];
}

const NAME_KEYS = /^(name|id|asset_?id|assetid|facility_?id|structure|label|pole_?(no|num|number|id)|tag|title)$/i;
export const guessNameField = (cols: string[]) => cols.find((c) => NAME_KEYS.test(c)) ?? cols.find((c) => /name|id$/i.test(c));

const okLatLng = (p: LatLng) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
const geoKey = (g: Geometry) => geometryPoints(g).map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join(';');

/** Whether the raw coordinates look projected (outside degree range) or swapped (US lat/lng reversed). */
export function inspectCoordinates(records: RawRecord[]): { projected: boolean; looksSwapped: boolean } {
  const pts = records.flatMap((r) => r.geom?.coords ?? []).slice(0, 2000);
  const looksSwapped = pts.length > 0 && pts.every(([x, y]) => x >= 15 && x <= 72 && y <= -60 && y >= -170);
  const projected = !looksSwapped && pts.some(([x, y]) => Math.abs(x) > 180 || Math.abs(y) > 90);
  return { projected, looksSwapped };
}

export function planImport(records: RawRecord[], o: ImportOptions): ImportRow[] {
  const def = LAYER_BY_ID[o.layer];
  const conv = converter(o.crs);
  const existingByName = new Map(o.existing.filter((f) => f.layer === o.layer).map((f) => [f.name.trim().toLowerCase(), f]));
  const existingGeo = new Map(o.existing.map((f) => [geoKey(f.geometry), f]));
  const seenNames = new Map<string, string>(); const seenGeo = new Map<string, string>();
  let auto = 0;
  return records.map((r, i): ImportRow => {
    const key = `r${i}`;
    const issues: string[] = [];
    // Each part of a multi-part source feature becomes its own named record, so parts never count as duplicates of each other.
    const fieldName = (o.nameField ? r.props[o.nameField] : undefined)?.trim();
    const rawName = fieldName && r.props.Part ? `${fieldName} (part ${r.props.Part})` : fieldName;
    const name = rawName || `${def.prefix}-IMP-${String(++auto).padStart(4, '0')}`;
    if (!rawName) issues.push('No name in the chosen field: a name was generated.');
    const base = { key, sourceIndex: r.index, name, props: r.props };
    if (!r.geom) return { ...base, status: 'error', issues: [r.issue ?? 'No geometry.'] };
    if (!conv) return { ...base, status: 'error', issues: ['The coordinate system is unknown. Choose it above.'] };
    let coords: LatLng[];
    try {
      coords = r.geom.coords.map((c) => { const [x, y] = o.swapXY ? [c[1], c[0]] : c; const [lng, lat] = conv([x, y]); return [lat, lng] as LatLng; });
    } catch { return { ...base, status: 'error', issues: ['Coordinates could not be converted.'] }; }
    if (!coords.length || !coords.every(okLatLng)) return { ...base, status: 'error', issues: ['Coordinates are outside the valid latitude/longitude range: the coordinate system is probably wrong.'] };
    // Remove consecutive duplicate vertices and a repeated closing vertex.
    coords = coords.filter((p, k) => k === 0 || p[0] !== coords[k - 1][0] || p[1] !== coords[k - 1][1]);
    let geometry: Geometry;
    if (r.geom.kind === 'point') geometry = { kind: 'point', at: coords[0] };
    else if (r.geom.kind === 'line') {
      if (coords.length < 2) return { ...base, status: 'error', issues: ['A line needs at least 2 distinct points.'] };
      geometry = { kind: 'line', path: coords };
    } else {
      if (coords.length > 1 && coords[0][0] === coords[coords.length - 1][0] && coords[0][1] === coords[coords.length - 1][1]) coords = coords.slice(0, -1);
      if (coords.length < 3) return { ...base, status: 'error', issues: ['An area needs at least 3 distinct points.'] };
      geometry = { kind: 'polygon', ring: coords };
    }
    const allowed = def.geometry === 'point' ? ['point'] : def.geometry === 'polygon' ? ['polygon'] : isUtilityLayer(o.layer) ? ['line', 'point'] : ['line'];
    if (!allowed.includes(geometry.kind)) return { ...base, geometry, status: 'error', issues: [`${def.label} take ${allowed.join(' or ')} geometry; this record is a ${geometry.kind}. Choose another layer or split the file.`] };
    if (geometry.kind === 'line' && geometry.path.some((p, k) => k > 0 && haversine(p, geometry.path[k - 1]) > 20_000)) issues.push('A segment is longer than 20 km: check the coordinates.');
    if (Object.keys(r.props).length === 0) issues.push('No attributes in the source record.');
    if (r.props['Import note']) issues.push(r.props['Import note']);
    if (r.props.Part) issues.push(`Multi-part source feature: imported as part ${r.props.Part}.`);
    const nk = name.toLowerCase(), gk = geoKey(geometry);
    const dup = (rawName && existingByName.get(nk)) || existingGeo.get(gk);
    if (dup) return { ...base, geometry, status: 'duplicate', issues: [...issues, dup.name.toLowerCase() === nk ? `An existing ${def.noun.toLowerCase()} is already named ${dup.name}.` : `Same geometry as existing record ${dup.name}.`], duplicateOf: dup.id };
    const inFile = (rawName && seenNames.get(nk)) || seenGeo.get(gk);
    if (inFile) return { ...base, geometry, status: 'duplicate', issues: [...issues, `Repeats an earlier record in this file (${inFile}).`] };
    if (rawName) seenNames.set(nk, `row ${r.index}`);
    seenGeo.set(gk, `row ${r.index}`);
    return { ...base, geometry, status: issues.length ? 'warning' : 'ready', issues };
  });
}

export interface ImportMeta { importId: string; source: string; confidence: Confidence; projectId?: string; constructionStatus?: GisFeature['constructionStatus']; documentedBy: string; at: string; evidenceMethod: string }

/** Builds new feature records (never updates existing ones). */
export function toFeatures(rows: ImportRow[], layer: LayerId, m: ImportMeta, includeDuplicates: Set<string>): Omit<GisFeature, 'id' | 'companyId' | 'history'>[] {
  const def = LAYER_BY_ID[layer];
  return rows.filter((r) => r.geometry && (r.status === 'ready' || r.status === 'warning' || (r.status === 'duplicate' && includeDuplicates.has(r.key)))).map((r) => ({
    projectId: m.projectId, layer, name: r.name, label: r.props.type || r.props.TYPE || r.props.description?.slice(0, 80) || def.noun,
    confidence: m.confidence, source: m.source, status: def.thirdParty ? 'Imported record' : 'Imported', constructionStatus: def.thirdParty ? undefined : m.constructionStatus,
    geometry: r.geometry!, details: Object.fromEntries(Object.entries(r.props).slice(0, 60).map(([k, v]) => [k.slice(0, 60), v.slice(0, 500)])),
    connectedTo: [], documents: [], thirdParty: def.thirdParty || undefined, importId: m.importId, createdAt: m.at,
    evidence: [{ id: `${m.importId}-${r.key}`, kind: 'documented' as const, at: m.at, by: m.documentedBy, method: m.evidenceMethod }],
  }));
}
