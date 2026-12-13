import proj4 from 'proj4';
import { LAYER_BY_ID, isUtilityLayer } from './meta';
import { geometryPoints, haversine } from './geo';
import type { RawRecord } from './importers';
import type { CollectionMethod, Confidence, Geometry, GisFeature, LatLng, LayerId } from './types';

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

export type RowStatus = 'ready' | 'warning' | 'duplicate' | 'error' | 'skipped';
export interface ImportRow {
  key: string;
  sourceIndex: number;
  /** Asset type this row will be created as. */
  layer: LayerId;
  name: string;
  /** Depth to top from the mapped depth field, meters. */
  depthM?: number;
  owner?: string;
  geometry?: Geometry;
  props: Record<string, string>;
  status: RowStatus;
  issues: string[];
  duplicateOf?: string;
}

export interface ImportOptions {
  /** Asset type for every row, or the fallback when typeField is used. */
  layer: LayerId;
  /** Assign the type per row from this attribute through typeMap (values not in the map are skipped). */
  typeField?: string;
  typeMap?: Record<string, LayerId | 'skip'>;
  nameField?: string;
  depthField?: string;
  depthUnit?: 'ft' | 'm';
  ownerField?: string;
  crs?: string;
  swapXY?: boolean;
  existing: GisFeature[];
}

const TYPE_KEYS = /^(type|asset_?type|feature_?type|feat_?type|layer|source_?layer|class|category|fcode|kind|subtype|structure_?type|facility_?type|folder)$/i;
/** A column that probably says what each record is (asset type, layer, KML folder, shapefile name). */
export const guessTypeField = (cols: string[]) => cols.find((c) => TYPE_KEYS.test(c));

const TYPE_WORDS: [RegExp, LayerId][] = [
  [/duct\s*bank/i, 'duct_bank'], [/aerial|strand|overlash/i, 'aerial'], [/conduit|innerduct|\bduct\b|pipe(?!line)/i, 'conduit'],
  [/\bbore|hdd|directional/i, 'bore_path'], [/trench|microtrench|plow/i, 'trench'],
  [/hand\s*hole|\bhh\b|pull\s*box|\bpb\b/i, 'handhole'], [/vault|man\s*hole|\bmh\b/i, 'vault'], [/\bpole/i, 'pole'],
  [/cabinet|pedestal|\bped\b|\bcab\b|\bfdh\b/i, 'cabinet'], [/splice|closure|\bsc\b/i, 'splice_closure'],
  [/\bfdp\b|terminal|\bnap\b|\bmst\b|distribution\s*point/i, 'fdp'],
  [/crude|petroleum|\bhgl\b|\bngl\b|products? pipeline|hazardous liquid/i, 'pipeline'], [/gas|natural\s*gas|pipeline/i, 'gas'], [/storm|drain|culvert|inlet/i, 'storm'], [/water|\bwtr\b|potable/i, 'water'], [/sewer|sanitary|\bsan\b|wastewater/i, 'sewer'],
  [/electric|power|\belec\b|primary|secondary|transmission/i, 'electric'], [/telecom|telephone|\btel\b|catv|cable\s*tv|copper/i, 'telecom'],
  [/fiber|fibre|\bfo\b|\bfoc\b|cable|route|span/i, 'fiber_route'],
];
/** Suggests an asset type for an attribute value ("HH", "Hand Hole", "2in conduit"…) that fits the geometry, or undefined. */
export function suggestLayer(value: string, geom?: 'point' | 'line' | 'polygon'): LayerId | undefined {
  const fits = (l: LayerId) => !geom || LAYER_BY_ID[l].geometry === geom || (geom === 'point' && isUtilityLayer(l));
  for (const [re, l] of TYPE_WORDS) if (re.test(value) && fits(l)) return l;
  if (geom === 'polygon') return /excavat|pit|dig/i.test(value) ? 'excavation' : /boundar|area|zone|project/i.test(value) ? 'boundary' : undefined;
  return undefined;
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
  const conv = converter(o.crs);
  const existingByName = new Map(o.existing.map((f) => [`${f.layer}|${f.name.trim().toLowerCase()}`, f]));
  const existingGeo = new Map(o.existing.map((f) => [geoKey(f.geometry), f]));
  const seenNames = new Map<string, string>(); const seenGeo = new Map<string, string>();
  const auto: Partial<Record<LayerId, number>> = {};
  return records.map((r, i): ImportRow => {
    const key = `r${i}`;
    const issues: string[] = [];
    let layer = o.layer;
    // Each part of a multi-part source feature becomes its own named record, so parts never count as duplicates of each other.
    const fieldName = (o.nameField ? r.props[o.nameField] : undefined)?.trim();
    if (o.typeField) {
      const v = (r.props[o.typeField] ?? '').trim();
      const mapped = o.typeMap?.[v];
      if (!mapped || mapped === 'skip') return { key, sourceIndex: r.index, layer, name: fieldName || v || `row ${r.index}`, props: r.props, status: 'skipped', issues: [v ? `Type "${v}" is set to not import.` : `No value in ${o.typeField}.`] };
      layer = mapped;
    }
    const def = LAYER_BY_ID[layer];
    const rawName = fieldName && r.props.Part ? `${fieldName} (part ${r.props.Part})` : fieldName;
    const name = rawName || `${def.prefix}-IMP-${String((auto[layer] = (auto[layer] ?? 0) + 1)).padStart(4, '0')}`;
    if (!rawName) issues.push('No name in the chosen field: a name was generated.');
    const base: Pick<ImportRow, 'key' | 'sourceIndex' | 'layer' | 'name' | 'props' | 'depthM' | 'owner'> = { key, sourceIndex: r.index, layer, name, props: r.props };
    if (o.depthField) {
      const raw = (r.props[o.depthField] ?? '').trim();
      // Only a plain number, optionally with its unit ("3.5", "3.5 ft", "1.1m"); text such as "about 4" is not guessed at.
      const mm = raw.match(/^([0-9]*\.?[0-9]+)\s*(ft|feet|foot|'|m|meters?|metres?)?$/i);
      const n = mm ? Number(mm[1]) : NaN;
      const unit = mm?.[2] ? (/^m/i.test(mm[2]) ? 'm' : 'ft') : o.depthUnit;
      if (raw && Number.isFinite(n) && n < 200) base.depthM = unit === 'm' ? n : n / 3.280839895;
      else if (raw) issues.push(`Depth "${raw}" is not a number: not imported.`);
    }
    if (o.ownerField && r.props[o.ownerField]?.trim()) base.owner = r.props[o.ownerField].trim().slice(0, 120);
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
    const nk = `${layer}|${name.toLowerCase()}`, gk = geoKey(geometry);
    const dup = (rawName && existingByName.get(nk)) || existingGeo.get(gk);
    if (dup) return { ...base, geometry, status: 'duplicate', issues: [...issues, `${dup.layer}|${dup.name.toLowerCase()}` === nk ? `An existing ${def.noun.toLowerCase()} is already named ${dup.name}.` : `Same geometry as existing record ${dup.name}.`], duplicateOf: dup.id };
    const inFile = (rawName && seenNames.get(nk)) || seenGeo.get(gk);
    if (inFile) return { ...base, geometry, status: 'duplicate', issues: [...issues, `Repeats an earlier record in this file (${inFile}).`] };
    if (rawName) seenNames.set(nk, `row ${r.index}`);
    seenGeo.set(gk, `row ${r.index}`);
    return { ...base, geometry, status: issues.length ? 'warning' : 'ready', issues };
  });
}

export interface ImportMeta {
  importId: string; source: string; confidence: Confidence; projectId?: string; constructionStatus?: GisFeature['constructionStatus'];
  documentedBy: string; at: string; evidenceMethod: string;
  collectionMethod?: CollectionMethod; dataDate?: string; attribution?: string;
}

/** Methods that only show where something was planned or traced, not where it was recorded as built. */
const WEAK_METHODS: CollectionMethod[] = ['design', 'digitized', 'other'];
export const isImportable = (r: ImportRow, includeDuplicates: Set<string>) => !!r.geometry && (r.status === 'ready' || r.status === 'warning' || (r.status === 'duplicate' && includeDuplicates.has(r.key)));

/** Builds new feature records (never updates existing ones). Each keeps its source, collection method and evidence; none is verified. */
export function toFeatures(rows: ImportRow[], m: ImportMeta, includeDuplicates: Set<string>): Omit<GisFeature, 'id' | 'companyId' | 'history'>[] {
  return rows.filter((r) => isImportable(r, includeDuplicates)).map((r) => {
    const def = LAYER_BY_ID[r.layer];
    const typeText = r.props.type || r.props.TYPE || r.props.description?.slice(0, 80);
    return {
      projectId: m.projectId, layer: r.layer, name: r.name, label: def.thirdParty && r.owner ? `${r.owner} ${def.noun.toLowerCase()}` : typeText || def.noun,
      confidence: m.confidence, source: m.source, status: def.thirdParty ? 'Imported record' : 'Imported', constructionStatus: def.thirdParty ? undefined : m.constructionStatus,
      geometry: r.geometry!, details: { ...Object.fromEntries(Object.entries(r.props).slice(0, 60).map(([k, v]) => [k.slice(0, 60), v.slice(0, 500)])), ...(r.owner ? { Owner: r.owner } : {}) },
      connectedTo: [], documents: [], thirdParty: def.thirdParty || undefined, importId: m.importId, createdAt: m.at,
      collectionMethod: m.collectionMethod, dataDate: m.dataDate || undefined, attribution: m.attribution || undefined,
      ...(typeof r.depthM === 'number' ? { depthM: Math.round(r.depthM * 1000) / 1000, depthSource: 'record' as const } : {}),
      evidence: [{ id: `${m.importId}-${r.key}`, kind: m.collectionMethod && WEAK_METHODS.includes(m.collectionMethod) ? 'inferred' as const : 'documented' as const, at: m.at, by: m.documentedBy, method: m.evidenceMethod, ...(typeof r.depthM === 'number' ? { depthM: r.depthM } : {}) }],
    };
  });
}
