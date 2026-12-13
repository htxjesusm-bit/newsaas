import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/features/billing/client';
import type { GisFeature } from '@/core/gis/types';
import {
  DISCOVERED_MIN_ZOOM, DISCOVERED_TILE_ZOOM, DISCOVERY_MIN_ZOOM, cellKey, foldDuplicates, intersects, originOf, originOfDiscovered, tileBBox, tilesFor, toFeature,
  type BBox, type Catalog, type DiscoveredLayer, type RefOrigin, type TileResult,
} from '@/core/gis/reference';

export interface MapView { bounds: BBox; zoom: number }
export type LayerState = 'off' | 'outside' | 'zoom' | 'loading' | 'ok' | 'error';
export interface RefLayerStatus {
  id: string; title: string; sourceId: string; layer: string; state: LayerState; count: number; minZoom: number;
  error?: string; truncated?: boolean; retrievedAt?: string; discovered?: DiscoveredLayer;
}

type LayerReq = { mapLayer: string; id: string; tileZoom: number; minZoom: number; coverage: BBox; origin: RefOrigin; title: string; discovered?: DiscoveredLayer };
const MAX_TILES = 600;
const PARALLEL = 4;

/**
 * Loads public reference records for the visible map area: no button, no page reload. Tiles already retrieved are
 * kept (in memory, up to MAX_TILES layer-tiles) and never requested twice; requests in flight are not repeated;
 * one failing source never blocks the others.
 */
export function useReferenceData(companyId: string, view: MapView | null, enabled: boolean, hidden: Set<string>) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [discovered, setDiscovered] = useState<Record<string, DiscoveredLayer[]>>({});
  const [discovering, setDiscovering] = useState(false);
  const [version, setVersion] = useState(0);
  const tiles = useRef(new Map<string, TileResult>());
  const pending = useRef(new Set<string>());
  const cellsAsked = useRef(new Set<string>());
  const [debounced, setDebounced] = useState<MapView | null>(null);

  useEffect(() => { const t = setTimeout(() => setDebounced(view), 300); return () => clearTimeout(t); }, [view]);

  useEffect(() => {
    if (!enabled || catalog) return;
    let live = true;
    api<Catalog>('/api/gis/public', { method: 'POST', body: { companyId, action: 'catalog' } })
      .then((c) => {
        if (!live) return;
        if (!c || !Array.isArray(c.sources) || !Array.isArray(c.unconnected)) { setCatalogError('The public data service gave an unexpected answer.'); return; }
        setCatalog(c); setCatalogError('');
      })
      .catch((e: Error) => { if (live) setCatalogError(e.message || 'The public data service could not be reached.'); });
    return () => { live = false; };
  }, [companyId, enabled, catalog]);

  // Every layer that could load here: registry layers plus layers discovered for the areas visited.
  const layers: LayerReq[] = useMemo(() => {
    const out: LayerReq[] = [];
    for (const s of catalog?.sources ?? []) for (const l of s.layers) out.push({ mapLayer: l.layer, id: l.id, tileZoom: l.tileZoom, minZoom: l.minZoom, coverage: l.coverage, origin: originOf(s, l.id), title: l.title });
    const seen = new Set<string>();
    for (const list of Object.values(discovered)) for (const d of list) {
      if (seen.has(d.id)) continue; seen.add(d.id);
      out.push({ mapLayer: d.layer, id: d.id, tileZoom: DISCOVERED_TILE_ZOOM, minZoom: DISCOVERED_MIN_ZOOM, coverage: [-180, -85, 180, 85], origin: originOfDiscovered(d), title: d.title, discovered: d });
    }
    return out;
  }, [catalog, discovered]);

  const isHidden = (l: LayerReq) => hidden.has(l.origin.sourceId) || hidden.has(l.id);

  // Discovery: once per 0.2° cell, at neighborhood zoom.
  useEffect(() => {
    if (!enabled || !catalog || !debounced || debounced.zoom < DISCOVERY_MIN_ZOOM) return;
    const [w, s, e, n] = debounced.bounds; const lat = (s + n) / 2, lng = (w + e) / 2;
    const key = cellKey(lat, lng);
    if (cellsAsked.current.has(key)) return;
    cellsAsked.current.add(key);
    setDiscovering(true);
    api<{ layers: DiscoveredLayer[] }>('/api/gis/public', { method: 'POST', body: { companyId, action: 'discover', at: [lat, lng] } })
      .then((r) => setDiscovered((d) => ({ ...d, [key]: Array.isArray(r?.layers) ? r.layers : [] })))
      .catch(() => { cellsAsked.current.delete(key); })
      .finally(() => setDiscovering(false));
  }, [enabled, catalog, debounced, companyId]);

  // Tile requests for the view.
  useEffect(() => {
    if (!enabled || !debounced || !layers.length) return;
    const { bounds, zoom } = debounced;
    const want = new Map<string, { z: number; x: number; y: number; layers: LayerReq[] }>();
    for (const l of layers) {
      if (isHidden(l) || zoom < l.minZoom || !intersects(bounds, l.coverage)) continue;
      for (const t of tilesFor(bounds, l.tileZoom) ?? []) {
        if (!intersects(tileBBox(l.tileZoom, t.x, t.y), l.coverage)) continue;
        const k = `${l.id}|${l.tileZoom}/${t.x}/${t.y}`;
        if (tiles.current.has(k) || pending.current.has(k)) continue;
        const tk = `${l.tileZoom}/${t.x}/${t.y}`;
        const g = want.get(tk) ?? { z: l.tileZoom, x: t.x, y: t.y, layers: [] };
        g.layers.push(l); want.set(tk, g);
      }
    }
    const jobs = [...want.values()];
    if (!jobs.length) return;
    for (const j of jobs) for (const l of j.layers) pending.current.add(`${l.id}|${j.z}/${j.x}/${j.y}`);
    setVersion((v) => v + 1);
    let i = 0;
    const run = async () => {
      while (i < jobs.length) {
        const j = jobs[i++];
        const reg = j.layers.filter((l) => !l.discovered).map((l) => l.id);
        const disc = j.layers.flatMap((l) => (l.discovered ? [l.discovered] : []));
        try {
          const r = await api<{ results: Record<string, TileResult> }>('/api/gis/public', { method: 'POST', body: { companyId, action: 'tile', z: j.z, x: j.x, y: j.y, layers: reg, discovered: disc } });
          for (const l of j.layers) {
            const t = r?.results?.[l.id];
            tiles.current.set(`${l.id}|${j.z}/${j.x}/${j.y}`, t && Array.isArray(t.records) ? t : { records: [], truncated: false, fetchedAt: new Date().toISOString(), error: 'No answer for this layer.' });
          }
        } catch (e) {
          // Not cached, so the next view change retries.
          for (const l of j.layers) tiles.current.set(`${l.id}|${j.z}/${j.x}/${j.y}|err`, { records: [], truncated: false, fetchedAt: new Date().toISOString(), error: (e as Error).message });
        }
        for (const l of j.layers) pending.current.delete(`${l.id}|${j.z}/${j.x}/${j.y}`);
        while (tiles.current.size > MAX_TILES) tiles.current.delete(tiles.current.keys().next().value!);
        setVersion((v) => v + 1);
      }
    };
    for (let k = 0; k < Math.min(PARALLEL, jobs.length); k++) void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, debounced, layers, hidden, companyId]);

  // Features and per-layer status for the current view.
  const { features, status, folded } = useMemo(() => {
    const features: GisFeature[] = [];
    const status: RefLayerStatus[] = [];
    const seen = new Set<string>();
    if (!enabled) return { features, status, folded: 0 };
    for (const l of layers) {
      const st: RefLayerStatus = { id: l.id, title: l.title, sourceId: l.origin.sourceId, layer: l.mapLayer, state: 'ok', count: 0, minZoom: l.minZoom, discovered: l.discovered };
      status.push(st);
      if (isHidden(l)) { st.state = 'off'; continue; }
      if (!view || !intersects(view.bounds, l.coverage)) { st.state = 'outside'; continue; }
      if (view.zoom < l.minZoom) { st.state = 'zoom'; continue; }
      const ts = tilesFor(view.bounds, l.tileZoom) ?? [];
      let loading = false; const errors: string[] = [];
      for (const t of ts) {
        const k = `${l.id}|${l.tileZoom}/${t.x}/${t.y}`;
        if (pending.current.has(k)) loading = true;
        const failed = tiles.current.get(`${k}|err`);
        const r = tiles.current.get(k);
        if (failed && !r) errors.push(failed.error!);
        if (!r) continue;
        if (r.error) errors.push(r.error);
        if (r.truncated) st.truncated = true;
        st.retrievedAt = r.fetchedAt;
        for (const rec of r.records) {
          if (seen.has(rec.id)) continue; seen.add(rec.id);
          const g = rec.g;
          const inView = g.t === 'p' ? g.c[0] >= view.bounds[0] && g.c[0] <= view.bounds[2] && g.c[1] >= view.bounds[1] && g.c[1] <= view.bounds[3] : true;
          if (!inView) continue;
          features.push(toFeature(rec, l.origin, r.fetchedAt));
          st.count++;
        }
      }
      st.state = loading ? 'loading' : errors.length ? (st.count ? 'ok' : 'error') : 'ok';
      if (errors.length) st.error = errors[0];
    }
    const { kept, folded } = foldDuplicates(features);
    return { features: kept, status, folded };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, layers, view, hidden, version]);

  return { catalog, catalogError, features, status, discovering, folded };
}
