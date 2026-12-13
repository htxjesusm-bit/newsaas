/**
 * Display generalization for zoomed-out map views (never stored; source records keep their full geometry):
 * - mergeLines joins line segments of one layer that continue each other: through a node where two segments meet,
 *   and through a junction along the straightest continuing segment (within 45°), so a pipe network split into
 *   thousands of short records becomes far fewer continuous routes;
 * - simplify reduces each route's vertices with Douglas–Peucker at a tolerance below one screen pixel.
 */
type P = [number, number];

const key = (p: P) => `${Math.round(p[0] * 1e6)},${Math.round(p[1] * 1e6)}`;

/** Merges lines that continue each other (degree-2 nodes). Returns the merged paths and how many inputs each holds. */
export function mergeLines(paths: P[][]): { path: P[]; parts: number }[] {
  const ends = new Map<string, number[]>(); // node -> indexes of paths touching it at an end
  paths.forEach((p, i) => { for (const e of [p[0], p[p.length - 1]]) { const k = key(e); (ends.get(k) ?? ends.set(k, []).get(k)!).push(i); } });
  const used = new Uint8Array(paths.length);
  const out: { path: P[]; parts: number }[] = [];
  // Unused path continuing from node k: the only other one at a two-path node; at a junction the straightest (≤ 45°).
  const k0 = Math.cos(((paths[0]?.[0]?.[1] ?? 0) * Math.PI) / 180);
  const heading = (a: P, b: P) => Math.atan2(b[1] - a[1], (b[0] - a[0]) * k0);
  const next = (k: string, inHeading: number) => {
    const at = ends.get(k)!.filter((j) => !used[j]);
    if (!at.length) return -1;
    if (ends.get(k)!.length === 2) return at[0];
    let best = -1, dev = Math.PI / 4;
    for (const j of at) {
      const p = paths[j]; const startHere = key(p[0]) === k;
      const h = startHere ? heading(p[0], p[1]) : heading(p[p.length - 1], p[p.length - 2]);
      let d = Math.abs(h - inHeading); if (d > Math.PI) d = 2 * Math.PI - d;
      if (d < dev) { dev = d; best = j; }
    }
    return best;
  };
  for (let i = 0; i < paths.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    let line = paths[i].slice(); let parts = 1;
    for (const dir of [1, -1]) {
      for (;;) {
        const tip = dir === 1 ? line[line.length - 1] : line[0];
        const prev = dir === 1 ? line[line.length - 2] : line[1];
        const j = next(key(tip), heading(prev, tip));
        if (j < 0) break;
        used[j] = 1; parts++;
        let p = paths[j];
        const tk = key(tip);
        if (dir === 1) { if (key(p[0]) !== tk) p = p.slice().reverse(); line = line.concat(p.slice(1)); }
        else { if (key(p[p.length - 1]) !== tk) p = p.slice().reverse(); line = p.slice(0, -1).concat(line); }
      }
    }
    out.push({ path: line, parts });
  }
  return out;
}

/** Douglas–Peucker in degrees (longitude scaled by cos(latitude) so the tolerance is even in both directions). */
export function simplify(path: P[], tol: number): P[] {
  if (path.length < 3) return path;
  const k = Math.cos((path[0][1] * Math.PI) / 180);
  const keep = new Uint8Array(path.length); keep[0] = keep[path.length - 1] = 1;
  const stack: [number, number][] = [[0, path.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = path[a][0] * k, ay = path[a][1], bx = path[b][0] * k, by = path[b][1];
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    let far = -1, best = t2;
    for (let i = a + 1; i < b; i++) {
      const px = path[i][0] * k, py = path[i][1];
      let t = len ? ((px - ax) * dx + (py - ay) * dy) / len : 0; t = Math.max(0, Math.min(1, t));
      const ex = ax + t * dx - px, ey = ay + t * dy - py, d = ex * ex + ey * ey;
      if (d > best) { best = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return path.filter((_, i) => keep[i]);
}
