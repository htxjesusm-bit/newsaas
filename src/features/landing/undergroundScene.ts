/**
 * The landing page's 3D street section: a made-up piece of street with the utilities beneath it, drawn with three.js,
 * the same library that draws underground pipes on the Ractify map. Nothing here comes from a record.
 *
 * Units are meters, the surface is y = 0. The ground is drawn from the inside (its far walls only), so whichever way
 * it is turned the near side is open and you look straight in at the pipes.
 */
import * as THREE from 'three';
import { DEMO_ITEMS, type DemoKind, type DemoView } from './demoItems';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/** Where each label points. */
const LABEL_AT: Record<DemoKind, [number, number, number]> = { storm: [8.6, -3.1, -1], water: [-9.2, -1.6, 1.6], gas: [-8.6, -1.62, -4.6], fiber: [1.5, -0.8, 4.9], structure: [-6, -0.5, 4.9] };
const COLOR = Object.fromEntries(DEMO_ITEMS.map((i) => [i.id, i.color])) as Record<DemoKind, string>;

const LX = 11, LZ = 7, DEEP = 6;
const HOME = new THREE.Vector3(13.5, 5, 18.5), TARGET = new THREE.Vector3(0, -2, 0);

/** A speckled picture: ground materials without downloading any image. */
function speckle(w: number, h: number, base: string, dots: string[], n: number, size: number, draw?: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d')!;
  c.fillStyle = base; c.fillRect(0, 0, w, h);
  draw?.(c);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < n; i++) { c.fillStyle = dots[i % dots.length]; const s = size * (0.4 + rnd()); c.beginPath(); c.arc(rnd() * w, rnd() * h, s, 0, 7); c.fill(); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

export interface DemoScene { setView: (v: DemoView) => void; focus: (k: DemoKind | null) => void; zoom: (dir: 1 | -1) => void; turn: (dx: number, dy: number) => void; reset: () => void; dispose: () => void }

export function createDemo(canvas: HTMLCanvasElement, labels: Map<DemoKind, HTMLElement>, opts: { still: boolean; onPick: (k: DemoKind) => void; onLost: () => void }): DemoScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // nothing in the scene moves: shadows are drawn once per view
  renderer.shadowMap.needsUpdate = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 120);

  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a3a2c, 1.7));
  const sun = new THREE.DirectionalLight(0xfff1dd, 2.6);
  sun.position.set(9, 16, 13); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.04;
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 12, bottom: -12, near: 1, far: 45 });
  scene.add(sun);

  // ---- Ground: soil layers on the far walls and the floor.
  const walls = (w: number) => {
    const t = speckle(1024, 512, '#6d5138', ['rgba(30,20,12,.28)', 'rgba(190,160,120,.2)', 'rgba(90,66,44,.4)', 'rgba(150,140,130,.25)'], 2600, 3.2, (c) => {
      const bands: [number, string][] = [[0, '#2f2318'], [0.07, '#5b422c'], [0.3, '#7a5a3b'], [0.58, '#8d6f4e'], [0.82, '#6f6a63'], [1, '']];
      bands.slice(0, -1).forEach(([y, col], i) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, 512); for (let x = 0; x <= 1024; x += 16) c.lineTo(x, y * 512 + (i ? Math.sin(x / 163 * Math.PI + i) * 7 : 0)); c.lineTo(1024, 512); c.fill(); });
    });
    t.repeat.set(w / 14, 1);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 1, side: THREE.BackSide });
  };
  const sideMat = walls(LZ * 2), endMat = walls(LX * 2);
  const floor = new THREE.MeshStandardMaterial({ map: speckle(512, 512, '#59534c', ['rgba(0,0,0,.25)', 'rgba(200,190,180,.15)'], 900, 4), roughness: 1, side: THREE.BackSide });
  const none = new THREE.MeshBasicMaterial({ visible: false });
  const ground = new THREE.Mesh(new THREE.BoxGeometry(LX * 2, DEEP, LZ * 2), [sideMat, sideMat, none, floor, endMat, endMat]);
  ground.position.y = -DEEP / 2; ground.receiveShadow = true;
  scene.add(ground);
  const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(LX * 2, DEEP, LZ * 2)), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16 }));
  frame.position.y = -DEEP / 2; scene.add(frame);

  // ---- Surface: road, curbs, walks and grass, as thin slabs that can turn to glass.
  const surface = new THREE.Group(); scene.add(surface);
  const surfaceMats: THREE.MeshStandardMaterial[] = [];
  const sMat = (p: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.95, transparent: true, ...p }); surfaceMats.push(m); return m; };
  const tex = (t: THREE.Texture, x: number, y: number) => { t.repeat.set(x, y); return t; };
  const asphalt = sMat({ map: tex(speckle(512, 512, '#35373b', ['rgba(255,255,255,.09)', 'rgba(0,0,0,.3)', 'rgba(140,140,150,.16)'], 5200, 1.5), 5, 1.4) });
  const walk = sMat({ map: tex(speckle(256, 256, '#a9a59c', ['rgba(0,0,0,.08)', 'rgba(255,255,255,.12)'], 700, 1.6, (c) => { c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 3; c.strokeRect(0, 0, 256, 256); }), 14, 1) });
  const grass = sMat({ map: tex(speckle(512, 512, '#3f6a33', ['#4f7f3e', '#355c2b', '#5d8c47', '#2d4f25'], 5200, 2.6), 6, 1) });
  const curb = sMat({ color: '#bdb9b0' }), paint = sMat({ color: '#f1efe8', roughness: 0.7 }), yellow = sMat({ color: '#e8b92c', roughness: 0.7 });
  const slab = (w: number, d: number, x: number, z: number, m: THREE.Material, top = 0, h = 0.14) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, top - h / 2, z); o.receiveShadow = true; surface.add(o); return o; };
  slab(LX * 2, 6, 0, 0, asphalt);
  for (const s of [1, -1]) { slab(LX * 2, 0.2, 0, s * 3.1, curb, 0.12, 0.26); slab(LX * 2, 1.4, 0, s * 3.9, walk, 0.1, 0.2); slab(LX * 2, LZ - 4.6, 0, s * (4.6 + (LZ - 4.6) / 2), grass, 0.1, 0.22); slab(LX * 2, 0.1, 0, s * 2.75, paint, 0.012, 0.02); }
  for (let x = -9.9; x < 11; x += 2.2) slab(1.2, 0.11, x, 0, yellow, 0.012, 0.02);

  const props: THREE.Object3D[] = [];
  const add = (o: THREE.Mesh, x: number, y: number, z: number) => { o.position.set(x, y, z); o.castShadow = true; surface.add(o); props.push(o); return o; };
  for (const [x, z, k] of [[-9, 6, 1], [2.8, 6.1, 0.85], [-3.6, -6, 1.1], [8.8, -5.9, 0.9]] as const) {
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.09 * k, 0.13 * k, 1.5 * k, 8), sMat({ color: '#5c4330' })), x, 0.8 * k, z);
    const leaf = sMat({ color: '#3d7a3a', flatShading: true });
    add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.85 * k, 1), leaf), x, 2.1 * k, z);
    add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.6 * k, 1), leaf), x + 0.5 * k, 1.7 * k, z + 0.25);
  }
  for (const x of [-1.5, 10]) {
    const steel = sMat({ color: '#50555e', metalness: 0.5, roughness: 0.5 });
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.4, 10), steel), x, 2.2, -3.6);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 1.3), steel), x, 4.4, -3.05);
  }

  // ---- Utilities.
  const groups = {} as Record<DemoKind, { group: THREE.Group; mats: THREE.MeshStandardMaterial[] }>;
  for (const i of DEMO_ITEMS) { const group = new THREE.Group(); scene.add(group); groups[i.id] = { group, mats: [] }; }
  const mat = (k: DemoKind, p: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.55, transparent: true, ...p }); groups[k].mats.push(m); return m; };
  const put = (k: DemoKind, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; groups[k].group.add(o); return o; };
  /** A straight hollow pipe along x, with a real wall, so its open ends read as pipe. */
  const pipe = (r: number, wall: number, len: number) => {
    const s = new THREE.Shape().absarc(0, 0, r, 0, Math.PI * 2, false);
    s.holes.push(new THREE.Path().absarc(0, 0, r - wall, 0, Math.PI * 2, true));
    return new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 36 }).translate(0, 0, -len / 2).rotateY(Math.PI / 2);
  };
  const path = (pts: [number, number, number][], r: number, tight = 0.12) => {
    const c = new THREE.CurvePath<THREE.Vector3>();
    const v = pts.map((p) => new THREE.Vector3(...p));
    let from = v[0];
    for (let i = 1; i < v.length - 1; i++) {
      const bend = Math.min(tight * 4, v[i].distanceTo(v[i - 1]) / 2, v[i].distanceTo(v[i + 1]) / 2);
      const a = v[i].clone().lerp(v[i - 1], bend / v[i].distanceTo(v[i - 1])), b = v[i].clone().lerp(v[i + 1], bend / v[i].distanceTo(v[i + 1]));
      c.add(new THREE.LineCurve3(from, a)); c.add(new THREE.QuadraticBezierCurve3(a, v[i], b)); from = b;
    }
    c.add(new THREE.LineCurve3(from, v[v.length - 1]));
    return new THREE.TubeGeometry(c, pts.length * 24, r, 16, false);
  };

  // Storm sewer: 5.5 ft concrete pipe, with a manhole and a curb inlet that drains into it.
  const concrete = speckle(512, 256, '#8fa593', ['rgba(0,0,0,.1)', 'rgba(255,255,255,.14)', 'rgba(60,130,80,.2)'], 2600, 2);
  const storm = mat('storm', { map: concrete, color: '#b9e2c2', roughness: 0.85 }), stormBand = mat('storm', { color: COLOR.storm, roughness: 0.6 });
  put('storm', pipe(1, 0.13, LX * 2), storm, 0, -3.95, -1);
  for (let x = -9.5; x <= 9.5; x += 2.4) if (Math.abs(x + 4.7) > 0.6) put('storm', pipe(1.07, 0.08, 0.3), stormBand, x, -3.95, -1);
  put('storm', path([[3.4, -0.7, 2.8], [3.4, -1.15, 2.6], [3.4, -3.75, -0.5]], 0.24), stormBand);
  put('storm', new THREE.BoxGeometry(1.3, 0.8, 0.7), storm, 3.4, -0.5, 2.75);
  slab(1.2, 0.34, 3.4, 2.83, sMat({ color: '#17181b' }), 0.02, 0.04);

  // Water main: ductile iron with joints, a valve, and a branch up to a hydrant.
  const water = mat('water', { color: COLOR.water, metalness: 0.25, roughness: 0.42 }), joint = mat('water', { color: '#1d5cb0', metalness: 0.35, roughness: 0.4 });
  put('water', pipe(0.55, 0.06, LX * 2), water, 0, -2, 1.6);
  for (let x = -9; x <= 9; x += 3) put('water', pipe(0.64, 0.08, 0.34), joint, x, -2, 1.6);
  put('water', path([[5.4, -2, 1.6], [5.4, -2, 3.9], [5.4, 0.1, 3.9]], 0.13), water);
  put('water', new THREE.SphereGeometry(0.72, 24, 16), joint, -1.5, -2, 1.6);
  put('water', new THREE.CylinderGeometry(0.09, 0.09, 1.5, 14), joint, -1.5, -0.85, 1.6);
  const hydrant = sMat({ color: '#d8262b', roughness: 0.45 });
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.75, 18), hydrant), 5.4, 0.45, 3.9);
  add(new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 10, 0, 7, 0, 1.6), hydrant), 5.4, 0.82, 3.9);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.6, 12).rotateX(Math.PI / 2), hydrant), 5.4, 0.55, 3.9);

  // Gas line, with a service up to the property side.
  const gas = mat('gas', { color: COLOR.gas, roughness: 0.45 });
  put('gas', pipe(0.11, 0.03, LX * 2), gas, 0, -1.72, -4.6);
  put('gas', path([[1.2, -1.72, -4.6], [1.2, -1.5, -4.75], [1.2, -0.75, -6.98]], 0.05, 0.05), gas);

  // Fiber: six conduits between a vault and a handhole, opened for a stretch to show the cables; one crosses the road.
  const conduit = mat('fiber', { color: COLOR.fiber, roughness: 0.5 });
  const strands = ['#4d94ff', '#ff9c3d', '#4fd07a', '#b98a5e', '#c9ccd4', '#ffffff'].map((c) => mat('fiber', { color: c, emissive: c, emissiveIntensity: 0.25 }));
  for (let i = 0; i < 6; i++) {
    const y = -0.92 - Math.floor(i / 3) * 0.23, z = 4.67 + (i % 3) * 0.23;
    for (const [a, b] of [[-11, -6.9], [-5.1, 0.3], [2.7, 6.5], [7.5, 11]]) put('fiber', pipe(0.095, 0.02, b - a), conduit, (a + b) / 2, y, z);
    put('fiber', new THREE.CylinderGeometry(0.045, 0.045, 11.8, 10).rotateZ(Math.PI / 2), strands[i], 0.8, y, z);
  }
  put('fiber', path([[-6, -0.95, 4.2], [-6, -1.05, 2.6], [-6, -1.05, -3.6], [-6, -0.8, -5.6]], 0.11, 0.3), conduit);

  // Structures: vault, handholes and the storm manhole, all reaching the surface.
  const cast = mat('structure', { map: speckle(256, 256, '#bdb8ae', ['rgba(0,0,0,.1)', 'rgba(255,255,255,.14)'], 900, 1.8), roughness: 0.9 });
  const lid = mat('structure', { color: '#4b4e55', metalness: 0.55, roughness: 0.5 });
  const box = (w: number, h: number, d: number, x: number, z: number) => { put('structure', new THREE.BoxGeometry(w, h, d), cast, x, -h / 2 + 0.08, z); put('structure', new THREE.BoxGeometry(w * 0.8, 0.05, d * 0.8), lid, x, 0.12, z); };
  box(1.8, 1.7, 1.5, -6, 4.9); box(1, 1.35, 0.9, 7, 4.9); box(0.8, 1.1, 0.8, -6, -5.9);
  put('structure', new THREE.CylinderGeometry(0.68, 0.68, 2.5, 32), cast, -4.7, -2.15, -1);
  put('structure', new THREE.CylinderGeometry(0.38, 0.68, 0.75, 32), cast, -4.7, -0.55, -1);
  put('structure', new THREE.CylinderGeometry(0.4, 0.4, 0.2, 32), lid, -4.7, -0.07, -1);

  // ---- Camera and controls. Pressing on the model takes hold of it: from then on the wheel and trackpad zoom it and
  // never scroll the page, until a press outside, Escape, or the pointer leaving the preview. Before that the wheel
  // scrolls the page as usual. Touch: one finger turns, two fingers zoom and move; the page scrolls from around it.
  // `area` is the whole preview, so passing over its buttons and labels does not let go.
  const area = canvas.parentElement ?? canvas;
  let engaged = false;
  let held = 0; // buttons or fingers down on the model
  const onWheel = (e: WheelEvent) => {
    // OrbitControls ignores the wheel during a drag, which would let the page scroll: stop that here.
    if (engaged || e.ctrlKey) e.preventDefault(); else e.stopPropagation();
  };
  const engage = () => { engaged = true; held++; };
  const release = () => { held = Math.max(0, held - 1); };
  const leave = () => { if (!held) engaged = false; };
  const outside = (e: PointerEvent) => { if (!area.contains(e.target as Node)) { engaged = false; held = 0; } };
  const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') engaged = false; };
  // No middle-button auto-scroll and no text selection from a drag; keyboard focus is kept without moving the page.
  const onMouseDown = (e: MouseEvent) => { e.preventDefault(); canvas.focus({ preventScroll: true }); };
  area.addEventListener('wheel', onWheel, { capture: true, passive: false });
  area.addEventListener('pointerleave', leave);
  canvas.addEventListener('pointerdown', engage); canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('pointerup', release); window.addEventListener('pointercancel', release);
  window.addEventListener('pointerdown', outside, true); window.addEventListener('keydown', escape);
  // A click or tap (not a drag) on a pipe picks it. The road is glass to the click unless it is solid on screen.
  let down: { x: number; y: number } | null = null;
  const ray = new THREE.Raycaster(), spot = new THREE.Vector2();
  const onDown = (e: PointerEvent) => { down = e.isPrimary ? { x: e.clientX, y: e.clientY } : null; };
  const onUp = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || glass.want === 1) return;
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(spot.set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), camera);
    const hit = ray.intersectObjects(DEMO_ITEMS.map((i) => groups[i.id].group), true)[0];
    const kind = hit && DEMO_ITEMS.find((i) => groups[i.id].group === hit.object.parent)?.id;
    if (kind) opts.onPick(kind);
  };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointerup', onUp);
  const onLost = () => { if (!gone) opts.onLost(); };
  canvas.addEventListener('webglcontextlost', onLost);
  const controls = new OrbitControls(camera, canvas);
  canvas.style.touchAction = 'none';
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, enablePan: true, maxTargetRadius: 7, minDistance: 9, maxDistance: 46, minPolarAngle: 0.25, maxPolarAngle: 2.05, autoRotateSpeed: 0.55 });
  controls.cursor.copy(TARGET); // moving it sideways stays within reach of the model

  let width = 0, height = 0, far = 1;
  const reset = () => { controls.target.copy(TARGET); camera.position.copy(HOME).sub(TARGET).multiplyScalar(far).add(TARGET); controls.update(); wake(); };
  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    const was = far;
    width = w; height = h;
    far = Math.min(1.85, Math.max(1.12, 1.75 / (w / h)));
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    camera.position.sub(controls.target).multiplyScalar(far / was).add(controls.target);
    wake();
  };

  // ---- Drawing: only while on screen, and only while something moves.
  let raf = 0, onScreen = false, until = 0, gone = false;
  const glass = { road: 0.34, want: 0.34 };
  let picked: DemoKind | null = null;
  const at = new THREE.Vector3();
  const place = () => {
    const taken: { x: number; y: number; w2: number }[] = [];
    const list = DEMO_ITEMS.map((i) => { at.set(...LABEL_AT[i.id]); const d = at.distanceTo(camera.position); at.project(camera); return { i, d, x: ((at.x + 1) / 2) * width, y: ((1 - at.y) / 2) * height }; }).sort((a, b) => a.d - b.d);
    for (const { i, x, y } of list) {
      const el = labels.get(i.id);
      if (!el) continue;
      const w2 = el.offsetWidth / 2 + 6;
      const gap = el.offsetHeight + 2, top = 52 + el.offsetHeight; // below the tag in the corner
      const px0 = Math.max(w2, Math.min(width - w2, x)), py0 = Math.max(top, Math.min(height - 76, y - 14));
      const free = (h: number, v: number) => v >= top && h <= width - w2 && !(h + w2 > width - 60 && v < 180) && !taken.some((t) => Math.abs(t.x - h) < w2 + t.w2 && Math.abs(t.y - v) < gap);
      // Above its line first, then further along it; never below, where it would seem to name another pipe.
      const spots: [number, number][] = [0, 40, 80, 120, 160].flatMap((dx) => [0, 1, 2, 3].map((n): [number, number] => [px0 + dx, py0 - n * gap]));
      const [px, py] = spots.find(([h, v]) => free(h, v)) ?? [px0, py0];
      taken.push({ x: px, y: py, w2 });
      el.style.transform = `translate(${px}px, ${py}px) translate(-50%, -100%)`;
      el.style.opacity = picked && picked !== i.id ? '.35' : '1';
    }
  };
  // A device that cannot keep up (no graphics chip, old phone) gets a still, simpler picture instead of a slow page.
  // The next picture waits until the graphics side has finished the last one, so pictures never queue up.
  const gl = renderer.getContext() as WebGL2RenderingContext;
  let sync: WebGLSync | null = null, drawnAt = 0, slow = 0, simple = false;
  const busy = () => {
    if (!sync) return false;
    if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) return true;
    gl.deleteSync(sync); sync = null;
    slow = performance.now() - drawnAt > 90 ? slow + 1 : 0;
    if (slow >= 2 && !simple) {
      simple = true;
      controls.autoRotate = false; controls.enableDamping = false;
      renderer.setPixelRatio(Math.min(1, 640 / Math.max(width, 1)));
      renderer.setSize(width, height, false);
    }
    return false;
  };
  /** Blending only where it shows: solid things are cheaper to draw. A material must be rebuilt when this changes. */
  const seeThrough = (m: THREE.Material) => { const t = m.opacity < 0.995; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } };
  const frameNow = () => {
    raf = 0;
    if (gone || !onScreen) return;
    if (busy()) { raf = requestAnimationFrame(frameNow); return; }
    fit();
    const moved = controls.update();
    glass.road += (glass.want - glass.road) * (opts.still || simple ? 1 : 0.14);
    for (const m of surfaceMats) { m.opacity = glass.road; m.depthWrite = glass.road > 0.9; seeThrough(m); }
    surface.visible = glass.road > 0.02;
    for (const i of DEMO_ITEMS) for (const m of groups[i.id].mats) { const want = picked && picked !== i.id ? 0.14 : 1; m.opacity += (want - m.opacity) * (opts.still || simple ? 1 : 0.18); m.depthWrite = m.opacity > 0.6; seeThrough(m); }
    renderer.render(scene, camera);
    sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); drawnAt = performance.now();
    place();
    if (moved || controls.autoRotate || performance.now() < until) raf = requestAnimationFrame(frameNow);
  };
  function wake(ms = 900) { if (simple) ms = Math.min(ms, 60); until = Math.max(until, performance.now() + ms); if (!raf && onScreen && !gone) raf = requestAnimationFrame(frameNow); }
  controls.autoRotate = !opts.still;
  const stopTurning = () => { controls.autoRotate = false; wake(); };
  controls.addEventListener('start', stopTurning);
  controls.addEventListener('change', () => wake(200));
  const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) wake(); });
  io.observe(canvas);
  const ro = new ResizeObserver(() => wake(200)); ro.observe(canvas);
  reset();

  const turn = (dx: number, dy: number) => {
    stopTurning();
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    s.theta += dx; s.phi = Math.max(controls.minPolarAngle, Math.min(controls.maxPolarAngle, s.phi + dy));
    camera.position.setFromSpherical(s).add(controls.target);
  };
  return {
    setView: (v) => {
      glass.want = v === 'surface' ? 1 : v === 'both' ? 0.34 : 0;
      renderer.shadowMap.needsUpdate = true;
      wake(1500);
    },
    focus: (k) => { picked = k; wake(1500); },
    zoom: (dir) => {
      stopTurning();
      const off = camera.position.clone().sub(controls.target);
      off.setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, off.length() * (dir > 0 ? 0.78 : 1.28))));
      camera.position.copy(off).add(controls.target);
    },
    turn, reset,
    dispose: () => {
      gone = true; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); controls.dispose();
      area.removeEventListener('wheel', onWheel, { capture: true }); area.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('pointerdown', engage); canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('pointerup', release); window.removeEventListener('pointercancel', release);
      window.removeEventListener('pointerdown', outside, true); window.removeEventListener('keydown', escape);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('webglcontextlost', onLost);
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); for (const x of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose(); } });
      renderer.dispose();
    },
  };
}
