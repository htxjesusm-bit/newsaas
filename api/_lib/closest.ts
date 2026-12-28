/**
 * The closest published record of each utility to an address, however far it is (up to five miles). The map shows what is
 * within 500 ft; where nothing is, the address report still says how far away the closest pipe or line on record is.
 * Published records only: an estimated pipe is never one of them.
 */
import type { NearKind } from '../../src/core/gis/addressReport.js';
import { closestPair, SEARCH_M } from '../../src/core/gis/nearest.js';
import type { BBox } from './publicGis.js';
import { ALL_LAYERS } from './gisRegistry.js';
import { countIn, recordsIn, type BoxLayer } from './layerBox.js';
import { intersects, normalizeArcGIS, type RefRecord } from './gisFetch.js';
import { snapshotBox } from './usSnapshots.js';
import { US_ROWS, US_TEXT } from './usCatalog.data.js';

type LatLng = [number, number];

/** The utility a kind of record answers for. An inventory address, a meter, a ditch, a street light or a power plant is no pipe or line. */
export function kindOf(layer: string, noun: string): NearKind | undefined {
  if (/^permitted|combined sewer outfall/i.test(noun)) return undefined; // the place a permit names, not a pipe
  if (layer === 'water') return /inventory record|meter|water point/i.test(noun) ? undefined : /\bwell\b/i.test(noun) ? 'well' : 'water';
  if (layer === 'sewer') return /septic/i.test(noun) ? 'septic' : 'sewer';
  if (layer === 'storm') return /channel|ditch|swale/i.test(noun) ? undefined : 'storm';
  if (layer === 'gas' || layer === 'pipeline') return 'gas';
  if (layer === 'electric') return /plant|turbine|generat|solar|battery/i.test(noun) ? undefined : 'electric';
  if (layer === 'pole') return /utility pole|power|transmission/i.test(noun) ? 'electric' : undefined;
  if (['telecom', 'fiber_route', 'handhole', 'vault', 'cabinet', 'splice_closure'].includes(layer)) return /traffic|antenna|tower/i.test(noun) ? undefined : /electric/i.test(noun) ? 'electric' : 'telecom';
  return undefined;
}

export interface NearSource {
  id: string; kind: NearKind; provider: string; url?: string; extent: BBox;
  count: (box: BBox) => Promise<number>;
  read: (box: BBox, max: number) => Promise<RefRecord[]>;
}
/** `at` is the spot on the record that is closest to the address. */
export interface Near { kind: NearKind; record: RefRecord; distanceM: number; at: LatLng; provider: string; url?: string }

/** 500 ft (what the map shows), half a mile, two miles, five miles. */
export const RINGS_M = [SEARCH_M, 805, 3219, 8047];
/** A well or a septic system belongs to a property: one farther away says nothing about this one. */
const RINGS = (k: NearKind) => (k === 'well' || k === 'septic' ? RINGS_M.slice(0, 1) : RINGS_M);
const MAX_READ = 400;

/** The area within m meters of a point or of a building's outline. */
export function boxAround(shape: LatLng[], m: number): BBox {
  const lats = shape.map((p) => p[0]), lngs = shape.map((p) => p[1]), dy = m / 110_574, dx = m / (111_320 * Math.cos((shape[0][0] * Math.PI) / 180));
  return [Math.min(...lngs) - dx, Math.min(...lats) - dy, Math.max(...lngs) + dx, Math.max(...lats) + dy];
}
const pathOf = (g: RefRecord['g']): LatLng[] => (g.t === 'p' ? [[g.c[1], g.c[0]]] : g.c.map((c): LatLng => [c[1], c[0]]));

type Hit = Omit<Near, 'kind' | 'provider' | 'url'>;
/** The closest line and the closest structure among a source's records within `m` meters. */
async function within(s: NearSource, from: LatLng[], m: number): Promise<{ line?: Hit; point?: Hit }> {
  const out: { line?: Hit; point?: Hit } = {};
  const take = (rs: RefRecord[]) => { for (const record of rs) { const { distanceM, to } = closestPair(from, pathOf(record.g)), k = record.g.t === 'l' ? 'line' : 'point'; if (distanceM <= m && (!out[k] || distanceM < out[k]!.distanceM)) out[k] = { record, distanceM, at: to }; } };
  if (m <= RINGS_M[0]) { take(await s.read(boxAround(from, m), MAX_READ)); return out; }
  // Farther out a box can hold a whole city: it is narrowed until one answer holds everything in it.
  let lo = 0, hi = m, n = await s.count(boxAround(from, m));
  if (!n) return out;
  for (let i = 0; i < 8 && n > MAX_READ; i++) { const mid = (lo + hi) / 2, k = await s.count(boxAround(from, mid)); if (k) { hi = mid; n = k; } else lo = mid; }
  take(await s.read(boxAround(from, hi), n > MAX_READ ? MAX_READ * 5 : MAX_READ));
  // A record in the corner of the box may be farther than one just past its side.
  const d = Math.min(out.line?.distanceM ?? Infinity, out.point?.distanceM ?? Infinity);
  if (d > hi && hi < m) take(await s.read(boxAround(from, Number.isFinite(d) ? Math.min(d, m) : m), MAX_READ * 5));
  return out;
}

/** `outline`: the building at the address. Distances are measured from its walls, as on the map; without one, from the point. */
export async function closestOf(at: LatLng, sources: NearSource[], { limitMs = 12_000, outline }: { limitMs?: number; outline?: LatLng[] } = {}): Promise<{ closest: Partial<Record<NearKind, Near>>; silent: NearKind[] }> {
  const closest: Partial<Record<NearKind, Near>> = {}, silent = new Set<NearKind>(), dead = new Set<string>(), kinds = [...new Set(sources.map((s) => s.kind))];
  const from = outline && outline.length > 2 ? [...outline, outline[0]] : [at];
  let over = false;
  const search = async (kind: NearKind) => {
    for (const m of RINGS(kind)) {
      if (over) return;
      const box = boxAround(from, m), asked = sources.filter((s) => s.kind === kind && !dead.has(s.id) && intersects(box, s.extent));
      const got = await Promise.all(asked.map(async (s) => { try { return { s, ...(await within(s, from, m)) }; } catch { silent.add(kind); dead.add(s.id); return { s, line: undefined, point: undefined }; } }));
      const best = (k: 'line' | 'point') => got.flatMap((g) => (g[k] ? [{ kind, provider: g.s.provider, url: g.s.url, ...g[k]! }] : [])).sort((a, b) => a.distanceM - b.distanceM)[0];
      const found = best('line') ?? best('point');
      if (found) { if (!over) closest[kind] = found; return; }
    }
  };
  const done = new Set<NearKind>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.all(kinds.map((k) => search(k).then(() => done.add(k)))), new Promise((r) => { timer = setTimeout(r, limitMs); })]);
  clearTimeout(timer); over = true;
  for (const k of kinds) if (!done.has(k) && !closest[k]) silent.add(k);
  return { closest, silent: [...silent] };
}

// ---------------------------------------------------------------- the published sources

const ASK_MS = 5000;
const published = (l: BoxLayer, kind: NearKind, provider: string, extent: BBox): NearSource => ({
  id: l.id, kind, provider, url: l.url, extent, count: (box) => countIn(l, box, ASK_MS), read: async (box, max) => (await recordsIn(l, box, max, ASK_MS + 2000)).records,
});

/** Every published source of a pipe, line or structure that reaches within five miles of the address. */
export function sourcesNear(at: LatLng, blocked: ReadonlySet<string> = new Set()): NearSource[] {
  const box = boxAround([at], RINGS_M[RINGS_M.length - 1]), out: NearSource[] = [];
  for (const l of ALL_LAYERS) {
    const kind = kindOf(l.layer, l.noun);
    if (!kind || l.adapter === 'osm' || !intersects(box, l.coverage)) continue;
    if (l.adapter === 'snapshot') {
      const read = async (b: BBox) => normalizeArcGIS(l, await snapshotBox(l.id, b), {}, b);
      out.push({ id: l.id, kind, provider: l.source.provider, url: l.source.homepage, extent: l.coverage, count: async (b) => (await read(b)).length, read: async (b, max) => (await read(b)).slice(0, max) });
    } else if (l.url) out.push({ ...published({ ...l, url: l.url }, kind, l.source.provider, l.coverage), url: l.source.homepage });
  }
  for (const r of US_ROWS) {
    if (!intersects(box, r[8]) || blocked.has(r[0])) continue;
    const noun = US_TEXT[r[6]], kind = kindOf(r[5], noun);
    if (kind) out.push(published({ id: r[0], url: r[1], layer: r[5], noun }, kind, US_TEXT[r[4]], r[8]));
  }
  return out;
}
