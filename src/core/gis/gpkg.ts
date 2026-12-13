/**
 * Read-only GeoPackage (OGC 12-128r18) reader in plain TypeScript: a minimal SQLite file-format reader (table
 * b-trees, records, overflow pages) plus GeoPackage geometry blobs (GP header + WKB, incl. Z/M). No WebAssembly,
 * nothing sent anywhere: the file is read in the browser. Feature tables only; tiles and attributes are reported.
 */

export class GpkgError extends Error {}

// ---------------------------------------------------------------- SQLite

type Value = null | number | bigint | string | Uint8Array;
interface Sqlite { page: (n: number) => DataView; pageSize: number; usable: number; bytes: Uint8Array }

function open(buf: ArrayBuffer): Sqlite {
  const bytes = new Uint8Array(buf);
  const head = new TextDecoder().decode(bytes.slice(0, 16));
  if (head !== 'SQLite format 3\u0000') throw new GpkgError('This is not a GeoPackage (SQLite) file.');
  const dv = new DataView(buf);
  let pageSize = dv.getUint16(16); if (pageSize === 1) pageSize = 65536;
  if (dv.getUint32(56) > 1) throw new GpkgError('Only UTF-8 GeoPackages are supported.');
  const usable = pageSize - dv.getUint8(20);
  return { bytes, pageSize, usable, page: (n) => new DataView(buf, (n - 1) * pageSize, pageSize) };
}

function varint(dv: DataView, off: number): [number, number] {
  let v = 0;
  for (let i = 0; i < 9; i++) {
    const b = dv.getUint8(off + i);
    if (i === 8) return [v * 256 + b, 9];
    v = v * 128 + (b & 0x7f);
    if (!(b & 0x80)) return [v, i + 1];
  }
  return [v, 9];
}

/** Payload of a table leaf cell, following overflow pages when needed. */
function payload(db: Sqlite, page: DataView, off: number, size: number): Uint8Array {
  const U = db.usable, X = U - 35;
  const base = page.byteOffset;
  if (size <= X) return db.bytes.subarray(base + off, base + off + size);
  const M = Math.floor(((U - 12) * 32) / 255) - 23;
  const K = M + ((size - M) % (U - 4));
  const local = K <= X ? K : M;
  const out = new Uint8Array(size);
  out.set(db.bytes.subarray(base + off, base + off + local), 0);
  let got = local; let next = page.getUint32(off + local);
  let guard = 0;
  while (got < size && next && guard++ < 1_000_000) {
    const p = db.page(next);
    const n = Math.min(U - 4, size - got);
    out.set(db.bytes.subarray(p.byteOffset + 4, p.byteOffset + 4 + n), got);
    got += n; next = p.getUint32(0);
  }
  return out;
}

function record(data: Uint8Array): Value[] {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const [hsize, hl] = varint(dv, 0);
  const types: number[] = [];
  for (let o = hl; o < hsize;) { const [t, l] = varint(dv, o); types.push(t); o += l; }
  const vals: Value[] = [];
  let o = hsize;
  const dec = new TextDecoder();
  for (const t of types) {
    if (t === 0) vals.push(null);
    else if (t >= 1 && t <= 6) {
      const n = [0, 1, 2, 3, 4, 6, 8][t];
      let v = 0n; for (let i = 0; i < n; i++) v = (v << 8n) | BigInt(dv.getUint8(o + i));
      if (v >= 1n << BigInt(8 * n - 1)) v -= 1n << BigInt(8 * n);
      vals.push(v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v); o += n;
    } else if (t === 7) { vals.push(dv.getFloat64(o)); o += 8; }
    else if (t === 8 || t === 9) vals.push(t - 8);
    else if (t >= 12) {
      const n = t % 2 === 0 ? (t - 12) / 2 : (t - 13) / 2;
      const b = data.subarray(o, o + n);
      vals.push(t % 2 === 0 ? b : dec.decode(b)); o += n;
    } else vals.push(null);
  }
  return vals;
}

/** Every row of a rowid table, by root page. */
function* rows(db: Sqlite, root: number): Generator<{ rowid: number; values: Value[] }> {
  const stack = [root]; let guard = 0;
  while (stack.length) {
    if (guard++ > 5_000_000) throw new GpkgError('The GeoPackage file is damaged (b-tree loop).');
    const n = stack.pop()!;
    const p = db.page(n);
    const h = n === 1 ? 100 : 0;
    const type = p.getUint8(h);
    const cells = p.getUint16(h + 3);
    const ptrs = h + (type === 0x05 ? 12 : 8);
    if (type === 0x05) {
      const kids: number[] = [];
      for (let i = 0; i < cells; i++) kids.push(p.getUint32(p.getUint16(ptrs + i * 2)));
      kids.push(p.getUint32(h + 8));
      for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
    } else if (type === 0x0d) {
      for (let i = 0; i < cells; i++) {
        let off = p.getUint16(ptrs + i * 2);
        const [size, l1] = varint(p, off); off += l1;
        const [rowid, l2] = varint(p, off); off += l2;
        yield { rowid, values: record(payload(db, p, off, size)) };
      }
    } else throw new GpkgError(`Unsupported table page type ${type} (only ordinary rowid tables can be read).`);
  }
}

interface Table { name: string; root: number; columns: string[]; rowidAlias: number }
function schema(db: Sqlite): Map<string, Table> {
  const out = new Map<string, Table>();
  for (const { values } of rows(db, 1)) {
    const [type, name, , root, sql] = values as [string, string, string, number, string];
    if (type !== 'table' || !sql || /WITHOUT\s+ROWID/i.test(sql)) continue;
    const body = sql.slice(sql.indexOf('(') + 1, sql.lastIndexOf(')'));
    const parts: string[] = []; let depth = 0, cur = '';
    for (const ch of body) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch; }
    parts.push(cur);
    const cols: string[] = []; let alias = -1;
    for (const raw of parts) {
      const d = raw.trim();
      if (/^(CONSTRAINT|PRIMARY\s+KEY|UNIQUE|CHECK|FOREIGN\s+KEY)\b/i.test(d)) continue;
      const m = /^("([^"]+)"|`([^`]+)`|\[([^\]]+)\]|([^\s]+))\s*(.*)$/s.exec(d);
      if (!m) continue;
      const col = m[2] ?? m[3] ?? m[4] ?? m[5];
      if (/^INTEGER\b.*PRIMARY\s+KEY/i.test(m[6] ?? '')) alias = cols.length;
      cols.push(col);
    }
    out.set(name.toLowerCase(), { name, root, columns: cols, rowidAlias: alias });
  }
  return out;
}
function readTable(db: Sqlite, t: Table): Record<string, Value>[] {
  const out: Record<string, Value>[] = [];
  for (const { rowid, values } of rows(db, t.root)) {
    const r: Record<string, Value> = {};
    t.columns.forEach((c, i) => { r[c] = i === t.rowidAlias ? rowid : values[i] ?? null; });
    out.push(r);
  }
  return out;
}

// ---------------------------------------------------------------- GeoPackage geometry (GP header + WKB)

export type Geo = { type: string; coordinates?: unknown; geometries?: Geo[] };

export function readGpkgGeometry(b: Uint8Array): Geo | null {
  if (b.length < 8 || b[0] !== 0x47 || b[1] !== 0x50) throw new GpkgError('Geometry is not a GeoPackage geometry blob.');
  const flags = b[3];
  if (flags & 0x10) return null; // empty
  const env = (flags >> 1) & 0x07;
  const envLen = [0, 32, 48, 48, 64][env] ?? 0;
  const dv = new DataView(b.buffer, b.byteOffset + 8 + envLen, b.byteLength - 8 - envLen);
  let o = 0;
  const geom = (): Geo => {
    const le = dv.getUint8(o) === 1; o += 1;
    let t = dv.getUint32(o, le); o += 4;
    let dims = 2;
    if (t & 0x80000000) dims++; if (t & 0x40000000) dims++; // EWKB Z / M flags
    t &= 0x0fffffff;
    if (t >= 3000) { dims = 4; t -= 3000; } else if (t >= 2000) { dims = 3; t -= 2000; } else if (t >= 1000) { dims = 3; t -= 1000; }
    const pt = () => { const c = [dv.getFloat64(o, le), dv.getFloat64(o + 8, le)]; o += 8 * dims; return c; };
    const n = () => { const v = dv.getUint32(o, le); o += 4; return v; };
    const line = () => Array.from({ length: n() }, pt);
    switch (t) {
      case 1: return { type: 'Point', coordinates: pt() };
      case 2: return { type: 'LineString', coordinates: line() };
      case 3: return { type: 'Polygon', coordinates: Array.from({ length: n() }, line) };
      case 4: return { type: 'MultiPoint', coordinates: Array.from({ length: n() }, () => geom().coordinates) };
      case 5: return { type: 'MultiLineString', coordinates: Array.from({ length: n() }, () => geom().coordinates) };
      case 6: return { type: 'MultiPolygon', coordinates: Array.from({ length: n() }, () => geom().coordinates) };
      case 7: return { type: 'GeometryCollection', geometries: Array.from({ length: n() }, geom) };
      default: throw new GpkgError(`Unsupported geometry type ${t} (curves and surfaces are not supported).`);
    }
  };
  return geom();
}

// ---------------------------------------------------------------- GeoPackage

export interface GpkgLayer {
  table: string; geometryColumn: string; srsId: number; crs?: string; crsLabel: string; definition?: string;
  features: { props: Record<string, string>; geometry: Geo | null; issue?: string }[];
}

/** Reads every feature table of a GeoPackage. */
export function readGeoPackage(buf: ArrayBuffer): { layers: GpkgLayer[]; skipped: string[] } {
  const db = open(buf);
  const tables = schema(db);
  const need = (n: string) => { const t = tables.get(n); if (!t) throw new GpkgError(`Not a GeoPackage: the ${n} table is missing.`); return t; };
  const contents = readTable(db, need('gpkg_contents'));
  const geomCols = readTable(db, need('gpkg_geometry_columns'));
  const srs = new Map(readTable(db, need('gpkg_spatial_ref_sys')).map((r) => [Number(r.srs_id), r]));
  const skipped: string[] = [];
  const layers: GpkgLayer[] = [];
  for (const c of contents) {
    const name = String(c.table_name);
    if (c.data_type !== 'features') { skipped.push(`${name} (${c.data_type}: not map features)`); continue; }
    const gc = geomCols.find((g) => String(g.table_name).toLowerCase() === name.toLowerCase());
    const t = tables.get(name.toLowerCase());
    if (!gc || !t) { skipped.push(`${name} (table or geometry column missing)`); continue; }
    const srsId = Number(gc.srs_id);
    const s = srs.get(srsId);
    const org = String(s?.organization ?? '').toUpperCase(); const code = Number(s?.organization_coordsys_id);
    const def = typeof s?.definition === 'string' && s.definition !== 'undefined' ? s.definition : undefined;
    const crs = srsId === 4326 || (org === 'EPSG' && code === 4326) ? 'EPSG:4326' : org === 'EPSG' && code > 0 ? `EPSG:${code}` : def;
    const col = String(gc.column_name);
    const features = readTable(db, t).map((r) => {
      const props: Record<string, string> = {};
      for (const [k, v] of Object.entries(r)) if (k !== col && v !== null && !(v instanceof Uint8Array)) props[k] = String(v);
      const g = r[col];
      if (!(g instanceof Uint8Array)) return { props, geometry: null };
      try { return { props, geometry: readGpkgGeometry(g) }; } catch (e) { return { props, geometry: null, issue: (e as Error).message }; }
    });
    layers.push({ table: name, geometryColumn: col, srsId, crs, definition: def, crsLabel: s ? `${String(s.srs_name ?? '')} (${org || 'SRS'} ${code || srsId})`.trim() : `SRS ${srsId} (not defined in the file)`, features });
  }
  return { layers, skipped };
}

/** Definition text from the file for codes the app has no preset for (proj4 can read OGC WKT). */
export function gpkgDefinition(buf: ArrayBuffer, srsId: number): string | undefined {
  const db = open(buf);
  const t = schema(db).get('gpkg_spatial_ref_sys');
  if (!t) return undefined;
  const r = readTable(db, t).find((x) => Number(x.srs_id) === srsId);
  return typeof r?.definition === 'string' && r.definition !== 'undefined' ? r.definition : undefined;
}
