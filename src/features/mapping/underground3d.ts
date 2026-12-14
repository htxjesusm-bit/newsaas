/**
 * Underground utilities as 3D pipes beneath the map's terrain (3D mode, street level).
 *
 * A MapLibre custom layer drawn with three.js in the map's own WebGL context. Every pipe follows its record's route;
 * its vertical position comes from pipeVertical (vertical.ts): record depths or rim-minus-invert differences under the
 * terrain model's ground, never an invented number. Estimated (typical-depth) pipes are drawn translucent.
 *
 * Performance: only lines in (and near) the visible area are built, segments are GPU-instanced cylinders with
 * instanced joints, built geometry is cached per record, nothing is built below street level (the flat map lines
 * serve there), and cylinders are coarser until close zoom.
 *
 * Depth is never stretched: the terrain has exaggeration 1, and pipes are drawn through the ground (an X-ray view) so
 * they can be seen at all; the flat line on the surface is the surface reference, and cutaway mode dims the ground
 * and draws a drop line from the surface to each pipe.
 */
import * as THREE from 'three';
import * as maplibregl from 'maplibre-gl';
import { pipeVertical, BASIS_LABEL, type PipeVertical } from '@/core/gis/vertical';
import { FT_PER_M } from '@/core/gis/depth';
import type { GisFeature, LatLng } from '@/core/gis/types';
import { PIPES_MIN_ZOOM } from './pipesZoom';

export const UNDERGROUND_LAYER = 'underground-3d';
const DETAIL_ZOOM = 18;
const MAX_SEGMENTS = 40_000;
/** Pipes thinner than this are drawn at this size so they can be seen and picked (stated sizes stay in the panel). */
const MIN_DRAW_RADIUS = 0.06;
/** Long straight runs are split so the pipe follows the ground between vertices. */
const DENSIFY_M = 12;

export interface PipeInfo { id: string; name: string; vertical: PipeVertical; coverFt?: [number, number] }
export interface UndergroundOptions {
  colorOf: (f: GisFeature) => string;
}

interface Built {
  key: string;
  info: PipeInfo;
  estimated: boolean;
  color: THREE.Color;
  /** Local positions (meters east, north, up from the origin) of the center line. */
  pts: THREE.Vector3[];
  /** Ground under each point (for drop lines). */
  ground: number[];
  radius: number;
}

const lngLat = (p: LatLng): [number, number] => [p[1], p[0]];

function densify(path: LatLng[]): LatLng[] {
  const out: LatLng[] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const d = Math.hypot((b[1] - a[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180), (b[0] - a[0]) * 110540);
    const n = Math.min(50, Math.floor(d / DENSIFY_M));
    for (let k = 1; k <= n; k++) { const t = k / (n + 1); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    out.push(b);
  }
  return out;
}

export class UndergroundLayer implements maplibregl.CustomLayerInterface {
  readonly id = UNDERGROUND_LAYER;
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  private map!: maplibregl.Map;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private origin = new maplibregl.MercatorCoordinate(0.5, 0.5, 0);
  private scale = 1;
  private modelMatrix = new THREE.Matrix4();
  private clip = new THREE.Matrix4();
  private group = new THREE.Group();
  private features: GisFeature[] = [];
  private points: GisFeature[] = [];
  private cache = new Map<string, Built>();
  private built: Built[] = [];
  /** Segment index → built pipe, for picking. */
  private segOwner: Built[] = [];
  private segEnds: [THREE.Vector3, THREE.Vector3][] = [];
  private selectedId?: string;
  private cutaway = false;
  private timer = 0;
  private radial = 8;
  /** What is drawn now, for tests and the status line. */
  stats = { pipes: 0, segments: 0, estimated: 0, recorded: 0, waitingForTerrain: 0 };
  onChange?: (stats: UndergroundLayer['stats']) => void;

  constructor(private opts: UndergroundOptions) {}

  onAdd(map: maplibregl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
    this.renderer.autoClear = false;
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(0.4, -0.6, 1);
    this.scene.add(sun);
    this.scene.add(this.group);
    map.on('moveend', this.schedule);
    map.on('sourcedata', this.onSource);
    this.schedule();
  }

  onRemove() {
    this.map.off('moveend', this.schedule);
    this.map.off('sourcedata', this.onSource);
    clearTimeout(this.timer);
    this.clearGroup();
    this.renderer.dispose();
  }

  private onSource = (e: maplibregl.MapSourceDataEvent) => { if (e.sourceId === 'dem' && e.isSourceLoaded) this.schedule(); };
  private schedule = () => { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.rebuild(), 120); };

  /** Lines to draw, and every loaded record (structures at pipe ends may lie just outside the view). */
  setData(features: GisFeature[], context: GisFeature[] = features) {
    this.features = features.filter((f) => f.geometry.kind === 'line');
    this.points = context.filter((f) => f.geometry.kind === 'point');
    this.cache.clear();
    this.schedule();
  }
  setSelected(id?: string) { if (id !== this.selectedId) { this.selectedId = id; this.rebuildMeshes(); } }
  setCutaway(on: boolean) { if (on !== this.cutaway) { this.cutaway = on; this.rebuildMeshes(); } }
  info(id: string): PipeInfo | undefined { return this.built.find((b) => b.info.id === id)?.info; }
  /** What is drawn, per pipe: its basis, the ground and pipe-center heights at each point, and the drawn radius
   * (meters). Read by the browser tests and useful when checking a record. */
  snapshot() {
    return {
      selectedId: this.selectedId, cutaway: this.cutaway, meshes: this.group.children.length,
      pipes: this.built.map((b) => ({ id: b.info.id, basis: b.info.vertical.basis, ground: [...b.ground], center: b.pts.map((p) => p.z), radius: b.radius, diameterM: b.info.vertical.diameterM })),
    };
  }
  /** Screen position (CSS pixels) of a pipe's center line at a point index, as last drawn. */
  screenOf(id: string, index: number): { x: number; y: number } | null {
    const b = this.built.find((x) => x.info.id === id);
    const p = b?.pts[index];
    if (!p) return null;
    const v = new THREE.Vector4(p.x, p.y, p.z, 1).applyMatrix4(this.clip);
    if (v.w <= 0) return null;
    const c = this.map.getCanvas();
    return { x: ((v.x / v.w + 1) / 2) * c.clientWidth, y: ((1 - v.y / v.w) / 2) * c.clientHeight };
  }

  /** Ground-relative build of every underground line near the view. Terrain tiles still loading are retried. */
  private rebuild() {
    const m = this.map;
    if (!m || !m.getTerrain() || m.getZoom() < PIPES_MIN_ZOOM) { this.built = []; this.rebuildMeshes(); return; }
    const b = m.getBounds();
    const padX = (b.getEast() - b.getWest()) * 0.3, padY = (b.getNorth() - b.getSouth()) * 0.3;
    const box = [b.getWest() - padX, b.getSouth() - padY, b.getEast() + padX, b.getNorth() + padY];
    const c = m.getCenter();
    this.origin = maplibregl.MercatorCoordinate.fromLngLat(c, 0);
    this.scale = this.origin.meterInMercatorCoordinateUnits();
    this.radial = m.getZoom() >= DETAIL_ZOOM ? 16 : 8;
    const out: Built[] = [];
    let waiting = 0, segs = 0;
    for (const f of this.features) {
      if (f.geometry.kind !== 'line') continue;
      const path = f.geometry.path;
      if (!path.some((p) => p[1] >= box[0] && p[1] <= box[2] && p[0] >= box[1] && p[0] <= box[3])) continue;
      const dense = densify(path);
      const ground = dense.map((p) => this.groundAt(p));
      if (ground.some((g) => g === null)) { waiting++; continue; }
      const g = ground as number[];
      const key = `${f.id}|${g.map((x) => x.toFixed(1)).join(',')}`;
      let item = this.cache.get(f.id);
      if (!item || item.key !== key) {
        const v = pipeVertical({ ...f, geometry: { kind: 'line', path: dense } }, this.points);
        if (!v) continue;
        const z = v.centerZ(g);
        item = {
          key, estimated: v.basis === 'estimated', color: new THREE.Color(this.opts.colorOf(f)), radius: Math.max(MIN_DRAW_RADIUS, v.diameterM / 2), ground: g, pts: [],
          info: { id: f.id, name: f.name, vertical: v, coverFt: v.coverM ? [v.coverM[0] * FT_PER_M, v.coverM[1] * FT_PER_M] : undefined },
        };
        item.pts = dense.map((p, i) => this.local(p, z[i]));
        this.cache.set(f.id, item);
      } else {
        // Same record and ground: only re-placed around the new origin.
        const zs = item.pts.map((q) => q.z);
        item.pts = dense.map((p, i) => this.local(p, zs[i]));
      }
      segs += item.pts.length - 1;
      if (segs > MAX_SEGMENTS) break;
      out.push(item);
    }
    this.built = out;
    this.stats = { pipes: out.length, segments: segs, estimated: out.filter((x) => x.estimated).length, recorded: out.filter((x) => !x.estimated).length, waitingForTerrain: waiting };
    this.rebuildMeshes();
    this.onChange?.(this.stats);
    if (waiting) { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.rebuild(), 600); }
  }

  /** Ground elevation (m) where elevation data has loaded, else null: the plain query answers 0 for want of data,
   * which would put pipes relative to sea level. */
  private groundAt(p: LatLng): number | null {
    const t = this.map.terrain;
    if (!t) return null;
    const tileZoom = (this.map as unknown as { transform?: { tileZoom?: number } }).transform?.tileZoom ?? Math.floor(this.map.getZoom());
    const r = t.getElevationAndDEMStateForLngLat(new maplibregl.LngLat(p[1], p[0]), tileZoom);
    return r.demState === 'loaded' ? r.elevation : null;
  }

  private local(p: LatLng, alt: number): THREE.Vector3 {
    const mc = maplibregl.MercatorCoordinate.fromLngLat(lngLat(p), 0);
    return new THREE.Vector3((mc.x - this.origin.x) / this.scale, -(mc.y - this.origin.y) / this.scale, alt);
  }

  private clearGroup() {
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
    }
  }

  private rebuildMeshes() {
    if (!this.renderer) return;
    this.clearGroup();
    this.segOwner = [];
    this.segEnds = [];
    const sel = this.built.filter((b) => b.info.id === this.selectedId);
    const solid = this.built.filter((b) => !b.estimated), est = this.built.filter((b) => b.estimated);
    const opacity = { solid: this.cutaway ? 1 : 0.9, est: this.cutaway ? 0.6 : 0.42 };
    this.addPipes(solid, opacity.solid, false);
    this.addPipes(est, opacity.est, false);
    if (sel.length) this.addPipes(sel, 0.45, true);
    if (this.cutaway) this.addDropLines();
    this.map.triggerRepaint();
  }

  private addPipes(items: Built[], opacity: number, highlight: boolean) {
    if (!items.length) return;
    const n = items.reduce((s, b) => s + b.pts.length - 1, 0);
    const j = items.reduce((s, b) => s + b.pts.length, 0);
    const mat = new THREE.MeshLambertMaterial({ transparent: opacity < 1, opacity, depthWrite: opacity >= 0.6, color: highlight ? 0xffffff : 0xffffff, emissive: highlight ? 0xffffff : 0x000000, emissiveIntensity: highlight ? 0.6 : 0 });
    const cyl = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, this.radial, 1, true), mat, n);
    const jnt = new THREE.InstancedMesh(new THREE.SphereGeometry(1, this.radial, Math.max(4, this.radial / 2)), mat.clone(), j);
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), mtx = new THREE.Matrix4(), dir = new THREE.Vector3(), mid = new THREE.Vector3(), s = new THREE.Vector3();
    let ci = 0, ji = 0;
    for (const b of items) {
      const r = highlight ? b.radius * 1.45 + 0.04 : b.radius;
      const color = highlight ? new THREE.Color(0xffffff) : b.color;
      for (let i = 0; i < b.pts.length; i++) {
        mtx.compose(b.pts[i], q.identity(), s.set(r, r, r));
        jnt.setMatrixAt(ji, mtx); jnt.setColorAt(ji++, color);
        if (i === 0) continue;
        const a = b.pts[i - 1], c = b.pts[i];
        dir.subVectors(c, a);
        const len = dir.length();
        if (len < 1e-6) { cyl.setMatrixAt(ci, mtx.makeScale(0, 0, 0)); cyl.setColorAt(ci++, color); continue; }
        q.setFromUnitVectors(up, dir.normalize());
        mid.addVectors(a, c).multiplyScalar(0.5);
        mtx.compose(mid, q, s.set(r, len, r));
        cyl.setMatrixAt(ci, mtx); cyl.setColorAt(ci++, color);
        if (!highlight) { this.segOwner.push(b); this.segEnds.push([a, c]); }
      }
    }
    cyl.instanceMatrix.needsUpdate = true; jnt.instanceMatrix.needsUpdate = true;
    cyl.frustumCulled = false; jnt.frustumCulled = false; // positions are in local meters; the map culls by viewport
    cyl.renderOrder = highlight ? 2 : opacity < 1 ? 1 : 0; jnt.renderOrder = cyl.renderOrder;
    this.group.add(cyl, jnt);
  }

  /** Cutaway: a vertical line from the surface down to the top of the pipe at each end and every ~60 m. */
  private addDropLines() {
    const pos: number[] = [];
    for (const b of this.built) {
      const every = Math.max(1, Math.round(60 / DENSIFY_M));
      b.pts.forEach((p, i) => {
        if (i !== 0 && i !== b.pts.length - 1 && i % every) return;
        pos.push(p.x, p.y, b.ground[i], p.x, p.y, p.z + b.radius);
      });
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
    lines.frustumCulled = false;
    this.group.add(lines);
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, options: maplibregl.CustomRenderMethodInput) {
    if (!this.built.length) return;
    this.modelMatrix.makeTranslation(this.origin.x, this.origin.y, 0).scale(new THREE.Vector3(this.scale, -this.scale, this.scale));
    // Mercator 0..1 to clip space (MapLibre's matrix for simple mercator custom layers).
    this.clip.fromArray(options.defaultProjectionData.mainMatrix as unknown as number[]).multiply(this.modelMatrix);
    this.camera.projectionMatrix.copy(this.clip);
    this.camera.projectionMatrixInverse.copy(this.clip).invert();
    this.renderer.resetState();
    // Pipes are underground: they are drawn through the ground (their own depth order kept), never hidden by it.
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);
  }

  /** The pipe nearest a screen point (CSS pixels), within a few pixels: nearest on screen, then nearest the eye. */
  pick(pt: { x: number; y: number }, tolerancePx = 8): PipeInfo | undefined {
    if (!this.segEnds.length) return undefined;
    const canvas = this.map.getCanvas();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const v = new THREE.Vector4();
    const toScreen = (p: THREE.Vector3) => { v.set(p.x, p.y, p.z, 1).applyMatrix4(this.clip); return v.w > 0 ? { x: ((v.x / v.w + 1) / 2) * w, y: ((1 - v.y / v.w) / 2) * h, d: v.z / v.w } : null; };
    let best: { d2: number; depth: number; b: Built } | undefined;
    this.segEnds.forEach(([a, c], i) => {
      const A = toScreen(a), C = toScreen(c);
      if (!A || !C) return;
      const dx = C.x - A.x, dy = C.y - A.y, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((pt.x - A.x) * dx + (pt.y - A.y) * dy) / L)) : 0;
      const ex = A.x + dx * t - pt.x, ey = A.y + dy * t - pt.y, d2 = ex * ex + ey * ey;
      const depth = A.d + (C.d - A.d) * t;
      if (d2 > tolerancePx * tolerancePx) return;
      if (!best || d2 < best.d2 - 4 || (Math.abs(d2 - best.d2) <= 4 && depth < best.depth)) best = { d2, depth, b: this.segOwner[i] };
    });
    return best?.b.info;
  }
}

/** One-line description of a pipe's vertical position, for tooltips and the details panel. */
export function describeVertical(info: PipeInfo): string {
  const v = info.vertical;
  const cover = info.coverFt ? (Math.abs(info.coverFt[0] - info.coverFt[1]) < 0.15 ? `${info.coverFt[0].toFixed(1)} ft` : `${info.coverFt[0].toFixed(1)}–${info.coverFt[1].toFixed(1)} ft`) : undefined;
  return `${BASIS_LABEL[v.basis]}${cover ? ` · top of pipe ${cover} deep` : ''}`;
}
