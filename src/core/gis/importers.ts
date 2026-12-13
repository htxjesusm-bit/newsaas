import { strFromU8, unzipSync } from 'fflate';
import { GpkgError, readGeoPackage } from './gpkg';
import { CRS_PRESETS } from './importPlan';

/**
 * File parsers for map imports. Every parser returns ALL records it finds, including ones it cannot use
 * (with a reason), so the review step can show them: nothing is dropped silently.
 * Coordinates are kept as [x, y] (x = longitude or easting) in the file's own coordinate system.
 */
export type RawGeom = { kind: 'point'; coords: [number, number][] } | { kind: 'line'; coords: [number, number][] } | { kind: 'polygon'; coords: [number, number][] };
export interface RawRecord { index: number; props: Record<string, string>; geom: RawGeom | null; issue?: string; z?: number }
export interface ParseResult {
  format: 'GeoJSON' | 'KML' | 'KMZ' | 'CSV' | 'Shapefile' | 'GPX' | 'GeoPackage';
  records: RawRecord[];
  /** proj4 definition or EPSG code of the source coordinates, when the file states it. */
  crs?: string;
  crsLabel?: string;
  warnings: string[];
}

export class ImportError extends Error {}

const str = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const flatProps = (o: unknown): Record<string, string> => Object.fromEntries(Object.entries((o && typeof o === 'object' ? o : {}) as Record<string, unknown>).map(([k, v]) => [k, str(v)]).filter(([, v]) => v !== ''));

// ---------------------------------------------------------------- GeoJSON

type GJGeom = { type: string; coordinates?: unknown; geometries?: GJGeom[] };
const xy = (c: unknown): [number, number] => { const a = c as number[]; return [Number(a?.[0]), Number(a?.[1])]; };

/** Splits any GeoJSON geometry into single parts. Holes are reported, not dropped silently. */
function splitGeom(g: GJGeom | null | undefined, notes: string[]): RawGeom[] {
  if (!g) return [];
  const c = g.coordinates as unknown[];
  switch (g.type) {
    case 'Point': return [{ kind: 'point', coords: [xy(c)] }];
    case 'MultiPoint': return (c ?? []).map((p) => ({ kind: 'point' as const, coords: [xy(p)] }));
    case 'LineString': return [{ kind: 'line', coords: (c ?? []).map(xy) }];
    case 'MultiLineString': return (c ?? []).map((l) => ({ kind: 'line' as const, coords: (l as unknown[]).map(xy) }));
    case 'Polygon': if ((c ?? []).length > 1) notes.push(`${c.length - 1} inner ring(s) (holes) were not imported`); return c?.length ? [{ kind: 'polygon', coords: (c[0] as unknown[]).map(xy) }] : [];
    case 'MultiPolygon': return (c ?? []).flatMap((poly) => { const r = poly as unknown[]; if (r.length > 1) notes.push(`${r.length - 1} inner ring(s) (holes) were not imported`); return r.length ? [{ kind: 'polygon' as const, coords: (r[0] as unknown[]).map(xy) }] : []; });
    case 'GeometryCollection': return (g.geometries ?? []).flatMap((x) => splitGeom(x, notes));
    default: throw new ImportError(`Unsupported geometry type "${g.type}"`);
  }
}

/** Expands one source feature into records; multi-part geometry becomes one record per part, numbered. */
function expand(index: number, props: Record<string, string>, geoms: RawGeom[], notes: string[], out: RawRecord[]) {
  if (geoms.length === 0) { out.push({ index, props, geom: null, issue: 'The feature has no geometry.' }); return; }
  geoms.forEach((geom, i) => out.push({ index, props: geoms.length > 1 ? { ...props, Part: `${i + 1} of ${geoms.length}` } : props, geom }));
  if (notes.length) out[out.length - 1].props['Import note'] = notes.join('; ');
}

const EPSG_IN_NAME = /EPSG:{1,2}(\d{4,6})/i;

export function parseGeoJSON(text: string): ParseResult {
  let j: { type?: string; features?: { geometry: GJGeom | null; properties?: unknown }[]; crs?: { properties?: { name?: string } } } & GJGeom;
  try { j = JSON.parse(text); } catch { throw new ImportError('The file is not valid JSON.'); }
  const feats = j.type === 'FeatureCollection' ? j.features ?? [] : j.type === 'Feature' ? [j as unknown as { geometry: GJGeom; properties?: unknown }] : j.type ? [{ geometry: j, properties: {} }] : [];
  if (!feats.length && j.type !== 'FeatureCollection') throw new ImportError('No GeoJSON features found.');
  const out: RawRecord[] = [];
  feats.forEach((f, i) => {
    const notes: string[] = [];
    try { expand(i + 1, flatProps(f.properties), splitGeom(f.geometry, notes), notes, out); }
    catch (e) { out.push({ index: i + 1, props: flatProps(f.properties), geom: null, issue: (e as Error).message }); }
  });
  const crsName = j.crs?.properties?.name;
  const code = crsName?.match(EPSG_IN_NAME)?.[1];
  return { format: 'GeoJSON', records: out, crs: crsName && !/CRS84|4326/.test(crsName) ? (code ? `EPSG:${code}` : crsName) : 'EPSG:4326', crsLabel: crsName ?? 'WGS 84 (GeoJSON standard)', warnings: [] };
}

// ---------------------------------------------------------------- KML / KMZ

function kmlCoords(text: string | null | undefined): [number, number][] {
  return (text ?? '').trim().split(/\s+/).filter(Boolean).map((t) => { const [x, y] = t.split(',').map(Number); return [x, y] as [number, number]; });
}

export function parseKML(text: string, format: 'KML' | 'KMZ' = 'KML'): ParseResult {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new ImportError('The KML file could not be read (invalid XML).');
  const marks = [...doc.getElementsByTagName('Placemark')];
  const out: RawRecord[] = [];
  const child = (el: Element, tag: string) => [...el.children].find((c) => c.localName === tag);
  marks.forEach((pm, i) => {
    const props: Record<string, string> = {};
    const name = child(pm, 'name')?.textContent?.trim(); if (name) props.name = name;
    const desc = child(pm, 'description')?.textContent?.trim(); if (desc) props.description = desc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1000);
    for (const d of [...pm.getElementsByTagName('Data')]) { const v = d.getElementsByTagName('value')[0]?.textContent?.trim(); if (v) props[d.getAttribute('name') ?? 'field'] = v; }
    for (const d of [...pm.getElementsByTagName('SimpleData')]) { const v = d.textContent?.trim(); if (v) props[d.getAttribute('name') ?? 'field'] = v; }
    const folder = pm.parentElement && pm.parentElement.localName === 'Folder' ? child(pm.parentElement, 'name')?.textContent?.trim() : undefined;
    if (folder) props.folder = folder;
    const geoms: RawGeom[] = []; const notes: string[] = [];
    for (const p of [...pm.getElementsByTagName('Point')]) geoms.push({ kind: 'point', coords: kmlCoords(p.getElementsByTagName('coordinates')[0]?.textContent).slice(0, 1) });
    for (const l of [...pm.getElementsByTagName('LineString')]) geoms.push({ kind: 'line', coords: kmlCoords(l.getElementsByTagName('coordinates')[0]?.textContent) });
    for (const g of [...pm.getElementsByTagName('Polygon')]) {
      const outer = g.getElementsByTagName('outerBoundaryIs')[0];
      geoms.push({ kind: 'polygon', coords: kmlCoords(outer?.getElementsByTagName('coordinates')[0]?.textContent) });
      const holes = g.getElementsByTagName('innerBoundaryIs').length; if (holes) notes.push(`${holes} inner ring(s) (holes) were not imported`);
    }
    if (pm.getElementsByTagName('gx:Track').length || pm.getElementsByTagName('Model').length) notes.push('Tracks and 3D models are not supported');
    expand(i + 1, props, geoms, notes, out);
  });
  return { format, records: out, crs: 'EPSG:4326', crsLabel: 'WGS 84 (KML standard)', warnings: marks.length ? [] : ['No placemarks found in the file.'] };
}

export function parseKMZ(bytes: Uint8Array): ParseResult {
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes); } catch { throw new ImportError('The KMZ file could not be unzipped.'); }
  const kml = Object.keys(files).find((n) => /(^|\/)doc\.kml$/i.test(n)) ?? Object.keys(files).find((n) => /\.kml$/i.test(n));
  if (!kml) throw new ImportError('No KML document inside the KMZ file.');
  return parseKML(strFromU8(files[kml]), 'KMZ');
}

// ---------------------------------------------------------------- CSV

export function parseCSVRows(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  const delim = (text.split(/\r?\n/, 1)[0].match(/;/g)?.length ?? 0) > (text.split(/\r?\n/, 1)[0].match(/,/g)?.length ?? 0) ? ';' : text.split(/\r?\n/, 1)[0].includes('\t') && !text.split(/\r?\n/, 1)[0].includes(',') ? '\t' : ',';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const LAT = /^(lat|latitude|y_?wgs84|point_y)$/i, LNG = /^(lon|long|lng|longitude|x_?wgs84|point_x)$/i;
const NORTH = /^(y|northing|north)$/i, EAST = /^(x|easting|east)$/i, WKT = /^(wkt|geometry|geom|the_geom|shape)$/i;

export function parseWKT(w: string): RawGeom | null {
  const m = w.trim().match(/^(POINT|LINESTRING|POLYGON)\s*(Z|M|ZM)?\s*\((.*)\)$/is);
  if (!m) return null;
  const pairs = (s: string) => s.replace(/[()]/g, ' ').split(',').map((p) => { const [x, y] = p.trim().split(/\s+/).map(Number); return [x, y] as [number, number]; });
  const kind = m[1].toUpperCase();
  if (kind === 'POINT') return { kind: 'point', coords: pairs(m[3]).slice(0, 1) };
  if (kind === 'LINESTRING') return { kind: 'line', coords: pairs(m[3]) };
  return { kind: 'polygon', coords: pairs(m[3].split(/\)\s*,\s*\(/)[0]) };
}

export function parseCSV(text: string): ParseResult & { columns: string[]; projected: boolean } {
  const rows = parseCSVRows(text.replace(/^﻿/, ''));
  if (rows.length < 2) throw new ImportError('The CSV file needs a header row and at least one data row.');
  const head = rows[0].map((h) => h.trim());
  const iw = head.findIndex((h) => WKT.test(h));
  let iy = head.findIndex((h) => LAT.test(h)), ix = head.findIndex((h) => LNG.test(h));
  let projected = false;
  if ((iy < 0 || ix < 0) && iw < 0) { iy = head.findIndex((h) => NORTH.test(h)); ix = head.findIndex((h) => EAST.test(h)); projected = iy >= 0 && ix >= 0; }
  if ((iy < 0 || ix < 0) && iw < 0) throw new ImportError(`No coordinate columns found. Name them latitude and longitude (or lat/lon), x/y or easting/northing, or provide a WKT column. Columns found: ${head.join(', ')}.`);
  const out: RawRecord[] = rows.slice(1).map((r, i) => {
    const props: Record<string, string> = {};
    head.forEach((h, j) => { if (j !== iy && j !== ix && j !== iw && r[j]?.trim()) props[h || `column ${j + 1}`] = r[j].trim(); });
    if (iw >= 0 && r[iw]?.trim()) {
      const g = parseWKT(r[iw]);
      return g ? { index: i + 2, props, geom: g } : { index: i + 2, props, geom: null, issue: 'The WKT geometry could not be read (POINT, LINESTRING and POLYGON are supported).' };
    }
    const y = Number(String(r[iy] ?? '').trim()), x = Number(String(r[ix] ?? '').trim());
    if (!String(r[iy] ?? '').trim() || !String(r[ix] ?? '').trim() || !Number.isFinite(x) || !Number.isFinite(y)) return { index: i + 2, props, geom: null, issue: 'Missing or non-numeric coordinates.' };
    return { index: i + 2, props, geom: { kind: 'point', coords: [[x, y]] } };
  });
  return { format: 'CSV', records: out, crs: projected ? undefined : 'EPSG:4326', crsLabel: projected ? 'Projected coordinates (choose the coordinate system)' : 'Latitude / longitude (WGS 84 assumed)', warnings: [], columns: head, projected };
}

// ---------------------------------------------------------------- Shapefile

function parseDBF(buf: ArrayBuffer, encoding = 'windows-1252'): { rows: Record<string, string>[]; deleted: number } {
  const v = new DataView(buf);
  const n = v.getUint32(4, true), headerLen = v.getUint16(8, true), recLen = v.getUint16(10, true);
  const dec = new TextDecoder(encoding);
  const fields: { name: string; len: number }[] = [];
  for (let off = 32; off < headerLen - 1 && v.getUint8(off) !== 0x0d; off += 32) {
    fields.push({ name: dec.decode(new Uint8Array(buf, off, 11)).replace(/\0.*$/s, '').trim(), len: v.getUint8(off + 16) });
  }
  const rows: Record<string, string>[] = []; let deleted = 0;
  for (let i = 0; i < n; i++) {
    const base = headerLen + i * recLen;
    if (base + recLen > buf.byteLength) break;
    if (v.getUint8(base) === 0x2a) { deleted++; rows.push({ __deleted: '1' }); continue; }
    let off = base + 1; const r: Record<string, string> = {};
    for (const f of fields) { const s = dec.decode(new Uint8Array(buf, off, f.len)).trim(); if (s) r[f.name] = s; off += f.len; }
    rows.push(r);
  }
  return { rows, deleted };
}

function parseSHP(buf: ArrayBuffer): { geoms: (RawGeom[] | null)[]; zs: (number | undefined)[]; type: number } {
  const v = new DataView(buf);
  if (v.getInt32(0, false) !== 9994) throw new ImportError('The .shp file is not a valid shapefile.');
  const type = v.getInt32(32, true);
  const geoms: (RawGeom[] | null)[] = []; const zs: (number | undefined)[] = [];
  let off = 100;
  while (off + 8 <= buf.byteLength) {
    const len = v.getInt32(off + 4, false) * 2; const c = off + 8; off = c + len;
    if (c + 4 > buf.byteLength) break;
    const st = v.getInt32(c, true);
    if (st === 0) { geoms.push(null); zs.push(undefined); continue; }
    const base = st % 10;
    if (base === 1) { // Point, PointZ (11), PointM (21)
      geoms.push([{ kind: 'point', coords: [[v.getFloat64(c + 4, true), v.getFloat64(c + 12, true)]] }]);
      zs.push(st === 11 ? v.getFloat64(c + 20, true) : undefined);
    } else if (base === 8) { // MultiPoint
      const np = v.getInt32(c + 36, true); const g: RawGeom[] = [];
      for (let i = 0; i < np; i++) g.push({ kind: 'point', coords: [[v.getFloat64(c + 40 + i * 16, true), v.getFloat64(c + 48 + i * 16, true)]] });
      geoms.push(g); zs.push(undefined);
    } else if (base === 3 || base === 5) { // PolyLine, Polygon (+Z/M)
      const nParts = v.getInt32(c + 36, true), nPts = v.getInt32(c + 40, true);
      const parts = Array.from({ length: nParts }, (_, i) => v.getInt32(c + 44 + i * 4, true));
      const p0 = c + 44 + nParts * 4;
      const pts: [number, number][] = Array.from({ length: nPts }, (_, i) => [v.getFloat64(p0 + i * 16, true), v.getFloat64(p0 + i * 16 + 8, true)]);
      const rings = parts.map((s, i) => pts.slice(s, parts[i + 1] ?? nPts));
      geoms.push(rings.map((r) => ({ kind: base === 3 ? 'line' as const : 'polygon' as const, coords: r }))); zs.push(undefined);
    } else throw new ImportError(`Shape type ${st} is not supported.`);
  }
  return { geoms, zs, type };
}

/** Polygon ring orientation in shapefiles: outer rings clockwise, holes counter-clockwise. */
const clockwise = (r: [number, number][]) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + (q[0] - p[0]) * (q[1] + p[1]); }, 0) > 0;

export function parseShapefile(files: Record<string, ArrayBuffer | string>): ParseResult {
  const find = (ext: string) => Object.keys(files).find((n) => n.toLowerCase().endsWith(ext));
  const shp = find('.shp'), dbf = find('.dbf'), prj = find('.prj'), cpg = find('.cpg');
  if (!shp) throw new ImportError('A shapefile needs its .shp file (upload a .zip with .shp, .dbf, .shx and .prj, or select those files together).');
  const warnings: string[] = [];
  const { geoms, zs } = parseSHP(files[shp] as ArrayBuffer);
  let attrs: Record<string, string>[] = [];
  if (dbf) { const enc = cpg ? String(files[cpg]).trim().toLowerCase().replace(/^utf8$/, 'utf-8') : 'windows-1252'; const d = parseDBF(files[dbf] as ArrayBuffer, /utf-?8/.test(enc) ? 'utf-8' : 'windows-1252'); attrs = d.rows; if (d.deleted) warnings.push(`${d.deleted} record(s) are marked deleted in the .dbf file and are listed as not importable.`); }
  else warnings.push('No .dbf file: records have no attributes.');
  if (!prj) warnings.push('No .prj file: the coordinate system is not stated. Choose it before importing.');
  const out: RawRecord[] = [];
  geoms.forEach((g, i) => {
    const props = { ...(attrs[i] ?? {}) };
    if (props.__deleted) { out.push({ index: i + 1, props: {}, geom: null, issue: 'Marked deleted in the source file.' }); return; }
    if (!g) { out.push({ index: i + 1, props, geom: null, issue: 'Null shape (no geometry).' }); return; }
    let parts = g;
    if (g[0]?.kind === 'polygon' && g.length > 1) {
      const outer = g.filter((r) => clockwise(r.coords));
      const holes = g.length - outer.length;
      if (holes) props['Import note'] = `${holes} inner ring(s) (holes) were not imported`;
      parts = outer.length ? outer : [g[0]];
    }
    parts.forEach((geom, k) => out.push({ index: i + 1, props: parts.length > 1 ? { ...props, Part: `${k + 1} of ${parts.length}` } : props, geom, z: zs[i] }));
  });
  return { format: 'Shapefile', records: out, crs: prj ? String(files[prj]) : undefined, crsLabel: prj ? String(files[prj]).match(/^\w+\["([^"]+)"/)?.[1] ?? 'From .prj file' : 'Not stated', warnings };
}

// ---------------------------------------------------------------- entry point

export async function parseFiles(list: File[]): Promise<ParseResult> {
  if (!list.length) throw new ImportError('Choose a file to import.');
  const ext = (f: File) => f.name.toLowerCase().split('.').pop() ?? '';
  const main = list[0];
  if (list.some((f) => ['shp', 'dbf', 'prj', 'shx', 'cpg'].includes(ext(f)))) {
    const files: Record<string, ArrayBuffer | string> = {};
    for (const f of list) files[f.name] = ['prj', 'cpg'].includes(ext(f)) ? await f.text() : await f.arrayBuffer();
    const stems = [...new Set(list.filter((f) => ext(f) === 'shp').map((f) => f.name.slice(0, -4)))];
    if (stems.length > 1) return parseShapefileSet(stems.map((st) => ({ name: st, files: Object.fromEntries(Object.entries(files).filter(([n]) => n.toLowerCase().startsWith(st.toLowerCase() + '.'))) })));
    return parseShapefile(files);
  }
  switch (ext(main)) {
    case 'geojson': case 'json': return parseGeoJSON(await main.text());
    case 'kml': return parseKML(await main.text());
    case 'gpx': return parseGPX(await main.text());
    case 'kmz': return parseKMZ(new Uint8Array(await main.arrayBuffer()));
    case 'csv': case 'txt': case 'tsv': return parseCSV(await main.text());
    case 'zip': {
      let files: Record<string, Uint8Array>;
      try { files = unzipSync(new Uint8Array(await main.arrayBuffer())); } catch { throw new ImportError('The ZIP file could not be opened.'); }
      const names = Object.keys(files).filter((n) => !n.startsWith('__MACOSX'));
      if (names.some((n) => n.toLowerCase().endsWith('.shp'))) {
        // Several shapefiles in one ZIP (e.g. Conduit, Handhole, Vault): read them all, tagged with their layer name.
        return parseShapefileSet(names.filter((n) => n.toLowerCase().endsWith('.shp')).map((shp) => {
          const stem = shp.slice(0, -4).toLowerCase();
          return { name: shp.split('/').pop()!.slice(0, -4), files: Object.fromEntries(names.filter((n) => n.toLowerCase().startsWith(stem + '.')).map((n) => [n, /\.(prj|cpg)$/i.test(n) ? strFromU8(files[n]) : files[n].slice().buffer])) };
        }));
      }
      const inner = names.find((n) => /\.(geojson|json|kml|csv)$/i.test(n));
      if (inner) { const t = strFromU8(files[inner]); return /\.kml$/i.test(inner) ? parseKML(t) : /\.csv$/i.test(inner) ? parseCSV(t) : parseGeoJSON(t); }
      throw new ImportError('The ZIP file holds no shapefile, GeoJSON, KML or CSV.');
    }
    case 'gpkg': return parseGeoPackage(await main.arrayBuffer());
    case 'dxf': case 'dwg': throw new ImportError('CAD drawings (DXF/DWG) cannot be imported directly yet: their coordinates and layers need a georeference that the file does not carry. Export the layers to Shapefile or GeoJSON from your CAD or GIS software (with the coordinate system set) and import that.');
    default: throw new ImportError(`".${ext(main)}" files are not supported. Use GeoJSON, GeoPackage, KML/KMZ, GPX, CSV with coordinates, or a zipped Shapefile.`);
  }
}

/**
 * Reads several shapefiles as one import. Each record gets a `source_layer` attribute (the shapefile's name) so
 * the asset type can be assigned per shapefile. All must share one coordinate system.
 */
export function parseShapefileSet(sets: { name: string; files: Record<string, ArrayBuffer | string> }[]): ParseResult {
  if (sets.length === 1) return parseShapefile(sets[0].files);
  const parts = sets.map((x) => ({ name: x.name, res: parseShapefile(x.files) }));
  const crs = [...new Set(parts.map((p) => p.res.crs ?? ''))];
  if (crs.length > 1) throw new ImportError(`The shapefiles in this ZIP use different coordinate systems (${parts.map((p) => `${p.name}: ${p.res.crsLabel ?? 'not stated'}`).join('; ')}). Import them separately.`);
  let index = 0;
  const records = parts.flatMap((p) => p.res.records.map((r) => ({ ...r, index: ++index, props: { source_layer: p.name, ...r.props } })));
  return { format: 'Shapefile', records, crs: parts[0].res.crs, crsLabel: parts[0].res.crsLabel, warnings: [`Read ${parts.length} shapefiles: ${parts.map((p) => `${p.name} (${p.res.records.length})`).join(', ')}. Set the asset type for each under "Asset types".`, ...parts.flatMap((p) => p.res.warnings.map((w) => `${p.name}: ${w}`))] };
}

// ---------------------------------------------------------------- GPX (handheld GPS)

export function parseGPX(text: string): ParseResult {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new ImportError('The GPX file could not be read (invalid XML).');
  const txt = (el: Element, tag: string) => el.getElementsByTagName(tag)[0]?.textContent?.trim() || undefined;
  const pt = (el: Element): [number, number] => [Number(el.getAttribute('lon')), Number(el.getAttribute('lat'))];
  const out: RawRecord[] = [];
  const props = (el: Element, kind: string) => Object.fromEntries(Object.entries({ name: txt(el, 'name'), description: txt(el, 'desc'), type: txt(el, 'type'), time: txt(el, 'time'), gpx: kind }).filter(([, v]) => v)) as Record<string, string>;
  for (const w of [...doc.getElementsByTagName('wpt')]) {
    const ele = txt(w, 'ele');
    out.push({ index: out.length + 1, props: { ...props(w, 'waypoint'), ...(ele ? { elevation_m: ele } : {}) }, geom: { kind: 'point', coords: [pt(w)] } });
  }
  for (const t of [...doc.getElementsByTagName('trk')]) {
    const segs = [...t.getElementsByTagName('trkseg')];
    segs.forEach((sg, k) => out.push({ index: out.length + 1, props: { ...props(t, 'track'), ...(segs.length > 1 ? { Part: `${k + 1} of ${segs.length}` } : {}) }, geom: { kind: 'line', coords: [...sg.getElementsByTagName('trkpt')].map(pt) } }));
  }
  for (const r of [...doc.getElementsByTagName('rte')]) out.push({ index: out.length + 1, props: props(r, 'route'), geom: { kind: 'line', coords: [...r.getElementsByTagName('rtept')].map(pt) } });
  if (!out.length) throw new ImportError('The GPX file has no waypoints, tracks or routes.');
  return { format: 'GPX', records: out, crs: 'EPSG:4326', crsLabel: 'WGS 84 (GPX standard)', warnings: [] };
}

// ---------------------------------------------------------------- GeoPackage

/**
 * Reads every feature table of a GeoPackage. Each record gets a `source_layer` attribute (the table name), so asset
 * types can be assigned per table. The coordinate system comes from the file; all tables must share one.
 */
export function parseGeoPackage(buf: ArrayBuffer): ParseResult {
  let gp: ReturnType<typeof readGeoPackage>;
  try { gp = readGeoPackage(buf); } catch (e) { throw new ImportError(e instanceof GpkgError ? e.message : 'The GeoPackage file could not be read.'); }
  if (!gp.layers.length) throw new ImportError(`The GeoPackage holds no feature tables${gp.skipped.length ? ` (found: ${gp.skipped.join(', ')})` : ''}.`);
  const crs = [...new Set(gp.layers.map((l) => l.crs ?? ''))];
  if (crs.length > 1) throw new ImportError(`The tables in this GeoPackage use different coordinate systems (${gp.layers.map((l) => `${l.table}: ${l.crsLabel}`).join('; ')}). Export them separately.`);
  const multi = gp.layers.length > 1;
  const records: RawRecord[] = []; let index = 0;
  for (const l of gp.layers) for (const f of l.features) {
    index++;
    const props = multi ? { source_layer: l.table, ...f.props } : f.props;
    if (!f.geometry) { records.push({ index, props, geom: null, issue: f.issue ?? 'The feature has no geometry.' }); continue; }
    const notes: string[] = [];
    try { expand(index, props, splitGeom(f.geometry as GJGeom, notes), notes, records); } catch (e) { records.push({ index, props, geom: null, issue: (e as Error).message }); }
  }
  const code = /^EPSG:(\d+)$/.exec(gp.layers[0].crs ?? '')?.[1];
  // EPSG codes without a built-in definition are converted with the definition stored in the file (OGC WKT).
  const useDef = code && code !== '4326' && !CRS_PRESETS.some((p) => p.id === `EPSG:${code}`) && gp.layers[0].definition;
  return {
    format: 'GeoPackage', records, crs: useDef ? gp.layers[0].definition : gp.layers[0].crs, crsLabel: gp.layers[0].crsLabel,
    warnings: [
      ...(multi ? [`Read ${gp.layers.length} tables: ${gp.layers.map((l) => `${l.table} (${l.features.length})`).join(', ')}. Set the asset type for each under "Asset types".`] : []),
      ...(gp.skipped.length ? [`Not imported: ${gp.skipped.join(', ')}.`] : []),
      ...(!gp.layers[0].crs ? ['The coordinate system is not stated in the file. Choose it before importing.'] : []),
      ...(code && code !== '4326' ? [`Coordinates are in EPSG:${code} and are converted to WGS 84.`] : []),
    ],
  };
}
