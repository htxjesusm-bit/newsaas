import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/features/billing/client';
import { estimatePipes, type EstimateKind, type EstimateTile } from '@/core/gis/estimatedPipes';
import { ESTIMATE_VERSION } from '@/core/gis/serviceLines';
import { intersects, tileBBox, tilesFor } from '@/core/gis/reference';
import type { GisFeature } from '@/core/gis/types';
import type { MapView } from './useReferenceData';

const Z = 16, MAX_TILES = 24, KEEP = 120, PARALLEL = 4, RETRY_MS = 30_000, TOGETHER_MS = 400;

/**
 * Estimated pipes for the streets and homes on screen (src/core/gis/estimatedPipes.ts). They are returned apart from
 * the public records, for drawing only: never counted, screened for conflicts, exported or given to the AI.
 * `ready`: utilities whose real records have finished loading here.
 */
export function useEstimates(companyId: string, view: MapView | null, enabled: boolean, records: GisFeature[], ready: Record<EstimateKind, boolean>) {
  const tiles = useRef(new Map<string, EstimateTile>());
  const pending = useRef(new Set<string>());
  const failed = useRef(new Map<string, number>());
  /** Utilities whose records were in when a tile was on screen: its estimates then stay while other tiles load. */
  const settled = useRef(new Map<string, Record<EstimateKind, boolean>>());
  const latest = useRef(view); latest.current = view;
  const [version, setVersion] = useState(0);
  const [again, setAgain] = useState(0);
  const active = enabled && !!view?.street;
  /** Every change redraws the whole map, which is slow in 3D: tiles that arrive close together are shown together. */
  const showing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useRef(() => { showing.current ??= setTimeout(() => { showing.current = undefined; setVersion((v) => v + 1); }, TOGETHER_MS); });
  useEffect(() => () => { clearTimeout(showing.current); showing.current = undefined; }, []);

  useEffect(() => {
    if (!active || !view) return;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const start = setTimeout(() => {
      const now = Date.now();
      const want = (tilesFor(view.bounds, Z, MAX_TILES) ?? []).filter((t) => { const k = `${Z}/${t.x}/${t.y}`; return !tiles.current.has(k) && !pending.current.has(k) && now - (failed.current.get(k) ?? 0) >= RETRY_MS; });
      for (const t of want) pending.current.add(`${Z}/${t.x}/${t.y}`);
      let i = 0;
      const run = async () => {
        while (i < want.length) {
          const { x, y } = want[i++], k = `${Z}/${x}/${y}`, on = latest.current;
          if (!on?.street || !intersects(tileBBox(Z, x, y), on.bounds)) { pending.current.delete(k); continue; }
          try {
            const r = await api<{ tile: EstimateTile }>('/api/gis/public', { method: 'POST', body: { companyId, action: 'estimate', v: ESTIMATE_VERSION, z: Z, x, y } });
            if (r?.tile?.v !== ESTIMATE_VERSION || !Array.isArray(r.tile.streets) || !Array.isArray(r.tile.homes) || !Array.isArray(r.tile.blocks)) throw new Error('Unexpected answer.');
            tiles.current.set(k, r.tile); failed.current.delete(k); show.current();
            if (tiles.current.size > KEEP) tiles.current.delete(tiles.current.keys().next().value!);
          } catch { failed.current.set(k, Date.now()); }
          pending.current.delete(k);
        }
      };
      void Promise.all(Array.from({ length: PARALLEL }, run)).then(() => { if (want.some((t) => failed.current.has(`${Z}/${t.x}/${t.y}`))) retry = setTimeout(() => setAgain((n) => n + 1), RETRY_MS); });
    }, 250);
    return () => { clearTimeout(start); clearTimeout(retry); };
  }, [active, view, companyId, again]);

  const { water, sewer, storm } = ready;
  return useMemo(() => {
    const features: GisFeature[] = []; let own = 0;
    if (!active || !view) return { features, own };
    for (const t of tiles.current.values()) {
      if (!intersects(t.bbox, view.bounds)) continue;
      const was = settled.current.get(t.key), now = { water: water || !!was?.water, sewer: sewer || !!was?.sewer, storm: storm || !!was?.storm };
      settled.current.set(t.key, now);
      features.push(...estimatePipes(t, records, now));
      for (const h of t.homes) if ((!h.w || !h.u) && h.c[0] >= view.bounds[0] && h.c[0] <= view.bounds[2] && h.c[1] >= view.bounds[1] && h.c[1] <= view.bounds[3]) own++;
    }
    /** `own`: homes in view outside a water service area, or outside every urban area and town, which mostly have a well or septic system. */
    return { features, own };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, view, records, water, sewer, storm, version]);
}
