import { useEffect, useMemo, useRef, useState } from 'react';
import { api, apiLines } from '@/features/billing/client';
import { freshFor, getTiles, putTile } from './tileStore';
import type { GisFeature } from '@/core/gis/types';
import {
  DISCOVERED_MIN_ZOOM, DISCOVERED_TILE_ZOOM, DISCOVERY_MIN_ZOOM, cellKey, foldCopies, foldDuplicates, intersects, originOf, originOfDiscovered, tileBBox, tilesFor, toFeature,
  type BBox, type Catalog, type DiscoveredLayer, type RefOrigin, type RefRecord, type TileResult,
} from '@/core/gis/reference';

/** `street`: the map is at street level, the only scale at which utilities are requested and drawn (config/mapVisibility.ts). */
export interface MapView { bounds: BBox; zoom: number; street: boolean }
export type LayerState = 'off' | 'outside' | 'zoom' | 'loading' | 'ok' | 'error';
export interface RefLayerStatus {
  id: string; title: string; sourceId: string; layer: string; state: LayerState; count: number; minZoom: number;
  error?: string; truncated?: boolean; retrievedAt?: string; discovered?: DiscoveredLayer;
  /** Holds lines (pipes, cables), not structures. */
  line: boolean;
}

type LayerReq = { mapLayer: string; id: string; tileZoom: number; minZoom: number; coverage: BBox; origin: RefOrigin; title: string; line: boolean; discovered?: DiscoveredLayer; cloud?: true };

/** A GIS Cloud layer chosen for the map (from the server; the API key never reaches the browser). */
export interface CloudLayerInfo { id: string; mapId: string; mapName: string; title: string; layer: string; noun: string; geometry: 'line' | 'point'; enabled: boolean; extent?: BBox }
export interface CloudState {
  connected: boolean; canManage: boolean; layers: CloudLayerInfo[]; setupNeeded?: string; error?: string;
  connectedAt?: string; lastOkAt?: string | null; lastError?: string | null; lastErrorAt?: string | null;
}
/** GIS Cloud records load at street level, in street-level tiles. */
export const CLOUD_TILE_ZOOM = 16;
export const CLOUD_MIN_ZOOM = 15;
export function originOfCloud(l: CloudLayerInfo): RefOrigin {
  return {
    sourceId: `gc:${l.mapId}`, layerId: `gc:${l.id}`, sourceName: `${l.mapName}: ${l.title}`, provider: 'Your GIS Cloud account', class: 'company_gis', confidence: 'recorded',
    license: 'Your company’s GIS Cloud data. Visible only to your company.', accuracy: 'As recorded in GIS Cloud; accuracy not stated.',
    limitations: 'Records from your GIS Cloud account. Not field verified unless your team documents a field check.', updated: 'As kept in GIS Cloud',
    homepage: 'https://manager.giscloud.com/', attribution: 'GIS Cloud',
  };
}
type Tile = { bbox: BBox; r: TileResult; n: number; at: number };
/** A tile whose source failed is asked for again after this long, this many times while the map stays where it is. */
const RETRY_MS = 20_000, RETRIES = 4;
/** Records kept in memory across all layers (oldest tiles out of view are dropped first). */
const MAX_RECORDS = 160_000;
/** Layers per tile request (the server reads at most 80 discovered layers per request). */
export const LAYERS_PER_REQUEST = 40;
/** Requests in flight at once (HTTP/2 to the API, so not limited to 6 per host). */
const PARALLEL = 10;
/** A tile request still open after this long is given up (its layers are retried on the next view change). */
const REQUEST_TIMEOUT = 45_000;
/** Requests cover the view plus this share of its size on each side, so short pans show lines at once. */
const PAD = 0.2;
/** Most tiles requested for one view at one zoom. */
const MAX_VIEW_TILES = 80;
const CATALOG_KEY = 'gis.catalog.v2';
const CLASS_RANK: Record<string, number> = { company_gis: 0, official_record: 0, regional_dataset: 1, discovered: 2, community: 3 };

/** The zoom of the tiles a layer loads for a view: its full records at street level, nothing farther out. */
export const tileZoomFor = (l: Pick<LayerReq, 'tileZoom'>, view: Pick<MapView, 'street'>): number | null => (view.street ? l.tileZoom : null);
/** A tile that needs no request: its records are here, or its source failed only a moment ago. */
export const isHeld = (t: { r: Pick<TileResult, 'error'>; at: number } | undefined, now: number) => !!t && !(t.r.error && now - t.at >= RETRY_MS);
/** The 0.2° cells a view shows, the one at its centre first; the point asked about is the cell's own middle or the view's centre. */
export function cellsIn([w, s, e, n]: BBox): { key: string; at: [number, number] }[] {
  const lat = (s + n) / 2, lng = (w + e) / 2, out = [{ key: cellKey(lat, lng), at: [lat, lng] as [number, number] }];
  // A view wider than a cell (zoom 13 on a large screen) keeps to its centre: the rest is asked as the map moves closer.
  if (e - w < 0.2 && n - s < 0.2) for (const y of [s, n]) for (const x of [w, e]) { const key = cellKey(y, x); if (!out.some((c) => c.key === key)) out.push({ key, at: [y, x] }); }
  return out;
}
const padded = ([w, s, e, n]: BBox, k: number): BBox => { const dx = (e - w) * k, dy = (n - s) * k; return [w - dx, Math.max(-85, s - dy), e + dx, Math.min(85, n + dy)]; };

/**
 * Loads public reference records for the visible map area: no button, no page reload.
 * - Street level only: farther out nothing is requested or returned, however much is already in memory.
 * - A source that failed is asked again by itself, and a search for sources that failed is never read as "none here".
 * - Only tiles not already held or in flight are requested; official records first, nearest the center first;
 *   queued requests for an area the user has left are dropped; slow sources do not hold back faster ones.
 * - One failing source never blocks the others. Redraws are batched.
 */
export function useReferenceData(companyId: string, view: MapView | null, enabled: boolean, hidden: Set<string>) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [discovered, setDiscovered] = useState<Record<string, DiscoveredLayer[]>>({});
  const [discovering, setDiscovering] = useState(false);
  /** Areas whose search for public sources failed: nothing can be said there about what is published. */
  const [unsearched, setUnsearched] = useState<Set<string>>(new Set());
  const [retry, setRetry] = useState(0);
  const [cloud, setCloud] = useState<CloudState | null>(null);
  const [cloudRev, setCloudRev] = useState(0);
  const [version, setVersion] = useState(0);
  const tiles = useRef(new Map<string, Tile>());
  // Map features built once per record (records are kept as received), not again on every redraw.
  const built = useRef(new WeakMap<RefRecord, GisFeature>());
  const failed = useRef(new Map<string, string>());
  const pending = useRef(new Set<string>());
  const cellsAsked = useRef(new Set<string>());
  const searching = useRef(0);
  const latest = useRef<MapView | null>(null);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [debounced, setDebounced] = useState<MapView | null>(null);

  // Batched redraw: at most every 150 ms however many tiles (or streamed layers) arrive.
  const bump = () => { if (!flushTimer.current) flushTimer.current = setTimeout(() => { flushTimer.current = null; setVersion((v) => v + 1); }, 150); };
  useEffect(() => () => { if (flushTimer.current) clearTimeout(flushTimer.current); }, []);

  // The first view is used at once; later moves wait until the map has been still for 150 ms.
  useEffect(() => {
    if (!view) return;
    if (!latest.current) { latest.current = view; setDebounced(view); return; }
    const t = setTimeout(() => { latest.current = view; setDebounced(view); }, 150);
    return () => clearTimeout(t);
  }, [view]);

  // Source catalog: the last copy (kept in this browser) is used at once so loading starts without waiting for it;
  // a fresh copy is always fetched and replaces it.
  const fetchedCatalog = useRef(false);
  useEffect(() => {
    if (!enabled || fetchedCatalog.current) return;
    fetchedCatalog.current = true;
    const valid = (c: Catalog | null): c is Catalog => !!c && Array.isArray(c.sources) && Array.isArray(c.unconnected);
    try { const kept = JSON.parse(localStorage.getItem(CATALOG_KEY) ?? 'null') as Catalog | null; if (valid(kept)) setCatalog((c) => c ?? kept); } catch { /* none kept */ }
    api<Catalog>('/api/gis/public', { method: 'POST', body: { companyId, action: 'catalog' } })
      .then((c) => {
        if (!valid(c)) { setCatalogError('The public data service gave an unexpected answer.'); return; }
        setCatalog(c); setCatalogError('');
        try { localStorage.setItem(CATALOG_KEY, JSON.stringify(c)); } catch { /* storage full */ }
      })
      .catch((e: Error) => { fetchedCatalog.current = false; setCatalogError((prev) => prev || e.message || 'The public data service could not be reached.'); });
  }, [companyId, enabled]);

  // The company's GIS Cloud connection and layers (refreshed after an admin changes them).
  // Read even when automatic loading is off, so Data sources can show and manage the connection.
  useEffect(() => {
    let live = true;
    api<CloudState>('/api/gis/public', { method: 'POST', body: { companyId, action: 'cloud_status' } })
      .then((c) => { if (live) setCloud(c && Array.isArray(c.layers) ? c : { connected: false, canManage: false, layers: [], error: 'Unexpected answer.' }); })
      .catch((e: Error) => { if (live) setCloud({ connected: false, canManage: false, layers: [], error: e.message || 'GIS Cloud status unavailable.' }); });
    return () => { live = false; };
  }, [companyId, cloudRev]);
  /** Re-reads the GIS Cloud connection and drops its loaded records, so layer changes show at once. */
  const reloadCloud = () => {
    for (const k of [...tiles.current.keys()]) if (k.startsWith('gc:')) tiles.current.delete(k);
    for (const k of [...failed.current.keys()]) if (k.startsWith('gc:')) failed.current.delete(k);
    setCloudRev((v) => v + 1);
  };

  // Every layer that could load here: registry layers plus layers discovered for the areas visited.
  const layers: LayerReq[] = useMemo(() => {
    const out: LayerReq[] = [];
    for (const s of catalog?.sources ?? []) for (const l of s.layers) out.push({ mapLayer: l.layer, id: l.id, tileZoom: l.tileZoom, minZoom: l.minZoom, coverage: l.coverage, origin: originOf(s, l.id), title: l.title, line: l.geometry !== 'point' });
    const seen = new Set<string>();
    for (const list of Object.values(discovered)) for (const d of list) {
      if (seen.has(d.id)) continue; seen.add(d.id);
      out.push({ mapLayer: d.layer, id: d.id, tileZoom: DISCOVERED_TILE_ZOOM, minZoom: DISCOVERED_MIN_ZOOM, coverage: d.extent ?? [-180, -85, 180, 85], origin: originOfDiscovered(d), title: d.title, line: d.geometry === 'line', discovered: d });
    }
    for (const l of cloud?.layers ?? []) if (l.enabled) out.push({ mapLayer: l.layer, id: `gc:${l.id}`, tileZoom: CLOUD_TILE_ZOOM, minZoom: CLOUD_MIN_ZOOM, coverage: l.extent ?? [-180, -85, 180, 85], origin: originOfCloud(l), title: `${l.mapName}: ${l.title}`, line: l.geometry === 'line', cloud: true });
    return out;
  }, [catalog, discovered, cloud]);

  const isHidden = (l: LayerReq) => hidden.has(l.origin.sourceId) || hidden.has(l.id);

  // Discovery: once per 0.2° cell, at neighborhood zoom. Near a cell's edge the screen shows two cells (four at a
  // corner): each is asked, so a town's mains never stop at a line that exists only in this program.
  useEffect(() => {
    if (!enabled || !catalog || !debounced || debounced.zoom < DISCOVERY_MIN_ZOOM) return;
    for (const { key, at } of cellsIn(debounced.bounds)) {
      if (cellsAsked.current.has(key)) continue;
      cellsAsked.current.add(key); searching.current++;
      setDiscovering(true);
      api<{ layers: DiscoveredLayer[] }>('/api/gis/public', { method: 'POST', body: { companyId, action: 'discover', at } })
        .then((r) => { if (!Array.isArray(r?.layers)) throw new Error('Unexpected answer.'); setDiscovered((d) => ({ ...d, [key]: r.layers })); setUnsearched((s) => { if (!s.has(key)) return s; const n = new Set(s); n.delete(key); return n; }); })
        .catch(() => { cellsAsked.current.delete(key); setUnsearched((s) => new Set(s).add(key)); })
        .finally(() => { if (--searching.current === 0) setDiscovering(false); });
    }
  }, [enabled, catalog, debounced, companyId, retry]);

  // Drops the oldest tiles outside the view once memory holds more than MAX_RECORDS records.
  const trim = (keep: BBox) => {
    let total = 0; for (const t of tiles.current.values()) total += t.n;
    for (const [k, t] of tiles.current) {
      if (total <= MAX_RECORDS) break;
      if (intersects(t.bbox, keep)) continue;
      tiles.current.delete(k); total -= t.n;
    }
  };

  // Tile requests for the view (and a margin around it).
  useEffect(() => {
    if (!enabled || !debounced?.street || !layers.length) return;
    const { bounds } = debounced, now = Date.now();
    const area = padded(bounds, PAD);
    const cx = (bounds[0] + bounds[2]) / 2, cy = (bounds[1] + bounds[3]) / 2;
    const want = new Map<string, { z: number; x: number; y: number; rank: number; dist: number; layers: LayerReq[] }>();
    const filled = new Map<string, number>();
    for (const l of layers) {
      if (isHidden(l) || !intersects(area, l.coverage)) continue;
      const z = tileZoomFor(l, debounced)!;
      for (const t of tilesFor(area, z, MAX_VIEW_TILES) ?? tilesFor(bounds, z, MAX_VIEW_TILES) ?? []) {
        const bb = tileBBox(z, t.x, t.y);
        if (!intersects(bb, l.coverage)) continue;
        const k = `${l.id}|${z}/${t.x}/${t.y}`;
        if (isHeld(tiles.current.get(k), now) || pending.current.has(k)) continue;
        // Slow sources (OpenStreetMap, discovered layers) go in their own requests so they never hold back official records.
        const rank = CLASS_RANK[l.origin.class] ?? 3;
        // At most LAYERS_PER_REQUEST layers in one request: the server reads only its first 80 (MAX_DISCOVERED), and a
        // dense metro tile can be touched by more, which would otherwise never be answered.
        const base = `${z}/${t.x}/${t.y}|${rank}|${l.cloud ? 'gc' : ''}`;
        const part = (filled.get(base) ?? 0);
        const gk = `${base}|${Math.floor(part / LAYERS_PER_REQUEST)}`;
        filled.set(base, part + 1);
        const g = want.get(gk) ?? { z, x: t.x, y: t.y, rank, dist: Math.hypot((bb[0] + bb[2]) / 2 - cx, (bb[1] + bb[3]) / 2 - cy), layers: [] };
        g.layers.push(l); want.set(gk, g);
      }
    }
    const jobs = [...want.values()].sort((a, b) => a.rank - b.rank || a.dist - b.dist);
    if (!jobs.length) return;
    for (const j of jobs) for (const l of j.layers) pending.current.add(`${l.id}|${j.z}/${j.x}/${j.y}`);
    bump();
    let i = 0;
    let net = jobs;
    const run = async () => {
      while (i < net.length) {
        const j = net[i++];
        const keys = j.layers.map((l) => `${l.id}|${j.z}/${j.x}/${j.y}`);
        // The user has moved on: drop requests for tiles no longer near the view, or all of them once zoomed out.
        const now = latest.current;
        const stillWanted = !!now?.street && intersects(tileBBox(j.z, j.x, j.y), padded(now.bounds, PAD));
        if (!stillWanted) { for (const k of keys) pending.current.delete(k); bump(); continue; }
        const reg = j.layers.filter((l) => !l.discovered && !l.cloud).map((l) => l.id);
        const disc = j.layers.flatMap((l) => (l.discovered ? [l.discovered] : []));
        const isCloud = j.layers.every((l) => l.cloud);
        const bbox = tileBBox(j.z, j.x, j.y);
        const answered = new Set<string>();
        let streamError = '';
        // Each layer is drawn the moment its answer arrives (streamed), not when the slowest layer of the tile is done.
        const take = (id: string, t: TileResult | undefined) => {
          const n = j.layers.findIndex((l) => l.id === id);
          if (n < 0 || !t || !Array.isArray(t.records)) return;
          tiles.current.set(keys[n], { bbox, r: t, n: t.records.length, at: Date.now() });
          failed.current.delete(keys[n]); pending.current.delete(keys[n]); answered.add(keys[n]);
          if (!j.layers[n].cloud) putTile(keys[n], t, false);
          bump();
        };
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), REQUEST_TIMEOUT);
        try {
          await apiLines('/api/gis/public', isCloud
            ? { companyId, action: 'cloud_tile', z: j.z, x: j.x, y: j.y, layers: j.layers.map((l) => l.id) }
            : { companyId, action: 'tile', z: j.z, x: j.x, y: j.y, layers: reg, discovered: disc, stream: true },
          (line) => {
            const o = line as { id?: string; r?: TileResult; results?: Record<string, TileResult>; error?: string };
            if (o.results) for (const [id, t] of Object.entries(o.results)) take(id, t);
            else if (typeof o.id === 'string') take(o.id, o.r);
            else if (typeof o.error === 'string') streamError = o.error;
          }, ctl.signal);
          if (streamError) throw new Error(streamError); // the server failed part-way: what was not sent is retried
          j.layers.forEach((_l, n) => {
            if (answered.has(keys[n])) return;
            tiles.current.set(keys[n], { bbox, r: { records: [], truncated: false, fetchedAt: new Date().toISOString(), error: 'No answer for this layer.' }, n: 0, at: Date.now() });
            failed.current.delete(keys[n]);
          });
        } catch (e) {
          // Not kept, so the next view change retries. Layers already answered stay.
          for (const k of keys) if (!answered.has(k)) failed.current.set(k, (e as Error).message);
        } finally { clearTimeout(timer); }
        for (const k of keys) pending.current.delete(k);
        trim(padded(latest.current?.bounds ?? bounds, PAD));
        bump();
      }
    };
    // Tiles kept in this browser are drawn at once. Fresh ones need no request; older ones are drawn and refreshed.
    void (async () => {
      const stored = await getTiles(jobs.flatMap((j) => j.layers.filter((l) => !l.cloud).map((l) => `${l.id}|${j.z}/${j.x}/${j.y}`)));
      if (stored.size) {
        const now = Date.now();
        for (const j of jobs) {
          const bbox = tileBBox(j.z, j.x, j.y);
          j.layers = j.layers.filter((l) => {
            const k = `${l.id}|${j.z}/${j.x}/${j.y}`;
            const st = stored.get(k);
            if (!st) return true;
            if (!tiles.current.has(k)) tiles.current.set(k, { bbox, r: st.r, n: st.r.records.length, at: now });
            if (now - Date.parse(st.r.fetchedAt) < freshFor(l.origin.class)) { pending.current.delete(k); return false; }
            return true;
          });
        }
        net = jobs.filter((j) => j.layers.length);
        bump();
      }
      for (let k = 0; k < Math.min(PARALLEL, net.length); k++) void run();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, debounced, layers, hidden, companyId, retry]);

  // Features and per-layer status for the current view.
  const { features, status, folded } = useMemo(() => {
    const features: GisFeature[] = [];
    const status: RefLayerStatus[] = [];
    const seen = new Set<string>();
    if (!enabled) return { features, status, folded: 0 };
    const byLayer = new Map<string, { k: string; t: Tile }[]>();
    for (const [k, t] of tiles.current) { const id = k.slice(0, k.indexOf('|')); (byLayer.get(id) ?? byLayer.set(id, []).get(id)!).push({ k, t }); }
    for (const l of layers) {
      const st: RefLayerStatus = { id: l.id, title: l.title, sourceId: l.origin.sourceId, layer: l.mapLayer, state: 'ok', count: 0, minZoom: l.minZoom, line: l.line, discovered: l.discovered };
      status.push(st);
      if (isHidden(l)) { st.state = 'off'; continue; }
      if (!view || !intersects(view.bounds, l.coverage)) { st.state = 'outside'; continue; }
      const z = tileZoomFor(l, view);
      if (z === null) { st.state = 'zoom'; continue; }
      const own = (byLayer.get(l.id) ?? []).filter(({ t }) => intersects(t.bbox, view.bounds));
      const errors: string[] = [];
      for (const { t } of own) {
        const r = t.r;
        if (r.error) errors.push(r.error);
        if (r.truncated) st.truncated = true;
        st.retrievedAt = r.fetchedAt;
        for (const rec of r.records) {
          if (seen.has(rec.id)) continue;
          const g = rec.g;
          if (g.t === 'p' && !(g.c[0] >= view.bounds[0] && g.c[0] <= view.bounds[2] && g.c[1] >= view.bounds[1] && g.c[1] <= view.bounds[3])) continue;
          seen.add(rec.id);
          let f = built.current.get(rec);
          if (!f) { f = toFeature(rec, l.origin, r.fetchedAt); built.current.set(rec, f); }
          features.push(f);
          st.count++;
        }
      }
      let loading = false;
      for (const t of tilesFor(view.bounds, z, MAX_VIEW_TILES) ?? []) {
        if (!intersects(tileBBox(z, t.x, t.y), l.coverage)) continue;
        const k = `${l.id}|${z}/${t.x}/${t.y}`, held = tiles.current.has(k), f = failed.current.get(k);
        // Not asked for yet (the map has just moved) counts as loading, never as "nothing here".
        if (pending.current.has(k) || (!held && !f)) loading = true;
        else if (f && !held) errors.push(f);
      }
      st.state = loading ? 'loading' : errors.length && !st.count ? 'error' : 'ok';
      if (errors.length) st.error = errors[0];
    }
    const { kept, folded } = foldDuplicates(foldCopies(features).kept);
    return { features: kept, status, folded };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, layers, view, hidden, version]);

  // Public sources of the area on screen: still being looked for, or the search failed.
  const cells = enabled && view?.street ? cellsIn(view.bounds).map((c) => c.key) : [];
  const searchFailed = cells.some((k) => unsearched.has(k)) || (!catalog && !!catalogError);
  const looking = discovering || (!searchFailed && cells.some((k) => !discovered[k]));

  // What failed is asked again while the map stays where it is; moving the map starts the count afresh.
  const tries = useRef(0);
  useEffect(() => { tries.current = 0; }, [debounced]);
  const broken = searchFailed || status.some((s) => s.state === 'error' || (s.state === 'ok' && s.error));
  useEffect(() => {
    if (!broken || !debounced?.street || tries.current >= RETRIES) return;
    const t = setTimeout(() => { tries.current++; failed.current.clear(); setRetry((n) => n + 1); }, RETRY_MS);
    return () => clearTimeout(t);
  }, [broken, debounced, retry]);

  return { catalog, catalogError, features, status, discovering: looking, searchFailed, folded, cloud, reloadCloud };
}
