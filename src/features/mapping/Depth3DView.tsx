import { utilityColor } from '@/core/gis/utilityKind';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { LAYER_BY_ID } from '@/core/gis/meta';
import { depthOf, FT_PER_M } from '@/core/gis/depth';
import type { GisFeature, LatLng } from '@/core/gis/types';

type BBox = [number, number, number, number];
interface Item { pts: [number, number][]; depthM: number; estimated: boolean; color: string; point: boolean; name: string }

const MAX_ITEMS = 4000;

/** Local meters east/north of the box center. */
function toLocal(bounds: BBox) {
  const cx = (bounds[0] + bounds[2]) / 2, cy = (bounds[1] + bounds[3]) / 2;
  const kx = Math.cos((cy * Math.PI) / 180) * 111320, ky = 110540;
  return (p: LatLng): [number, number] => [(p[1] - cx) * kx, (p[0] - cy) * ky];
}
const inBox = (p: LatLng, b: BBox) => p[1] >= b[0] && p[1] <= b[2] && p[0] >= b[1] && p[0] <= b[3];

export function buildItems(features: GisFeature[], bounds: BBox): { items: Item[]; skipped: number; recorded: number; estimated: number } {
  const local = toLocal(bounds);
  const items: Item[] = [];
  let skipped = 0, recorded = 0, estimated = 0;
  for (const f of features) {
    const g = f.geometry;
    const path = g.kind === 'line' ? g.path : g.kind === 'point' ? [g.at] : null;
    if (!path || !path.some((p) => inBox(p, bounds))) continue;
    const d = depthOf(f);
    if (!d) { skipped++; continue; }
    if (items.length >= MAX_ITEMS) break;
    d.kind === 'estimated' ? estimated++ : recorded++;
    items.push({ pts: path.map(local), depthM: d.ft / FT_PER_M, estimated: d.kind === 'estimated', color: utilityColor(f) ?? LAYER_BY_ID[f.layer]?.color ?? '#a1a1aa', point: g.kind === 'point', name: f.name });
  }
  return { items, skipped, recorded, estimated };
}

/** A simple rotatable 3D view of underground assets in the current map view, placed at recorded or estimated depth. */
export function Depth3DView({ features, bounds, onClose }: { features: GisFeature[]; bounds: BBox; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [yaw, setYaw] = useState(-30);
  const [pitch, setPitch] = useState(55);
  const [exag, setExag] = useState(20);
  const data = useMemo(() => buildItems(features, bounds), [features, bounds]);
  const local = useMemo(() => toLocal(bounds), [bounds]);
  const drag = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth, H = c.clientHeight;
    c.width = W * dpr; c.height = H * dpr;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // Frame the assets themselves (padded), not the whole map view, so short runs are not tiny.
    let [x0, y0] = local([bounds[1], bounds[0]]), [x1, y1] = local([bounds[3], bounds[2]]);
    if (data.items.length) {
      const xs = data.items.flatMap((it) => it.pts.map((p) => p[0])), ys = data.items.flatMap((it) => it.pts.map((p) => p[1]));
      const pad = Math.max(20, 0.15 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)));
      x0 = Math.max(x0, Math.min(...xs) - pad); x1 = Math.min(x1, Math.max(...xs) + pad); y0 = Math.max(y0, Math.min(...ys) - pad); y1 = Math.min(y1, Math.max(...ys) + pad);
    }
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const half = Math.max(x1 - x0, y1 - y0) / 2 || 1;
    const scale = (Math.min(W, H) * 0.42) / half;
    const ty = (yaw * Math.PI) / 180, tp = (pitch * Math.PI) / 180;
    const proj = (x0_: number, y0_: number, z: number): [number, number] => {
      const x = x0_ - mx, y = y0_ - my;
      const rx = x * Math.cos(ty) - y * Math.sin(ty);
      const ry = x * Math.sin(ty) + y * Math.cos(ty);
      return [W / 2 + rx * scale, H * 0.42 - ry * Math.cos(tp) * scale - z * exag * Math.sin(tp) * scale];
    };
    // Items, deepest first, below a translucent ground plane.
    const sorted = [...data.items].sort((a, b) => b.depthM - a.depthM);
    for (const it of sorted) {
      const z = -it.depthM;
      ctx.strokeStyle = it.color; ctx.fillStyle = it.color; ctx.lineWidth = 2;
      ctx.setLineDash(it.estimated ? [6, 4] : []);
      if (it.point) { const [sx, sy] = proj(it.pts[0][0], it.pts[0][1], z); ctx.beginPath(); ctx.arc(sx, sy, 3, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.beginPath(); it.pts.forEach(([x, y], i) => { const [sx, sy] = proj(x, y, z); i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }); ctx.stroke(); }
      // Leader from the surface to the asset at its first vertex.
      ctx.setLineDash([]); ctx.strokeStyle = 'rgba(160,160,170,0.45)'; ctx.lineWidth = 1;
      const [ax, ay] = proj(it.pts[0][0], it.pts[0][1], 0), [bx, by] = proj(it.pts[0][0], it.pts[0][1], z);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
    ctx.setLineDash([]);
    const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => proj(x, y, 0));
    ctx.fillStyle = 'rgba(120,140,110,0.22)'; ctx.strokeStyle = 'rgba(120,140,110,0.8)'; ctx.lineWidth = 1;
    ctx.beginPath(); corners.forEach(([sx, sy], i) => (i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy))); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(200,200,210,0.9)'; ctx.font = '11px sans-serif'; ctx.fillText(`Ground surface (flat: no terrain data) · area shown about ${Math.round((x1 - x0) * FT_PER_M)} × ${Math.round((y1 - y0) * FT_PER_M)} ft`, 12, H - 12);
  }, [data, yaw, pitch, exag, bounds, local]);

  return (
    <Modal title="3D depth view" onClose={onClose}>
      <div className="gdepth3d">
        <canvas ref={canvas} className="gdepth3d__c" data-testid="depth3d-canvas" aria-label="Underground assets in 3D"
          onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, yaw, pitch }; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { const d = drag.current; if (!d) return; setYaw(d.yaw + (e.clientX - d.x) * 0.4); setPitch(Math.max(5, Math.min(89, d.pitch + (e.clientY - d.y) * 0.3))); }}
          onPointerUp={() => { drag.current = null; }} />
        <div className="gform__row">
          <label className="gfield">Rotate<input type="range" min={-180} max={180} value={Math.round(yaw)} onChange={(e) => setYaw(Number(e.target.value))} /></label>
          <label className="gfield">Tilt<input type="range" min={5} max={89} value={Math.round(pitch)} onChange={(e) => setPitch(Number(e.target.value))} /></label>
          <label className="gfield">Vertical exaggeration ×{exag}<input type="range" min={1} max={60} value={exag} onChange={(e) => setExag(Number(e.target.value))} /></label>
        </div>
        <p className="gsub" data-testid="depth3d-summary">
          {data.items.length ? `${data.recorded} at a recorded depth (solid), ${data.estimated} at an estimated typical depth for their type (dashed).` : 'No underground assets in this view.'}
          {data.skipped ? ` ${data.skipped} surface or overhead assets (or with placement not stated) are not drawn.` : ''}
          {data.items.length >= MAX_ITEMS ? ` Showing the first ${MAX_ITEMS}; zoom in for all.` : ''}
        </p>
        <p className="gwarn">Depths are exaggerated ×{exag}. Estimated depths are typical values, not measurements: confirm locations and depths with 811 and the owner before digging.</p>
      </div>
    </Modal>
  );
}
