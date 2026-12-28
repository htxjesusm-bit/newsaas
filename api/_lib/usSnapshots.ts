/**
 * Small, independently compressed pages of public records. Only a registry layer can select a file.
 * The national release is never loaded in memory or sent to a client. See scripts/build-us-snapshots.py.
 */
import { open, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import type { BBox } from './gisRegistry.js';

const FILES = new Map<string, string[]>([
  ['tx-water-wells', ['tx-water-wells']],
  ['usgs-wind', ['usgs-wind']],
  ['eia-plants', ['eia-plants']],
  ['chicago-inventory', ['chicago-inventory']],
  ['epa-storm-outfall', ['epa-storm-outfall']],
  ['epa-sewer-outfall', ['epa-sewer-outfall']],
  ['epa-cso', ['epa-cso']],
  ['faa-transmission', ['faa-transmission']],
  ['faa-pole', ['faa-pole']],
  ['faa-antenna', ['faa-antenna']],
  ['usgs-domestic-well', ['wells-west', 'wells-east']],
  ['nhd-storm-pipe', ['nhd-storm-pipe']],
  ['nhd-storm-channel', ['nhd-storm-channel']],
]);
export interface PageIndex { version: number; name: string; count: number; date: string; pages: Record<string, [number, number]> }
interface Index extends PageIndex { zoom: number }
const indexes = new Map<string, Promise<Index>>();
export const pathFor = (name: string) => join(process.cwd(), 'api', '_lib', 'snapshots', name + '.bin');

async function read(file: FileHandle, pos: number, length: number) {
  const b = Buffer.alloc(length);
  let next = 0;
  while (next < length) {
    const { bytesRead } = await file.read(b, next, length - next, pos + next);
    if (bytesRead === 0) throw new Error('Incomplete map data');
    next += bytesRead;
  }
  return b;
}
/** The list of pages at the end of a stored file. */
export async function readIndex(name: string): Promise<PageIndex> {
  const file = await open(pathFor(name), 'r');
  try {
    const end = (await file.stat()).size - 4;
    const size = (await read(file, end, 4)).readUInt32LE();
    if (size > end || size > 4_000_000) throw new Error('Invalid map index size');
    const bytes = await read(file, end - size, size);
    const idx = JSON.parse(inflateSync(bytes, { maxOutputLength: 16_000_000 }).toString()) as PageIndex;
    if (idx.version !== 1 || idx.name !== name || !idx.count || !idx.pages || !Number.isFinite(Date.parse(idx.date))) throw new Error('Invalid map index');
    return idx;
  } finally { await file.close(); }
}
async function tiles(name: string): Promise<Index> {
  const idx = await readIndex(name) as Index;
  if (!idx.zoom) throw new Error('Invalid map index');
  return idx;
}
function index(name: string) {
  if (!indexes.has(name)) indexes.set(name, tiles(name).catch((e) => { indexes.delete(name); throw e; }));
  return indexes.get(name)!;
}
export async function page(idx: PageIndex, key: number) {
  const loc = idx.pages[key];
  if (!loc) return null;
  const file = await open(pathFor(idx.name), 'r');
  try { return inflateSync(await read(file, loc[0], loc[1]), { maxOutputLength: 8_000_000 }); }
  finally { await file.close(); }
}

/** Do not report an unavailable or corrupt dataset as an area with no records. */
export async function snapshotInfo(id: string) {
  const names = FILES.get(id);
  if (!names) throw new Error('Unknown map dataset');
  const parts = await Promise.all(names.map(index));
  return { count: parts.reduce((n, p) => n + p.count, 0), date: parts[0].date };
}

type RecordShape = { attributes: Record<string, unknown>; geometry: { x: number; y: number } | { paths: number[][][] } };
const LOCATION = ['Source check not stated', 'Unverified by source', 'Location checked by source'];
const METHOD = ['', 'Within 25 m', 'From section lines', 'From quarter sections', 'User supplied'];

/** A well is a vertical point feature. Neither the bore depth nor its location places a service pipe. */
function wells(b: Buffer, [west, south, east, north]: BBox): RecordShape[] {
  const n = b.readUInt32LE(), ids = b.toString('utf8', 4 + 11 * n).split('\n');
  if (ids.length !== n) throw new Error('Incomplete well data');
  const out: RecordShape[] = [];
  for (let i = 0; i < n; i++) {
    const x = b.readInt32LE(4 + 4 * i) / 1e6, y = b.readInt32LE(4 + 4 * (n + i)) / 1e6;
    if (x < west || x >= east || y <= south || y > north) continue;
    const depth = b.readUInt16LE(4 + 8 * n + 2 * i), flags = b[4 + 10 * n + i];
    out.push({ geometry: { x, y }, attributes: {
      OBJECTID: ids[i], depth, position: LOCATION[flags & 3], method: METHOD[flags >> 3],
      status: flags & 4 ? 'Reported active' : 'Status not supplied',
    } });
  }
  return out;
}

function addresses(b: Buffer, [west, south, east, north]: BBox): RecordShape[] {
  const out: RecordShape[] = [];
  for (let i = 0; i < b.length; i += 8) {
    const lon = b.readInt32LE(i), lat = b.readInt32LE(i + 4);
    const x = lon / 1e6, y = lat / 1e6;
    if (x >= west && x < east && y > south && y <= north) out.push({ geometry: { x, y }, attributes: { OBJECTID: `${lon}.${lat}` } });
  }
  return out;
}

/** The same ArcGIS-compatible record shape goes through normalization, 2D, picking and 3D. */
export async function snapshotTile(id: string, z: number, x: number, y: number, box: BBox) {
  const names = FILES.get(id);
  if (!names) throw new Error('Unknown map dataset');
  const idx = await index(names.length === 2 && box[0] >= -90 ? names[1] : names[0]);
  if (z < idx.zoom) throw new Error('Unsupported map scale');
  const delta = z - idx.zoom;
  const block = await page(idx, (y >> delta) * 2 ** idx.zoom + (x >> delta));
  let features: RecordShape[] = [];
  if (block) {
    if (id === 'usgs-domestic-well') features = wells(block, box);
    else if (id === 'chicago-inventory') features = addresses(block, box);
    else {
      features = JSON.parse(block.toString());
      if (delta) features = features.filter(({ geometry: g }) =>
        'paths' in g || (g.x >= box[0] && g.x < box[2] && g.y > box[1] && g.y <= box[3]));
    }
  }
  return { features, fetchedAt: idx.date + 'T00:00:00.000Z' };
}

const overlaps = (p: number[][], [w, s, e, n]: BBox) => { const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return Math.min(...xs) <= e && Math.max(...xs) >= w && Math.min(...ys) <= n && Math.max(...ys) >= s; };
/** Records of a stored dataset in any box (the address report looks up to five miles out), read page by page. */
export async function snapshotBox(id: string, box: BBox): Promise<RecordShape[]> {
  const names = FILES.get(id);
  if (!names) throw new Error('Unknown map dataset');
  const z = (await index(names[0])).zoom, n = 2 ** z;
  const col = (lng: number) => Math.floor(((lng + 180) / 360) * n), row = (lat: number) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n); };
  const out: RecordShape[] = [];
  for (let x = col(box[0]); x <= col(box[2]); x++) for (let y = row(box[3]); y <= row(box[1]); y++) {
    const west = (x / n) * 360 - 180, east = ((x + 1) / n) * 360 - 180;
    const { features } = await snapshotTile(id, z, x, y, [Math.max(box[0], west), box[1], Math.min(box[2], east), box[3]]);
    // A whole page comes back at the dataset's own zoom: only what is in the box is kept.
    out.push(...features.filter(({ geometry: g }) => ('paths' in g ? g.paths.some((p) => overlaps(p, box)) : g.x >= box[0] && g.x <= box[2] && g.y >= box[1] && g.y <= box[3])));
  }
  return out;
}

/** Offline inventory only. Walk each stored page once through the same decoder as street tiles. */
export async function* snapshotPages(id: string) {
  for (const name of FILES.get(id) ?? []) {
    const idx = await index(name);
    for (const key of Object.keys(idx.pages).map(Number)) {
      yield { z: idx.zoom, x: key % 2 ** idx.zoom, y: Math.floor(key / 2 ** idx.zoom) };
    }
  }
}
