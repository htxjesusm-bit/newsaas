import { describe, expect, it } from 'vitest';
import { clipPath, ESTIMATE_NOTE, estimatePipes, isEstimate, isHomeLine, isPossible, offsetPath, type EstimateTile } from './estimatedPipes';
import type { GisFeature, LatLng } from './types';

const lat = 29.785, d = 0.002, ready = { water: true, sewer: true, storm: true };
const tile = (o: Partial<EstimateTile> = {}): EstimateTile => ({ key: '16/1/1', bbox: [-95.8, lat - d, -95.796, lat + d], streets: [{ c: [[-95.801, lat], [-95.795, lat]], w: true, u: true }], homes: [{ c: [-95.798, lat + 0.0002], w: true, u: true }], ...o });
const record = (layer: 'water' | 'sewer' | 'storm', noun: string, path: LatLng[]) => ({ id: `ref:${noun}`, layer, name: noun, geometry: { kind: 'line', path }, reference: { noun } }) as unknown as GisFeature;
const names = (fs: GisFeature[]) => fs.map((f) => f.name).sort();

describe('estimated pipes', () => {
  it('lays water, sewer and storm along a street and joins the home to all three', () => {
    expect(names(estimatePipes(tile(), [], ready))).toEqual(['Estimated sewer lateral', 'Estimated sewer main', 'Estimated storm drain', 'Estimated water main', 'Estimated water service line', 'Possible storm drain service line']);
  });
  it('says on every line that it is an estimate, never a record', () => {
    for (const f of estimatePipes(tile(), [], ready)) { expect(isEstimate(f)).toBe(true); expect(f.confidence).toBe('estimated'); expect(f.status).toBe(ESTIMATE_NOTE); expect(f.reference).toBeUndefined(); expect(f.depthM).toBeUndefined(); }
  });
  it('gives way to a recorded main, and joins the home to that main', () => {
    const out = estimatePipes(tile(), [record('water', 'Water main', [[lat + 0.00005, -95.802], [lat + 0.00005, -95.794]])], ready);
    expect(names(out)).toEqual(['Estimated sewer lateral', 'Estimated sewer main', 'Estimated storm drain', 'Estimated water service line', 'Possible storm drain service line']);
    const s = out.find((f) => f.name === 'Estimated water service line')!; expect(s.geometry.kind === 'line' && s.geometry.path[1][0]).toBeCloseTo(lat + 0.00005, 6);
  });
  it('fills only the stretch a recorded main leaves open', () => {
    const w = estimatePipes(tile({ homes: [] }), [record('water', 'Water main', [[lat, -95.802], [lat, -95.798]])], ready).filter((f) => f.layer === 'water');
    expect(w).toHaveLength(1); expect(w[0].geometry.kind === 'line' && Math.min(...w[0].geometry.path.map((p) => p[1]))).toBeGreaterThan(-95.798);
  });
  it('does not take an aqueduct for the street main, and leaves a home with its own service record alone', () => {
    expect(names(estimatePipes(tile(), [record('water', 'Aqueduct', [[lat, -95.802], [lat, -95.794]])], ready))).toContain('Estimated water main');
    expect(names(estimatePipes(tile(), [record('water', 'Water service line', [[lat, -95.798], [lat + 0.0002, -95.798]])], ready))).not.toContain('Estimated water service line');
  });
  it('gives a home outside every served area possible mains and a possible storm drain in its street, joins it to them, and draws nothing before records are in', () => {
    const rural = tile({ streets: [{ c: [[-95.801, lat], [-95.795, lat]], w: false, u: false }], homes: [{ c: [-95.798, lat + 0.0002], w: false, u: false }] });
    const out = estimatePipes(rural, [], ready); expect(names(out)).toEqual(['Possible sewer lateral', 'Possible sewer main', 'Possible storm drain', 'Possible storm drain service line', 'Possible water main', 'Possible water service line']);
    for (const f of out) { expect(isPossible(f)).toBe(true); expect(isEstimate(f)).toBe(true); expect(f.status).toBe(ESTIMATE_NOTE); }
    // A recorded main beside such a home is taken as its supply.
    expect(names(estimatePipes(rural, [record('water', 'Water main', [[lat, -95.802], [lat, -95.794]])], ready))).toEqual(['Estimated water service line', 'Possible sewer lateral', 'Possible sewer main', 'Possible storm drain', 'Possible storm drain service line']);
    expect(estimatePipes(tile(), [], { water: false, sewer: false, storm: false })).toEqual([]);
  });
  it('joins a home at the end of a long drive to its street, and gives one with no street for kilometres a private line', () => {
    const far = (t?: [number, number]) => estimatePipes(tile({ streets: [], homes: [{ c: [-95.798, lat], w: false, u: false, ...(t ? { t } : {}) }] }), [], ready);
    const joined = far([-95.79, lat + 0.003]); expect(names(joined)).toEqual(['Possible sewer lateral', 'Possible storm drain service line', 'Possible water service line']);
    for (const f of joined) { const g = f.geometry; expect(g.kind === 'line' && g.path[1][0]).toBeCloseTo(lat + 0.003, 6); expect(g.kind === 'line' && g.path[1][1]).toBeCloseTo(-95.79, 6); }
    expect(names(far())).toEqual(['Estimated private septic line', 'Estimated private well line']);
  });
  it('joins a building that stands right on the main', () => {
    for (const dy of [0, 4 / 110_540, -4 / 110_540]) { const out = estimatePipes(tile({ homes: [{ c: [-95.798, lat + dy], w: true, u: true }] }), [], ready).filter(isHomeLine); expect(names(out)).toEqual(['Estimated sewer lateral', 'Estimated water service line', 'Possible storm drain service line']); }
  });
  it('never calls a home\'s storm line more than possible, also at a recorded drain', () => {
    const out = estimatePipes(tile(), [record('storm', 'Storm sewer', [[lat, -95.802], [lat, -95.794]])], ready).filter((f) => f.layer === 'storm'); expect(names(out)).toEqual(['Possible storm drain service line']);
  });
  it('leaves no home without water, sewer and storm lines, however far it is from a street', () => {
    const homes = [0.0002, 0.0009, 0.0018].flatMap((dy) => [true, false].map((z) => ({ c: [-95.798, lat + dy] as [number, number], w: z, u: z })));
    const out = estimatePipes(tile({ homes }), [], ready); for (const l of ['water', 'sewer']) expect(out.filter((f) => f.layer === l && isHomeLine(f))).toHaveLength(homes.length);
    // 200 m off, the server sends the nearest street point (`t`); without one there is no drain to join.
    const told = estimatePipes(tile({ homes: homes.map((h) => ({ ...h, t: [-95.798, lat] as [number, number] })) }), [], ready).filter(isHomeLine); for (const l of ['water', 'sewer', 'storm']) expect(told.filter((f) => f.layer === l && !/private/.test(f.name))).toHaveLength(homes.length);
  });
  it('starts a home\'s lines at the wall, so the home itself can still be clicked', () => {
    for (const z of [true, false]) for (const f of estimatePipes(tile({ homes: [{ c: [-95.798, lat + 0.0002], w: z, u: z }] }), [], ready).filter(isHomeLine)) {
      const [a] = f.geometry.kind === 'line' ? f.geometry.path : []; expect(Math.hypot((a[0] - lat - 0.0002) * 110_540, (a[1] + 95.798) * 96_600)).toBeGreaterThan(4.8);
    }
  });
  it('runs a building\'s three lines side by side, never one over the other', () => {
    for (const dx of [0, 0.0001]) for (const f of [0.0002, -0.0003]) {
      const out = estimatePipes(tile({ homes: [{ c: [-95.798 + dx, lat + f], w: true, u: true }] }), [], ready).filter(isHomeLine), start = (l: string) => { const g = out.find((x) => x.layer === l)!.geometry; return g.kind === 'line' ? g.path[0] : [0, 0]; };
      const gap = (x: string, y: string) => { const [a, b] = [start(x), start(y)]; return Math.hypot((a[0] - b[0]) * 110_540, (a[1] - b[1]) * 96_600); };
      expect(gap('water', 'sewer')).toBeGreaterThan(3); expect(gap('water', 'storm')).toBeGreaterThan(1.5); expect(gap('sewer', 'storm')).toBeGreaterThan(1.5);
    }
  });
  it('keeps a street at 45 degrees on the same side in neighbouring tiles', () => {
    const k = 110_540 / (111_320 * Math.cos((lat * Math.PI) / 180));
    for (let q = 0; q < 200; q++) {
      const len = 0.004 + q * 0.00001, c: [number, number][] = [[-95.8 + len * k, lat - 0.002], [-95.8, lat - 0.002 + len]], mid = lat - 0.002 + len / 2;
      const side = (bbox: EstimateTile['bbox']) => { const w = estimatePipes({ key: 'k', bbox, streets: [{ c, w: true, u: true }], homes: [] }, [], ready).find((f) => f.name === 'Estimated water main')!.geometry; if (w.kind !== 'line') return 0; const [y, x] = w.path[0], t = (y - c[0][1]) / (c[1][1] - c[0][1]); return Math.sign(x - (c[0][0] + t * (c[1][0] - c[0][0]))); };
      expect(side([-95.81, lat - 0.01, -95.79, mid])).toBe(side([-95.81, mid, -95.79, lat + 0.01]));
    }
  });
  it('keeps the same side whichever way the street was drawn, and ends at the tile edge', () => {
    const y = (c: [number, number][]) => { const f = estimatePipes(tile({ homes: [], streets: [{ c, w: true, u: false }] }), [], ready)[0]; return f.geometry.kind === 'line' ? f.geometry.path : []; };
    const a = y([[-95.801, lat], [-95.795, lat]]), b = y([[-95.795, lat], [-95.801, lat]]);
    expect(a[0][0]).toBeCloseTo(b[0][0], 7); expect(Math.min(...a.map((p) => p[1]))).toBeCloseTo(-95.8, 6); expect(Math.max(...a.map((p) => p[1]))).toBeCloseTo(-95.796, 6);
  });
  it('keeps its distance round a bend and splits a path that leaves the box', () => {
    const o = offsetPath([[0, 0], [100, 0], [100, 100]], 4); expect(o[1][0]).toBeCloseTo(104, 5); expect(o[1][1]).toBeCloseTo(-4, 5);
    expect(clipPath([[-5, 5], [5, 5], [5, 15], [8, 15], [8, 5]], [0, 0, 10, 10])).toHaveLength(2);
  });
});
