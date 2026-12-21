/** Census files read by the nationwide scripts: block groups (the neighborhoods) and the shapefile readers behind them. */
import fs from 'node:fs';
import { dirname, join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

export const TIGER = 'https://www2.census.gov/geo/tiger/TIGER2025';
/** The wanted files of a zip archive, unpacked by Node itself (three times faster than in JavaScript). */
export function unzip(b: Buffer, want: RegExp): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {}, end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); if (end < 0) throw new Error('not a zip file');
  for (let o = b.readUInt32LE(end + 16), n = b.readUInt16LE(end + 10); n > 0; n--) {
    const how = b.readUInt16LE(o + 10), size = b.readUInt32LE(o + 20), len = b.readUInt16LE(o + 28), at = b.readUInt32LE(o + 42), name = b.toString('utf8', o + 46, o + 46 + len);
    if (want.test(name)) { const s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(s, s + size); out[name] = how ? inflateRawSync(raw) : raw; }
    o += 46 + len + b.readUInt16LE(o + 30) + b.readUInt16LE(o + 32);
  }
  return out;
}
export async function zip(path: string): Promise<{ shp: Uint8Array; dbf: Uint8Array }> {
  for (let i = 0; ; i++) try {
    const cached = process.env.TIGER_CACHE && join(process.env.TIGER_CACHE, path.replace(/^\.\.\//, ''));
    const local = cached && fs.existsSync(cached);
    let bytes: Buffer;
    if (cached && local) bytes = fs.readFileSync(cached);
    else {
      const r = await fetch(`${TIGER}/${path}`, { signal: AbortSignal.timeout(180_000) });
      if (!r.ok) throw new Error(`Census ${r.status} ${path}`);
      bytes = Buffer.from(await r.arrayBuffer());
    }
    const z = unzip(bytes, /\.(shp|dbf)$/);
    const get = (e: string) => z[Object.keys(z).find((k) => k.endsWith(e))!];
    const shp = get('.shp'), dbf = get('.dbf');
    if (!shp?.length || !dbf?.length) throw new Error('Incomplete Census archive ' + path);
    if (cached && !local) {
      fs.mkdirSync(dirname(cached), { recursive: true });
      const temp = cached + '.' + process.pid + '.part';
      fs.writeFileSync(temp, bytes);
      fs.renameSync(temp, cached);
    }
    return { shp, dbf };
  } catch (e) { if (i >= 3) throw e; await new Promise((r) => setTimeout(r, 4000 * (i + 1))); }
}
export function* shapes(shp: Uint8Array): Generator<{ i: number; parts: Float64Array[] }> {
  const v = new DataView(shp.buffer, shp.byteOffset, shp.byteLength);
  for (let o = 100, i = 0; o < shp.byteLength; i++) {
    const len = v.getInt32(o + 4) * 2, s = o + 8; o = s + len;
    if (v.getInt32(s, true) === 0) { yield { i, parts: [] }; continue; }
    const np = v.getInt32(s + 36, true), n = v.getInt32(s + 40, true), at = s + 44 + np * 4, parts: Float64Array[] = [];
    for (let p = 0; p < np; p++) { const a = v.getInt32(s + 44 + p * 4, true), b = p + 1 < np ? v.getInt32(s + 48 + p * 4, true) : n, c = new Float64Array((b - a) * 2); for (let k = 0; k < c.length; k++) c[k] = v.getFloat64(at + a * 16 + k * 8, true); parts.push(c); }
    yield { i, parts };
  }
}
export function columns(dbf: Uint8Array, want: string[]): (i: number) => string[] {
  const v = new DataView(dbf.buffer, dbf.byteOffset, dbf.byteLength), head = v.getUint16(8, true), size = v.getUint16(10, true), dec = new TextDecoder('utf-8'), cols = new Map<string, [number, number]>();
  for (let o = 32, at = 1; dbf[o] !== 13 && o < head; o += 32) { const name = dec.decode(dbf.subarray(o, o + 11)).replace(/\0.*$/, ''); cols.set(name, [at, dbf[o + 16]]); at += dbf[o + 16]; }
  const use = want.map((w) => cols.get(w)!);
  return (i) => use.map(([a, l]) => dec.decode(dbf.subarray(head + i * size + a, head + i * size + a + l)).trim());
}
export interface Bg { id: string; at: [number, number]; rings: Float64Array[]; b: [number, number, number, number] }
const states = new Map<string, Promise<Map<string, Bg[]>>>();
/** Every block group of a state, by county. BLKGRP 0 is open water. */
export const blockGroups = (st: string) => {
  if (!states.has(st)) {
    if (states.size > 2) states.delete(states.keys().next().value!);
    states.set(st, (async () => {
      const z = await zip(`BG/tl_2025_${st}_bg.zip`), col = columns(z.dbf, ['GEOID', 'INTPTLAT', 'INTPTLON']), by = new Map<string, Bg[]>();
      for (const { i, parts } of shapes(z.shp)) {
        const [id, lat, lng] = col(i); if (id[11] === '0' || !parts.length) continue;
        const b: Bg['b'] = [180, 90, -180, -90]; for (const r of parts) for (let k = 0; k < r.length; k += 2) { if (r[k] < b[0]) b[0] = r[k]; if (r[k] > b[2]) b[2] = r[k]; if (r[k + 1] < b[1]) b[1] = r[k + 1]; if (r[k + 1] > b[3]) b[3] = r[k + 1]; }
        const c = id.slice(0, 5); (by.get(c) ?? by.set(c, []).get(c)!).push({ id, at: [Number(lat), Number(lng)], rings: parts, b });
      }
      return by;
    })().catch((e) => { states.delete(st); throw e; })); // a failed download is asked again for the next county
  }
  return states.get(st)!;
};
/** Edges of a long outline (Alaska's coast has 100,000 of them) by band of latitude, so a point is tested against its own band only. */
const BAND = 0.005, banded = new WeakMap<Bg, Map<number, number[]>>();
const bandsOf = (g: Bg) => {
  let m = banded.get(g); if (m) return m; m = new Map();
  for (const r of g.rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const a = Math.min(r[i + 1], r[j + 1]), b = Math.max(r[i + 1], r[j + 1]); for (let k = Math.floor(a / BAND); k <= Math.floor(b / BAND); k++) { let l = m.get(k); if (!l) m.set(k, (l = [])); l.push(r[i], r[i + 1], r[j], r[j + 1]); } }
  banded.set(g, m); return m;
};
/** Whether a point lies in a neighborhood. */
export const within = (x: number, y: number, g: Bg) => {
  if (x < g.b[0] || x > g.b[2] || y < g.b[1] || y > g.b[3]) return false;
  const e = bandsOf(g).get(Math.floor(y / BAND)); if (!e) return false;
  let hit = false;
  for (let i = 0; i < e.length; i += 4) { const ax = e[i], ay = e[i + 1], bx = e[i + 2], by = e[i + 3]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit; }
  return hit;
};
