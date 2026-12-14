/**
 * Underground utilities as 3D pipes beneath the map's terrain (3D mode).
 *
 * A MapLibre custom layer drawn with three.js in the map's own WebGL context. Every underground line (drawsAsPipe in
 * vertical.ts) is a tube that follows its record's route; its height comes from pipeVertical: record depths or
 * rim-minus-invert differences below the terrain model's ground, never an invented number. Pipes without a depth on
 * record are drawn at a typical depth for their type and banded, so an estimate never looks like a measurement.
 * In 3D the flat lines of these records are not drawn at all (MapCanvas); these pipes replace them.
 *
 * Heights: MapLibre's main matrix takes heights in meters above sea level (mercator units), the same reference as
 * its terrain, so a pipe's center is ground elevation (from loaded elevation data only, never the 0 the plain query
 * gives before data arrives) minus its depth. Terrain exaggeration is 1, so depths are never stretched.
 *
 * Drawing is depth-tested against the terrain and buildings. Pipes are underground, so the ground is in front of
 * them: they are drawn where the ground hides them, tinted and partly see-through, with the imagery over them, the
 * way the ground is seen through. Any part of a pipe above the ground would be drawn plainly (and the tests check no
 * pipe reaches the surface). The Underground (cutaway) view dims the ground and draws the pipes at full strength with
 * drop lines from the surface.
 *
 * Performance: only lines in (and near) the view are built; segments are GPU-instanced cylinders (and joints at
 * street level); geometry is cached per record; zoomed out, routes are split less and cylinders are coarser.
 */
import * as THREE from 'three';
import * as maplibregl from 'maplibre-gl';
import { pipeVertical, drawsAsPipe, BASIS_LABEL, type PipeVertical } from '@/core/gis/vertical';
import { FT_PER_M } from '@/core/gis/depth';
import type { GisFeature, LatLng } from '@/core/gis/types';

export const UNDERGROUND_LAYER = 'underground-3d';
const DETAIL_ZOOM = 18;
const JOINT_ZOOM = 15;
const MAX_SEGMENTS = 60_000;
/** Pipes thinner than this are drawn at this size so they can be seen and picked. */
const MIN_DRAW_RADIUS = 0.06;
/** Pipes are drawn at least this many screen pixels across (a display size, said so in the panel). */
const MIN_PIXELS = 5;
/** Length of each band on an estimated pipe, in screen pixels (and at least 2 m). */
const BAND_PX = 10;

export interface PipeInfo { id: string; name: string; vertical: PipeVertical; coverFt?: [number, number]; drawnRadiusM: number }
export interface UndergroundOptions { colorOf: (f: GisFeature) => string }

interface Built {
  key: string;
  info: PipeInfo;
  estimated: boolean;
  color: THREE.Color;
  /** Local positions (meters east, north, up from the origin) of the center line. */
  pts: THREE.Vector3[];
  /** Ground under each point. */
  ground: number[];
  /** Geographic position of each point. */
  at: LatLng[];
  radius: number;
}

const lngLat = (p: LatLng): [number, number] => [p[1], p[0]];
const metersBetween = (a: LatLng, b: LatLng) => Math.hypot((b[1] - a[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180), (b[0] - a[0]) * 110540);

/** Splits long runs (so the pipe follows the ground between vertices) at most every `step` meters. */
function densify(path: LatLng[], step: number): LatLng[] {
  const out: LatLng[] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const n = Math.min(4000, Math.floor(metersBetween(a, b) / step));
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
  /** Densified route and vertical placement per record and spacing (cleared when the records change). */
  private cache = new Map<string, { dense: LatLng[]; v: PipeVertical }>();
  private built: Built[] = [];
  /** Segment index → built pipe, for picking. */
  private segOwner: Built[] = [];
  private segEnds: [THREE.Vector3, THREE.Vector3, number][] = [];
  private selectedId?: string;
  private cutaway = false;
  private timer = 0;
  private retries = 0;
  private sig = '';
  private radial = 8;
  private mpp = 1;
  /** What is drawn now, for tests and the status line. */
  stats = { pipes: 0, segments: 0, estimated: 0, recorded: 0, waitingForTerrain: 0 };
  onChange?: (stats: UndergroundLayer['stats']) => void;

  constructor(private opts: UndergroundOptions) {}

  onAdd(map: maplibregl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
    this.renderer.autoClear = false;
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.5);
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
  private schedule = () => { this.retries = 0; clearTimeout(this.timer); this.timer = window.setTimeout(() => this.rebuild(), 120); };

  /** Lines to draw, and every loaded record (structures at pipe ends may lie just outside the view). */
  setData(features: GisFeature[], context: GisFeature[] = features) {
    this.features = features.filter(drawsAsPipe);
    this.points = context.filter((f) => f.geometry.kind === 'point');
    this.cache.clear();
    this.sig = '';
    this.schedule();
  }
  setSelected(id?: string) { if (id !== this.selectedId) { this.selectedId = id; this.rebuildMeshes(); } }
  setCutaway(on: boolean) { if (on !== this.cutaway) { this.cutaway = on; this.rebuildMeshes(); } }
  info(id: string): PipeInfo | undefined { return this.built.find((b) => b.info.id === id)?.info; }

  /** Ground elevation (m) where elevation data has loaded, else null: the plain query answers 0 for want of data,
   * which would put pipes relative to sea level. */
  private groundAt(p: LatLng): number | null {
    const t = this.map.terrain;
    if (!t) return null;
    const tileZoom = (this.map as unknown as { transform?: { tileZoom?: number } }).transform?.tileZoom ?? Math.floor(this.map.getZoom());
    const r = t.getElevationAndDEMStateForLngLat(new maplibregl.LngLat(p[1], p[0]), tileZoom);
    return r.demState === 'loaded' ? r.elevation : null;
  }

  /** Builds every underground line near the view. Lines whose ground has not loaded are retried. */
  private rebuild() {
    const m = this.map;
    if (!m || !m.getTerrain()) { this.built = []; this.sig = ''; this.rebuildMeshes(); return; }
    const zoom = m.getZoom();
    const b = m.getBounds();
    const padX = (b.getEast() - b.getWest()) * 0.3, padY = (b.getNorth() - b.getSouth()) * 0.3;
    const box = [b.getWest() - padX, b.getSouth() - padY, b.getEast() + padX, b.getNorth() + padY];
    const c = m.getCenter();
    this.origin = maplibregl.MercatorCoordinate.fromLngLat(c, 0);
    this.scale = this.origin.meterInMercatorCoordinateUnits();
    this.mpp = (40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / (512 * 2 ** zoom);
    this.radial = zoom >= DETAIL_ZOOM ? 16 : zoom >= JOINT_ZOOM ? 10 : 6;
    const step = Math.max(12, this.mpp * 40);
    const band = Math.max(2, this.mpp * BAND_PX);
    // At least a few pixels wide at every zoom (a display size; the record's diameter is shown in the panel).
    const minR = Math.max(MIN_DRAW_RADIUS, (this.mpp * MIN_PIXELS) / 2);
    const out: Built[] = [];
    let waiting = 0, segs = 0;
    const inBox = (p: LatLng) => p[1] >= box[0] && p[1] <= box[2] && p[0] >= box[1] && p[0] <= box[3];
    for (const f of this.features) {
      if (f.geometry.kind !== 'line' || segs > MAX_SEGMENTS) continue;
      const path = f.geometry.path;
      // The route's extent against the view (a long run can cross the view with no vertex in it).
      let w = Infinity, so = Infinity, e = -Infinity, n = -Infinity;
      for (const p of path) { w = Math.min(w, p[1]); e = Math.max(e, p[1]); so = Math.min(so, p[0]); n = Math.max(n, p[0]); }
      if (e < box[0] || w > box[2] || n < box[1] || so > box[3]) continue;
      const v0 = pipeVertical(f, this.points);
      if (!v0) continue;
      const estimated = v0.basis === 'estimated';
      const spacing = estimated ? Math.min(step, band) : step;
      const ck = `${f.id}|${spacing.toFixed(2)}`;
      let c = this.cache.get(ck);
      if (!c) {
        const dense = densify(path, spacing);
        c = { dense, v: pipeVertical({ ...f, geometry: { kind: 'line', path: dense } }, this.points)! };
        this.cache.set(ck, c);
      }
      const { dense, v } = c;
      // Only the stretches in and next to the view are built (and need ground).
      const inside = dense.map(inBox);
      const keep = dense.map((_, i) => inside[i] || !!inside[i - 1] || !!inside[i + 1]);
      if (!keep.some(Boolean)) continue;
      // Ends too, where elevation has loaded: a pipe tied to a manhole at one end is placed from the ground there.
      // An end far out of view has no elevation loaded; only such a tied pipe then waits until that end is in view.
      const ground = dense.map((p, i) => (keep[i] ? this.groundAt(p) : i === 0 || i === dense.length - 1 ? this.groundAt(p) ?? NaN : NaN));
      if (ground.some((x) => x === null)) { waiting++; continue; }
      const g = ground as number[];
      const z = v.centerZ(g);
      const color = new THREE.Color(this.opts.colorOf(f));
      let run: number[] = [];
      const flush = () => {
        if (run.length >= 2) {
          if (run.every((i) => Number.isFinite(z[i]))) {
            // Drawn size: the stated one, or a display size when it would be too thin to see; never so large that
            // the pipe would reach the ground surface.
            const clearance = Math.min(...run.map((i) => g[i] - z[i]));
            const radius = Math.max(0.01, Math.min(Math.max(minR, v.diameterM / 2), clearance * 0.85));
            out.push({
              key: ck, estimated, color, radius, ground: run.map((i) => g[i]), at: run.map((i) => dense[i]), pts: run.map((i) => this.local(dense[i], z[i])),
              info: { id: f.id, name: f.name, vertical: v, drawnRadiusM: radius, coverFt: v.coverM ? [v.coverM[0] * FT_PER_M, v.coverM[1] * FT_PER_M] : undefined },
            });
            segs += run.length - 1;
          }
        }
        run = [];
      };
      dense.forEach((_, i) => { if (keep[i]) run.push(i); else flush(); });
      flush();
    }
    // Geometry is rebuilt only when what is drawn changed (records, ground, zoom or the view's origin).
    const sig = `${this.origin.x},${this.origin.y}|${this.radial}|${out.map((x) => `${x.key}:${x.pts.length}:${x.radius.toFixed(3)}:${x.ground[0]?.toFixed(2)}`).join(';')}`;
    this.built = out;
    if (sig !== this.sig) { this.sig = sig; this.rebuildMeshes(); }
    const ids = new Set(out.map((x) => x.info.id));
    const stats = { pipes: ids.size, segments: segs, estimated: new Set(out.filter((x) => x.estimated).map((x) => x.info.id)).size, recorded: new Set(out.filter((x) => !x.estimated).map((x) => x.info.id)).size, waitingForTerrain: waiting };
    if (JSON.stringify(stats) !== JSON.stringify(this.stats)) { this.stats = stats; this.onChange?.(stats); }
    // Elevation still loading for some lines: try again, less and less often (new tiles also trigger a rebuild).
    if (waiting && this.retries < 8) { this.retries++; clearTimeout(this.timer); this.timer = window.setTimeout(() => this.rebuild(), 400 * 2 ** Math.min(this.retries, 4)); }
    if (!waiting) this.retries = 0;
  }

  private local(p: LatLng, alt: number): THREE.Vector3 {
    const mc = maplibregl.MercatorCoordinate.fromLngLat(lngLat(p), 0);
    return new THREE.Vector3((mc.x - this.origin.x) / this.scale, -(mc.y - this.origin.y) / this.scale, alt);
  }

  private clearGroup() {
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      const mesh = o as THREE.Mesh;
      if (!(o as { sharedGeometry?: boolean }).sharedGeometry) mesh.geometry?.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
    }
  }

  private rebuildMeshes() {
    if (!this.renderer) return;
    this.clearGroup();
    this.segOwner = [];
    this.segEnds = [];
    this.addPipes(this.built, false);
    const sel = this.built.filter((b) => b.info.id === this.selectedId);
    if (sel.length) this.addPipes(sel, true);
    if (this.cutaway) this.addDropLines();
    this.map.triggerRepaint();
  }

  /**
   * Two draws of the same instances: where nothing is in front (would only happen above ground) drawn plainly, and
   * where the ground or a building is in front, drawn see-through (normal view) or at full strength (cutaway).
   */
  private addPipes(items: Built[], highlight: boolean) {
    if (!items.length) return;
    const joints = this.map.getZoom() >= JOINT_ZOOM;
    const n = items.reduce((s, b) => s + b.pts.length - 1, 0);
    const j = joints ? items.reduce((s, b) => s + b.pts.length, 0) : 0;
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, this.radial, 1, !joints);
    const jntGeo = new THREE.SphereGeometry(1, this.radial, Math.max(4, this.radial / 2));
    const cyl = new THREE.InstancedMesh(cylGeo, this.material(highlight, false), n);
    const jnt = j ? new THREE.InstancedMesh(jntGeo, this.material(highlight, false), j) : null;
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), mtx = new THREE.Matrix4(), dir = new THREE.Vector3(), mid = new THREE.Vector3(), s = new THREE.Vector3();
    const tone = new THREE.Color();
    let ci = 0, ji = 0;
    for (const b of items) {
      const r = highlight ? b.radius * 1.5 + Math.max(0.04, this.mpp * 1.5) : b.radius;
      for (let i = 0; i < b.pts.length; i++) {
        // Estimated pipes are banded (alternate segments lighter), so they never pass for measured ones.
        const c = highlight ? tone.set(0xffffff) : b.estimated && i % 2 ? tone.copy(b.color).lerp(new THREE.Color(0xffffff), 0.55) : tone.copy(b.color);
        if (jnt) { mtx.compose(b.pts[i], q.identity(), s.set(r, r, r)); jnt.setMatrixAt(ji, mtx); jnt.setColorAt(ji++, c); }
        if (i === 0) continue;
        const a = b.pts[i - 1], e = b.pts[i];
        dir.subVectors(e, a);
        const len = dir.length();
        if (len < 1e-6) { cyl.setMatrixAt(ci, mtx.makeScale(0, 0, 0)); cyl.setColorAt(ci++, c); continue; }
        q.setFromUnitVectors(up, dir.normalize());
        mid.addVectors(a, e).multiplyScalar(0.5);
        mtx.compose(mid, q, s.set(r, len, r));
        cyl.setMatrixAt(ci, mtx); cyl.setColorAt(ci++, c);
        if (!highlight) { this.segOwner.push(b); this.segEnds.push([a, e, b.radius]); }
      }
    }
    for (const mesh of [cyl, jnt]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.frustumCulled = false; // local meters: culling is done by the view box above
      mesh.renderOrder = highlight ? 3 : 1;
      // Second draw of the same instances for the parts the ground hides.
      const hidden = new THREE.InstancedMesh(mesh.geometry, this.material(highlight, true), mesh.count);
      hidden.instanceMatrix = mesh.instanceMatrix;
      hidden.instanceColor = mesh.instanceColor;
      hidden.frustumCulled = false;
      hidden.renderOrder = highlight ? 4 : 2;
      (hidden as unknown as { sharedGeometry: boolean }).sharedGeometry = true;
      this.group.add(mesh, hidden);
    }
  }

  private material(highlight: boolean, hidden: boolean): THREE.Material {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: highlight ? 0xffffff : 0x000000, emissiveIntensity: highlight ? 0.5 : 0 });
    if (!hidden) { m.depthFunc = THREE.LessEqualDepth; return m; }
    // Behind the ground (or a building): see-through in the normal view, full strength in the cutaway.
    m.depthFunc = THREE.GreaterDepth;
    m.depthWrite = false;
    m.transparent = true;
    m.opacity = this.cutaway ? (highlight ? 0.75 : 1) : highlight ? 0.55 : 0.62;
    if (!this.cutaway && !highlight) m.color.setScalar(0.85);
    return m;
  }

  /** Cutaway: a vertical line from the surface down to the top of the pipe at each end and every ~60 m. */
  private addDropLines() {
    const pos: number[] = [];
    for (const b of this.built) {
      let last = -Infinity, run = 0;
      b.pts.forEach((p, i) => {
        if (i) run += p.distanceTo(b.pts[i - 1]);
        if (i !== 0 && i !== b.pts.length - 1 && run - last < 60) return;
        last = run;
        pos.push(p.x, p.y, b.ground[i], p.x, p.y, p.z + b.radius);
      });
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // Underground, so drawn regardless of the ground in front.
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthTest: false }));
    lines.frustumCulled = false;
    lines.renderOrder = 5;
    this.group.add(lines);
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, options: maplibregl.CustomRenderMethodInput) {
    if (!this.built.length) return;
    this.modelMatrix.makeTranslation(this.origin.x, this.origin.y, 0).scale(new THREE.Vector3(this.scale, -this.scale, this.scale));
    // Mercator 0..1 (heights in meters above sea level, in mercator units) to clip space.
    this.clip.fromArray(options.defaultProjectionData.mainMatrix as unknown as number[]).multiply(this.modelMatrix);
    this.camera.projectionMatrix.copy(this.clip);
    this.camera.projectionMatrixInverse.copy(this.clip).invert();
    this.renderer.resetState();
    // The map's depth buffer (terrain, buildings) is kept: the ground is in front of the pipes.
    this.renderer.render(this.scene, this.camera);
  }

  /** The pipe nearest a screen point (CSS pixels): nearest on screen within a few pixels of its drawn edge, then
   * nearest the eye, so parallel pipes can be told apart. */
  pick(pt: { x: number; y: number }, tolerancePx = 6): PipeInfo | undefined {
    if (!this.segEnds.length) return undefined;
    const canvas = this.map.getCanvas();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const v = new THREE.Vector4();
    const toScreen = (p: THREE.Vector3) => { v.set(p.x, p.y, p.z, 1).applyMatrix4(this.clip); return v.w > 0 ? { x: ((v.x / v.w + 1) / 2) * w, y: ((1 - v.y / v.w) / 2) * h, d: v.z / v.w } : null; };
    let best: { d2: number; depth: number; b: Built } | undefined;
    this.segEnds.forEach(([a, c, r], i) => {
      const A = toScreen(a), C = toScreen(c);
      if (!A || !C) return;
      const dx = C.x - A.x, dy = C.y - A.y, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((pt.x - A.x) * dx + (pt.y - A.y) * dy) / L)) : 0;
      const ex = A.x + dx * t - pt.x, ey = A.y + dy * t - pt.y, d2 = ex * ex + ey * ey;
      const tol = tolerancePx + r / this.mpp;
      if (d2 > tol * tol) return;
      const depth = A.d + (C.d - A.d) * t;
      if (!best || d2 < best.d2 - 4 || (Math.abs(d2 - best.d2) <= 4 && depth < best.depth)) best = { d2, depth, b: this.segOwner[i] };
    });
    return best?.b.info;
  }

  /** What is drawn, per pipe: basis, ground and pipe-center heights at each point, and the drawn radius (meters). */
  snapshot() {
    return {
      selectedId: this.selectedId, cutaway: this.cutaway, meshes: this.group.children.length,
      pipes: this.built.map((b) => ({ id: b.info.id, layer: this.features.find((f) => f.id === b.info.id)?.layer, basis: b.info.vertical.basis, ground: [...b.ground], center: b.pts.map((p) => p.z), radius: b.radius, diameterM: b.info.vertical.diameterM })),
    };
  }
  /** Screen position (CSS pixels) of the ground surface directly above a pipe point, as this layer places it, and
   * the point's longitude/latitude: for checking against the map's own terrain projection. */
  groundScreenOf(id: string, index: number): { x: number; y: number; lngLat: [number, number] } | null {
    const b = this.built.find((x) => x.info.id === id);
    const p = b?.pts[index];
    if (!b || !p) return null;
    const v = new THREE.Vector4(p.x, p.y, b.ground[index], 1).applyMatrix4(this.clip);
    if (v.w <= 0) return null;
    const c = this.map.getCanvas();
    return { x: ((v.x / v.w + 1) / 2) * c.clientWidth, y: ((1 - v.y / v.w) / 2) * c.clientHeight, lngLat: lngLat(b.at[index]) };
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
}

/** One-line description of a pipe's vertical position, for tooltips. */
export function describeVertical(info: PipeInfo): string {
  const v = info.vertical;
  const cover = info.coverFt ? (Math.abs(info.coverFt[0] - info.coverFt[1]) < 0.15 ? `${info.coverFt[0].toFixed(1)} ft` : `${info.coverFt[0].toFixed(1)}–${info.coverFt[1].toFixed(1)} ft`) : undefined;
  const size = v.diameterStated ? '' : ' · size not on record';
  return `${BASIS_LABEL[v.basis]}${cover ? ` · top of pipe ${cover} deep` : ''}${size}`;
}
