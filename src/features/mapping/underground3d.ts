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
 * The ground is in front of everything here, so the pipes are drawn through it, in a picture of their own laid over the
 * ground. In it the pipes are sorted among themselves. First their depths alone, then their colors
 * where they are nearest, so a pipe in front always covers the ones behind it, from any side. Two more cues, both from
 * the camera's position: edges are shaded, so touching pipes stay apart; and when the view is tilted, pipes well
 * beyond the point looked at fade out with distance, so a side view shows what is in front, not every line behind it.
 * Turning or moving the map brings the others forward. The selected pipe never fades. Thin drop lines tie pipe ends to
 * the surface above them; the Underground (cutaway) view dims the ground and adds more of them.
 *
 * Every other utility line is here too (stand3d.ts): those their record calls overhead at a typical wire height, and
 * those whose record does not say where they are, just under the surface. Structures are bodies of display size at the depth their own record
 * states; without one, of a typical size for their kind, in a lighter color and said to be estimated.
 *
 * Performance: only lines in (and near) the view are built; segments are GPU-instanced cylinders (and joints at
 * street level); geometry is cached per record; zoomed out, routes are split less and cylinders are coarser.
 */
import * as THREE from 'three';
import * as maplibregl from 'maplibre-gl';
import { heldUnderGround, BASIS_LABEL, type PipeVertical } from '@/core/gis/vertical';
import { waterPoint } from '@/core/gis/waterPoints';
import { drawsIn3d, lineVertical, structure3d, type Structure3d } from '@/core/gis/stand3d';
import { FT_PER_M } from '@/core/gis/depth';
import { isPossible } from '@/core/gis/estimatedPipes';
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

/** A record found at a point on screen. */
export interface UndergroundHit { id: string; name: string; color: string; text: string }

/** Structures drawn as boxes; every other one is round. */
const BOXES = new Set(['handhole', 'vault', 'cabinet', 'fdp']);
/** `height`: a manhole, inlet or other shaft runs from the surface to its recorded bottom; other structures are a body
 * whose top is at the recorded depth. */
interface Body { f: GisFeature; at: THREE.Vector3; ground: number; size: number; height: number; depth: Structure3d }
const SHAFT = /manhole|inlet|catch ?basin|structure|clean ?out|lift station|junction/i;
/** Most structures drawn at once (nearest the center first). */
const MAX_BODIES = 1500;

/** Distances as multiples of the distance to the point looked at: full strength up to FADE_FROM, gone by FADE_TO. */
const FADE_FROM = 1.12, FADE_TO = 2.3;
/** Camera values shared by every pipe material, set on each frame. */
const view = { uEye: { value: new THREE.Vector3() }, uFocus: { value: 1 }, uTilt: { value: 0 } };

/** Adds the camera cues described above to a standard material. */
function cameraAware(m: THREE.Material, fades: boolean) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uEye: view.uEye, uFocus: view.uFocus, uTilt: fades ? view.uTilt : { value: 0 } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nvarying vec3 vOut;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 at4 = vec4(transformed, 1.0); vec3 out3 = normal;
      #ifdef USE_INSTANCING
        at4 = instanceMatrix * at4;
        mat3 turn = mat3(instanceMatrix);
        out3 = turn * (out3 / max(vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2])), vec3(1e-9)));
      #endif
      vAt = at4.xyz; vOut = out3;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uEye;\nuniform float uFocus;\nuniform float uTilt;\nvarying vec3 vAt;\nvarying vec3 vOut;').replace('#include <dithering_fragment>', `#include <dithering_fragment>
      vec3 toEye = uEye - vAt;
      float beyond = uTilt * smoothstep(${FADE_FROM.toFixed(2)}, ${FADE_TO.toFixed(2)}, length(toEye) / uFocus);
      if (beyond > 0.97) discard;
      float facing = abs(dot(normalize(vOut), normalize(toEye)));
      gl_FragColor.rgb *= mix(0.38, 1.0, smoothstep(0.0, 0.5, facing)) * (1.0 - 0.45 * beyond);
      gl_FragColor.a *= 1.0 - beyond;
      gl_FragColor = sRGBTransferOETF(gl_FragColor);`);
  };
  m.customProgramCacheKey = () => 'ractify-underground';
  return m;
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
  /** The pipes as drawn from the current camera, and the full-screen sheet that lays them over the ground. */
  private picture = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
  private overlay = new THREE.Scene();
  private origin = new maplibregl.MercatorCoordinate(0.5, 0.5, 0);
  private scale = 1;
  private modelMatrix = new THREE.Matrix4();
  private clip = new THREE.Matrix4();
  private group = new THREE.Group();
  /** The selected pipe's outline and the structures: redrawn alone when the selection changes. */
  private marks = new THREE.Group();
  private features: GisFeature[] = [];
  private points: GisFeature[] = [];
  /** Densified route and vertical placement per record and spacing (cleared when the records change). */
  private cache = new Map<string, { dense: LatLng[]; v: PipeVertical }>();
  private built: Built[] = [];
  private structures: { f: GisFeature; depth: Structure3d }[] = [];
  private bodies: Body[] = [];
  private eye = new THREE.Vector4();
  private focus = new THREE.Vector3();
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
  stats = { pipes: 0, segments: 0, estimated: 0, recorded: 0, overhead: 0, unplaced: 0, waitingForTerrain: 0, structures: 0 };
  onChange?: (stats: UndergroundLayer['stats']) => void;

  constructor(private opts: UndergroundOptions) {}

  onAdd(map: maplibregl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
    this.renderer.autoClear = false;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { picture: { value: this.picture.texture } },
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D picture; varying vec2 at; void main() { gl_FragColor = texture2D(picture, at); if (gl_FragColor.a < 0.004) discard; }',
      depthTest: false, depthWrite: false, transparent: true, premultipliedAlpha: true,
    }));
    sheet.frustumCulled = false;
    this.overlay.add(sheet);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.5);
    sun.position.set(0.4, -0.6, 1);
    this.scene.add(sun);
    this.scene.add(this.group, this.marks);
    map.on('moveend', this.schedule);
    map.on('sourcedata', this.onSource);
    this.schedule();
  }

  onRemove() {
    this.map.off('moveend', this.schedule);
    this.map.off('sourcedata', this.onSource);
    clearTimeout(this.timer);
    this.clearGroup(this.group);
    this.clearGroup(this.marks);
    this.picture.dispose();
    const sheet = this.overlay.children[0] as THREE.Mesh;
    sheet.geometry.dispose(); (sheet.material as THREE.Material).dispose();
    this.renderer.dispose();
  }

  private onSource = (e: maplibregl.MapSourceDataEvent) => { if (e.sourceId === 'dem' && e.isSourceLoaded) this.schedule(); };
  private schedule = () => { this.retries = 0; clearTimeout(this.timer); this.timer = window.setTimeout(() => this.rebuild(), 120); };

  /** Lines to draw, and every loaded record (structures at pipe ends may lie just outside the view). */
  setData(features: GisFeature[], context: GisFeature[] = features) {
    this.features = features.filter(drawsIn3d);
    this.points = context.filter((f) => f.geometry.kind === 'point');
    this.structures = features.flatMap((f) => {
      const depth = structure3d(f);
      return depth ? [{ f, depth }] : [];
    });
    this.cache.clear();
    this.sig = '';
    this.schedule();
  }
  setSelected(id?: string) { if (id !== this.selectedId) { this.selectedId = id; this.rebuildMarks(); } }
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
    if (!m || !m.getTerrain()) { this.built = []; this.bodies = []; this.sig = ''; this.rebuildMeshes(); return; }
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
      const v0 = lineVertical(f, this.points);
      if (!v0) continue;
      const above = v0.basis === 'overhead' || v0.basis === 'surface'; // the record itself says it is not underground
      const estimated = above || v0.basis === 'estimated' || v0.basis === 'unplaced';
      const spacing = estimated ? Math.min(step, band) : step;
      const ck = `${f.id}|${spacing.toFixed(2)}`;
      let c = this.cache.get(ck);
      if (!c) {
        const dense = densify(path, spacing);
        c = { dense, v: lineVertical({ ...f, geometry: { kind: 'line', path: dense } }, this.points)! };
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
      const { z, heldM } = above ? { z: v.centerZ(g), heldM: 0 } : heldUnderGround(v.centerZ(g), g, v.diameterM);
      const shown = heldM > 0.01 ? { ...v, note: `${v.note}. The recorded height reaches the ground surface of the terrain model on part of this pipe, so that part is drawn up to ${(heldM * FT_PER_M).toFixed(1)} ft lower, just under the ground` } : v;
      const color = new THREE.Color(this.opts.colorOf(f));
      if (isPossible(f)) color.lerp(new THREE.Color(0x9a9a9a), 0.5); // greyer where no public system is known, as it is fainter in 2D
      let run: number[] = [];
      const flush = () => {
        if (run.length >= 2) {
          if (run.every((i) => Number.isFinite(z[i]))) {
            // Drawn size: the stated one, or a display size when it would be too thin to see; never so large that
            // the pipe would reach the ground surface.
            const clearance = above ? Infinity : Math.min(...run.map((i) => g[i] - z[i]));
            const radius = Math.max(0.01, Math.min(Math.max(minR, v.diameterM / 2), clearance * 0.85));
            out.push({
              key: ck, estimated, color, radius, ground: run.map((i) => g[i]), at: run.map((i) => dense[i]), pts: run.map((i) => this.local(dense[i], v.basis === 'surface' ? g[i] + radius : z[i])),
              info: { id: f.id, name: f.name, vertical: shown, drawnRadiusM: radius, coverFt: v.coverM ? [v.coverM[0] * FT_PER_M, v.coverM[1] * FT_PER_M] : undefined },
            });
            segs += run.length - 1;
          }
        }
        run = [];
      };
      dense.forEach((_, i) => { if (keep[i]) run.push(i); else flush(); });
      flush();
    }
    this.bodies = [];
    const near = this.structures.filter(({ f }) => f.geometry.kind === 'point' && inBox(f.geometry.at));
    if (near.length > MAX_BODIES) {
      const far = ({ f }: { f: GisFeature }) => (f.geometry.kind === 'point' ? metersBetween(f.geometry.at, [c.lat, c.lng]) : Infinity);
      near.sort((x, y) => far(x) - far(y)).length = MAX_BODIES;
    }
    for (const { f, depth } of near) {
      if (f.geometry.kind !== 'point') continue;
      const g = this.groundAt(f.geometry.at);
      if (g === null) { waiting++; continue; }
      // Points with no usable vertical dimension get a disc on the ground.
      // A known bore runs from land surface to the depth given in the release.
      if (depth.basis === 'marker') {
        const height = 0.06;
        this.bodies.push({ f, depth, ground: g, size: Math.max(0.6, this.mpp * 7), height, at: this.local(f.geometry.at, g + height / 2) });
        continue;
      }
      const shaft = depth.up || waterPoint(f) === 'well' || depth.estimated || (depth.basis !== 'measured' && SHAFT.test(f.reference?.noun ?? f.name));
      const size = Math.min(Math.max(0.45, this.mpp * 7), Math.max(0.45, depth.m * (depth.up && depth.m > 3 ? 0.06 : 0.8)));
      const height = shaft ? depth.m : size;
      this.bodies.push({ f, depth, ground: g, size, height, at: this.local(f.geometry.at, depth.up ? g + height / 2 : shaft ? g - height / 2 : g - depth.m - size / 2) });
    }
    // Geometry is rebuilt only when what is drawn changed (records, ground, zoom or the view's origin).
    const sig = `${this.origin.x},${this.origin.y}|${this.radial}|${out.map((x) => `${x.key}:${x.pts.length}:${x.radius.toFixed(3)}:${x.ground[0]?.toFixed(2)}`).join(';')}|${this.bodies.map((x) => `${x.f.id}:${x.size.toFixed(2)}:${x.height}:${x.at.z.toFixed(2)}:${x.depth.basis}`).join(';')}`;
    this.built = out;
    if (sig !== this.sig) { this.sig = sig; this.rebuildMeshes(); }
    const ids = new Set(out.map((x) => x.info.id));
    const on = (basis: PipeVertical['basis']) => new Set(out.filter((x) => x.info.vertical.basis === basis).map((x) => x.info.id)).size;
    const stats = { pipes: ids.size, segments: segs, estimated: on('estimated'), overhead: on('overhead'), unplaced: on('unplaced'), recorded: new Set(out.filter((x) => !x.estimated).map((x) => x.info.id)).size, waitingForTerrain: waiting, structures: this.bodies.length };
    if (JSON.stringify(stats) !== JSON.stringify(this.stats)) { this.stats = stats; this.onChange?.(stats); }
    // Elevation still loading for some lines: try again, less and less often (new tiles also trigger a rebuild).
    if (waiting && this.retries < 8) { this.retries++; clearTimeout(this.timer); this.timer = window.setTimeout(() => this.rebuild(), 400 * 2 ** Math.min(this.retries, 4)); }
    if (!waiting) this.retries = 0;
  }

  private local(p: LatLng, alt: number): THREE.Vector3 {
    const mc = maplibregl.MercatorCoordinate.fromLngLat(lngLat(p), 0);
    return new THREE.Vector3((mc.x - this.origin.x) / this.scale, -(mc.y - this.origin.y) / this.scale, alt);
  }

  private clearGroup(group: THREE.Group) {
    for (const o of [...group.children]) {
      group.remove(o);
      const mesh = o as THREE.Mesh;
      if (!(o as { sharedGeometry?: boolean }).sharedGeometry) mesh.geometry?.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
    }
  }

  private rebuildMeshes() {
    if (!this.renderer) return;
    this.clearGroup(this.group);
    this.segOwner = [];
    this.segEnds = [];
    this.addPipes(this.built, false);
    this.addDropLines();
    this.rebuildMarks();
  }

  private rebuildMarks() {
    if (!this.renderer) return;
    this.clearGroup(this.marks);
    const sel = this.built.filter((b) => b.info.id === this.selectedId);
    if (sel.length) this.addPipes(sel, true);
    this.addBodies();
    this.map.triggerRepaint();
  }

  /** Two draws of the same instances: depths first, then colors where nothing is nearer (see the notes at the top). */
  private addPipes(items: Built[], highlight: boolean) {
    if (!items.length) return;
    const joints = this.map.getZoom() >= JOINT_ZOOM;
    const n = items.reduce((s, b) => s + b.pts.length - 1, 0);
    const j = joints ? items.reduce((s, b) => s + b.pts.length, 0) : 0;
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, this.radial, 1, !joints);
    const jntGeo = new THREE.SphereGeometry(1, this.radial, Math.max(4, this.radial / 2));
    const cyl = new THREE.InstancedMesh(cylGeo, this.material(highlight, true), n);
    const jnt = j ? new THREE.InstancedMesh(jntGeo, this.material(highlight, true), j) : null;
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
      const colors = new THREE.InstancedMesh(mesh.geometry, this.material(highlight, false), mesh.count);
      colors.instanceMatrix = mesh.instanceMatrix;
      colors.instanceColor = mesh.instanceColor;
      colors.frustumCulled = false;
      colors.renderOrder = highlight ? 4 : 2;
      (colors as unknown as { sharedGeometry: boolean }).sharedGeometry = true;
      (highlight ? this.marks : this.group).add(mesh, colors);
    }
  }

  private material(highlight: boolean, depthOnly: boolean): THREE.Material {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: highlight ? 0xffffff : 0x000000, emissiveIntensity: highlight ? 0.5 : 0 });
    m.depthFunc = THREE.LessEqualDepth;
    if (depthOnly) { m.colorWrite = false; return cameraAware(m, !highlight); }
    m.depthWrite = false;
    m.transparent = true;
    // Seen through the ground: a little of the surface shows over the pipes in the normal view.
    m.opacity = highlight ? (this.cutaway ? 0.75 : 0.6) : this.cutaway ? 1 : 0.9;
    return cameraAware(m, !highlight);
  }

  /** Vaults, handholes, manholes and valves at the depth on their own record. */
  private addBodies() {
    for (const box of [true, false]) {
      const items = this.bodies.filter((b) => BOXES.has(b.f.layer) === box);
      if (!items.length) continue;
      const geo = box ? new THREE.BoxGeometry(1.3, 0.9, 1) : new THREE.CylinderGeometry(0.5, 0.5, 1, 20).rotateX(Math.PI / 2);
      for (const depthOnly of [true, false]) {
        const mesh = new THREE.InstancedMesh(depthOnly ? geo : geo.clone(), this.material(false, depthOnly), items.length);
        const mtx = new THREE.Matrix4(), tone = new THREE.Color();
        items.forEach((b, i) => {
          mesh.setMatrixAt(i, mtx.makeScale(b.size, b.size, b.height).setPosition(b.at));
          mesh.setColorAt(i, b.f.id === this.selectedId ? tone.set(0xffffff) : b.depth.estimated ? tone.set(this.opts.colorOf(b.f)).lerp(new THREE.Color(0xffffff), 0.45) : tone.set(this.opts.colorOf(b.f)));
        });
        mesh.frustumCulled = false;
        mesh.renderOrder = depthOnly ? 1 : 2;
        this.marks.add(mesh);
      }
    }
  }

  /** Vertical lines from the surface down to the top of the pipe at each end (and every ~60 m in the cutaway). */
  private addDropLines() {
    const pos: number[] = [];
    for (const b of this.built) {
      if (b.info.vertical.basis === 'surface') continue;
      let last = -Infinity, run = 0;
      b.pts.forEach((p, i) => {
        if (i) run += p.distanceTo(b.pts[i - 1]);
        if (i !== 0 && i !== b.pts.length - 1 && (!this.cutaway || run - last < 60)) return;
        last = run;
        pos.push(p.x, p.y, b.ground[i], p.x, p.y, p.z + b.radius);
      });
    }
    for (const b of this.bodies) if (!b.depth.up && b.depth.basis !== 'marker') pos.push(b.at.x, b.at.y, b.ground, b.at.x, b.at.y, b.at.z + b.height / 2);
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: this.cutaway ? 0.6 : 0.4, depthWrite: false }));
    lines.frustumCulled = false;
    lines.renderOrder = 5;
    this.group.add(lines);
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, options: maplibregl.CustomRenderMethodInput) {
    if (!this.built.length && !this.bodies.length) return;
    this.modelMatrix.makeTranslation(this.origin.x, this.origin.y, 0).scale(new THREE.Vector3(this.scale, -this.scale, this.scale));
    // Mercator 0..1 (heights in meters above sea level, in mercator units) to clip space.
    this.clip.fromArray(options.defaultProjectionData.mainMatrix as unknown as number[]).multiply(this.modelMatrix);
    this.camera.projectionMatrix.copy(this.clip);
    this.camera.projectionMatrixInverse.copy(this.clip).invert();
    this.renderer.resetState();
    // Where the camera is, in this layer's meters: the one point the projection sends to (0, 0, z, 0).
    this.eye.set(0, 0, 1, 0).applyMatrix4(this.camera.projectionMatrixInverse);
    view.uEye.value.set(this.eye.x, this.eye.y, this.eye.z).divideScalar(this.eye.w || 1);
    const c = this.map.getCenter();
    view.uFocus.value = Math.max(1, view.uEye.value.distanceTo(this.focus.copy(this.local([c.lat, c.lng], this.bodies[0]?.ground ?? this.built[0]?.ground[0] ?? 0))));
    view.uTilt.value = THREE.MathUtils.smoothstep(this.map.getPitch(), 20, 55);
    // The pipes are sorted among themselves in a picture of their own, then laid over the ground. The map's depth values
    // stay as they were, so the surface records drawn next are placed on the real ground.
    const gl = this.renderer.getContext();
    this.picture.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight);
    this.renderer.setRenderTarget(this.picture);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    this.renderer.render(this.overlay, this.camera);
  }

  /** Everything underground at a screen point (CSS pixels), best match first: what is drawn over the point (nearest
   * the eye first), then what lies within a few pixels of it (nearest on screen first). One entry per record. */
  pickAll(pt: { x: number; y: number }, tolerancePx = 6): UndergroundHit[] {
    const canvas = this.map.getCanvas();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const v = new THREE.Vector4();
    const toScreen = (p: THREE.Vector3) => { v.set(p.x, p.y, p.z, 1).applyMatrix4(this.clip); return v.w > 0 ? { x: ((v.x / v.w + 1) / 2) * w, y: ((1 - v.y / v.w) / 2) * h, d: v.z / v.w, w: v.w } : null; };
    type Found = { over: boolean; d2: number; depth: number; b?: Built; body?: Body };
    const better = (a: Found, c: Found) => (a.over !== c.over ? a.over : a.over || Math.abs(a.d2 - c.d2) <= 4 ? a.depth < c.depth : a.d2 < c.d2);
    const found = new Map<string, Found>();
    const at = new THREE.Vector3();
    const consider = (id: string, where: THREE.Vector3, radius: number, d2: number, depth: number, what: Pick<Found, 'b' | 'body'>) => {
      const away = where.distanceTo(view.uEye.value) / view.uFocus.value;
      // Faded out of this view (see cameraAware): not there to be picked, unless it is the selected one.
      if (id !== this.selectedId && view.uTilt.value * THREE.MathUtils.smoothstep(away, FADE_FROM, FADE_TO) > 0.9) return;
      const drawn = radius / this.mpp / Math.max(0.2, away);
      if (d2 > (tolerancePx + drawn) ** 2) return;
      const hit: Found = { over: d2 <= drawn * drawn, d2, depth, ...what };
      const had = found.get(id);
      if (!had || better(hit, had)) found.set(id, hit);
    };
    const segment = (a: THREE.Vector3, c: THREE.Vector3, r: number, id: string, what: Pick<Found, 'b' | 'body'>) => {
      const A = toScreen(a), C = toScreen(c);
      if (!A || !C) return;
      const dx = C.x - A.x, dy = C.y - A.y, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, ((pt.x - A.x) * dx + (pt.y - A.y) * dy) / L)) : 0;
      const ex = A.x + dx * t - pt.x, ey = A.y + dy * t - pt.y;
      // Correct the screen fraction for perspective before estimating the radius at the hit.
      const along = t * A.w / ((1 - t) * C.w + t * A.w);
      consider(id, at.lerpVectors(a, c, along), r, ex * ex + ey * ey, A.d + (C.d - A.d) * t, what);
    };
    this.segEnds.forEach(([a, c, r], i) => segment(a, c, r, this.segOwner[i].info.id, { b: this.segOwner[i] }));
    // A well hundreds of feet deep still has a narrow shaft. Using half its height as a
    // screen radius would make unrelated buildings and pipes select the well.
    const top = new THREE.Vector3(), bottom = new THREE.Vector3();
    const near = (p: THREE.Vector3) => { v.set(p.x, p.y, p.z, 1).applyMatrix4(this.clip); return v.z + v.w; };
    for (const body of this.bodies) {
      top.copy(body.at).z += body.height / 2;
      bottom.copy(body.at).z -= body.height / 2;
      // At close range the top of a tower can pass behind the camera.
      const a = near(top), b = near(bottom);
      if (a < 0 && b < 0) continue;
      if (a < 0) top.lerp(bottom, a / (a - b));
      else if (b < 0) bottom.lerp(top, b / (b - a));
      segment(top, bottom, body.size / 2, body.f.id, { body });
    }
    return [...found.values()].sort((a, c) => (better(a, c) ? -1 : better(c, a) ? 1 : 0)).map(({ b, body }) => (body
      ? { id: body.f.id, name: body.f.name, color: this.opts.colorOf(body.f), text: describeStructure(body.depth) }
      : { id: b!.info.id, name: b!.info.name, color: `#${b!.color.getHexString()}`, text: describeVertical(b!.info) }));
  }

  /** What is drawn, per pipe: basis, ground and pipe-center heights at each point, and the drawn radius (meters). */
  snapshot() {
    return {
      selectedId: this.selectedId, cutaway: this.cutaway, meshes: this.group.children.length + this.marks.children.length, tilt: view.uTilt.value, focusM: view.uFocus.value,
      structures: this.bodies.map((b) => ({ id: b.f.id, ground: b.ground, top: b.at.z + b.height / 2, bottom: b.at.z - b.height / 2, depthM: b.depth.m, basis: b.depth.basis })),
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

function describeStructure(depth: Structure3d): string {
  if (depth.basis === 'marker' || depth.basis === 'record_height') return depth.note;
  if (depth.estimated) return `Estimated: ${depth.note}`;
  return `${(depth.m * FT_PER_M).toFixed(1)} ft deep · depth on record${depth.assumedUnit ? ' (read as feet)' : ''}`;
}

/** One-line description of a pipe's vertical position, for tooltips. */
export function describeVertical(info: PipeInfo): string {
  const v = info.vertical;
  const cover = info.coverFt ? (Math.abs(info.coverFt[0] - info.coverFt[1]) < 0.15 ? `${info.coverFt[0].toFixed(1)} ft` : `${info.coverFt[0].toFixed(1)}–${info.coverFt[1].toFixed(1)} ft`) : undefined;
  const size = v.diameterStated ? '' : ' · size not on record';
  return `${BASIS_LABEL[v.basis]}${v.assumedUnit ? ' (read as feet)' : ''}${cover ? ` · top of pipe ${cover} deep` : ''}${size}`;
}
