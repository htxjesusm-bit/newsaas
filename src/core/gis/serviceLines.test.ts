import { describe, expect, it } from 'vitest';
import { estimatePipes, isHomeLine, layOutPipes, type EstimateTile } from './estimatedPipes';
import { ESTIMATE_VERSION, LIMITS, localMetres, Surroundings } from './serviceLines';
import { likeStreet, sameStreet } from './streetNames';
import type { GisFeature, LatLng } from './types';

/** Small made-up neighbourhoods, in metres east and north of a corner, so each rule can be read off the numbers. */
const ready = { water: true, sewer: true, storm: true };
type P = [number, number];
const world = (lat = 35, lng = -90) => { const m = localMetres(lat); return { ll: ([x, y]: P): P => [lng + x / m.x, lat + y / m.y], xy: ([la, ln]: LatLng): P => [(ln - lng) * m.x, (la - lat) * m.y] }; };
interface Road { id?: number; n?: string[]; c: P[]; only?: 'barrier' | 'main'; zone?: boolean }
interface House { at: P; a?: string[]; w?: boolean; u?: boolean; size?: P; other?: boolean; outside?: boolean }
function town(roads: Road[], houses: House[], o: { lat?: number; box?: [number, number, number, number]; reach?: number; parcels?: P[][] } = {}) {
  const { ll, xy } = world(o.lat), [w, s, e, n] = o.box ?? [-500, -500, 500, 500], a = ll([w, s]), b = ll([e, n]);
  const ring = ([x, y]: P, [W, H]: P = [12, 10]) => ([[x - W / 2, y - H / 2], [x + W / 2, y - H / 2], [x + W / 2, y + H / 2], [x - W / 2, y + H / 2], [x - W / 2, y - H / 2]] as P[]).map(ll);
  const tile: EstimateTile = {
    v: ESTIMATE_VERSION, key: '16/1/1', bbox: [a[0], a[1], b[0], b[1]], reach: o.reach ?? LIMITS.maxM,
    streets: roads.map((r, i) => ({ id: r.id ?? i + 1, c: r.c.map(ll), w: r.zone ?? true, u: r.zone ?? true, ...(r.n ? { n: r.n } : {}), ...(r.only ? { only: r.only } : {}) })),
    blocks: houses.map((h) => ({ r: ring(h.at, h.size), ...(h.other ? {} : { home: true }) })),
    homes: houses.flatMap((h, i) => (h.other || h.outside ? [] : [{ c: ll(h.at), w: h.w ?? true, u: h.u ?? true, b: i, ...(h.a ? { a: h.a } : {}) }])),
    ...(o.parcels ? { parcels: o.parcels.map((r) => r.map(ll)) } : {}),
  };
  const run = (records: GisFeature[] = []) => { const out = layOutPipes(tile, records, ready); return { ...out, lines: out.features.filter(isHomeLine).map((f) => { const p = f.geometry.kind === 'line' ? f.geometry.path.map(xy) : []; return { kind: f.layer, name: f.name, from: p[0], to: p[p.length - 1] }; }) }; };
  return { tile, run, ll };
}
const main = (ll: (p: P) => P, layer: 'water' | 'sewer' | 'storm', c: P[], noun = 'Water main') => ({ id: `ref:${layer}`, layer, name: noun, reference: { noun }, geometry: { kind: 'line', path: c.map((p) => { const [x, y] = ll(p); return [y, x] as LatLng; }) } }) as unknown as GisFeature;
const street = (y: number, n?: string): Road => ({ c: [[-400, y], [400, y]], ...(n ? { n: [n] } : {}) });

describe('a service line goes only to the street its house fronts', () => {
  it('a house backing onto another street: joins its own street by address, not the nearer main behind it', () => {
    const { run } = town([street(0, 'Front Street'), street(70, 'Back Street')], [{ at: [0, 40], a: ['Front Street'] }]);
    const { lines } = run(); expect(lines.map((l) => l.kind).sort()).toEqual(['sewer', 'storm', 'water']);
    for (const l of lines) expect(Math.abs(l.to[1])).toBeLessThan(4.5);
  });
  it('draws nothing when the street of the address is not on the map and the nearest one has another name', () => {
    const { run } = town([street(70, 'Back Street')], [{ at: [0, 40], a: ['Front Street'] }]);
    const out = run(); expect(out.lines).toEqual([]); expect(new Set(out.rejected.map((r) => r.why))).toEqual(new Set(['address on another street']));
  });
  it('a recorded main behind the house never stands in for the street in front', () => {
    const { run, ll } = town([street(0, 'Front Street'), street(60, 'Back Street')], [{ at: [0, 35], a: ['Front Street'] }]);
    const water = run([main(ll, 'water', [[-400, 60], [400, 60]])]).lines.find((l) => l.kind === 'water')!; expect(Math.abs(water.to[1])).toBeLessThan(4.5);
  });
  it('a private road: homes in a park join their own lane, though the park has one address on the road outside', () => {
    const homes: House[] = [10, 30, 50, 70].flatMap((x) => [{ at: [x, 40] as P }, { at: [x, 80] as P }]);
    const { run } = town([street(0, 'County Road'), { c: [[0, 60], [90, 60]] }], homes);
    const { lines } = run(); expect(lines).toHaveLength(homes.length * 3); for (const l of lines) expect(Math.abs(l.to[1] - 60)).toBeLessThan(4.5);
  });
  it('a park whose lanes are not mapped: no line runs past other homes to the road outside', () => {
    const { run } = town([street(0, 'County Road')], [{ at: [0, 20] }, { at: [0, 45] }, { at: [0, 70] }, { at: [14, 20] }, { at: [14, 45] }]);
    for (const l of run().lines) expect(l.from[1]).toBeLessThan(20);
  });
  it('a house without an address whose nearest street is hidden: no line, never a second street', () => {
    const at = (y: number) => town([street(0), street(y)], [{ at: [0, 60] }, { at: [0, 30], size: [60, 10] }]).run().lines.filter((l) => l.from[1] > 50).length;
    expect(at(125)).toBe(0); expect(at(95)).toBe(3); // the street at 95 is the nearest one itself
  });
  it('a cul-de-sac: each house joins the end of its own street, not the street behind', () => {
    const { run } = town([{ c: [[-200, 0], [0, 0]], n: ['Oak Court'] }, { c: [[70, -200], [70, 200]], n: ['Elm Street'] }], [{ at: [30, 0], a: ['Oak Ct'] }, { at: [8, 32], a: ['Oak Ct'] }, { at: [8, -32], a: ['Oak Ct'] }]);
    const { lines } = run(); expect(lines).toHaveLength(9); for (const l of lines) expect(l.to[0]).toBeLessThan(1);
  });
  it('without an address, the end of a cul-de-sac behind a house is not taken for its street', () => {
    const court: Road = { c: [[0, -200], [0, 0]], n: ['Oak Court'] };
    const back = town([court, street(75, 'Front Street')], [{ at: [0, 30] }]).run(); expect(back.lines).toEqual([]); expect(new Set(back.rejected.map((r) => r.why))).toEqual(new Set(['only the end of another street is near']));
    for (const l of town([court, street(75, 'Front Street')], [{ at: [0, 30], a: ['Front St'] }]).run().lines) expect(l.to[1]).toBeGreaterThan(70);
    expect(town([court], [{ at: [0, 30] }]).run().lines).toHaveLength(3); // the only street there
    expect(town([court, street(75, 'Front Street')], [{ at: [25, -60] }]).run().lines).toHaveLength(3); // beside it, not at its end
  });
  it('two streets equally near and no address: no line, as which one it fronts cannot be told', () => {
    const at = (x: number, a?: string[]) => town([street(0, 'Front Street'), { c: [[0, -200], [0, 200]], n: ['Side Street'] }], [{ at: [x, 30], ...(a ? { a } : {}) }]).run().lines.length;
    expect(at(31)).toBe(0); expect(at(31, ['Side St'])).toBe(3); expect(at(45)).toBe(3);
  });
  it('a long building whose middle and walls point at different streets, and no address: no line', () => {
    const at = (a?: string[]) => town([street(0, 'Front Street'), { c: [[60, -200], [60, 200]], n: ['Side Street'] }], [{ at: [0, 40], size: [100, 12], ...(a ? { a } : {}) }]).run().lines.length;
    expect(at()).toBe(0); expect(at(['Front St'])).toBe(3);
    // The side street lies far from the middle of a very long building, and still right beside its wall.
    const far = (x: number) => town([street(0, 'Front Street'), { c: [[x, -200], [x, 200]], n: ['Side Street'] }], [{ at: [0, 40], size: [240, 30] }]).run().lines.length;
    expect(far(125)).toBe(0); expect(far(190)).toBe(3);
  });
  it('a corner lot: the address decides, and without one the nearer street', () => {
    const roads: Road[] = [street(0, 'Main Street'), { c: [[0, -400], [0, 400]], n: ['Side Street'] }];
    for (const l of town(roads, [{ at: [20, 30], a: ['Main St'] }]).run().lines) expect(Math.abs(l.to[1])).toBeLessThan(4.5);
    for (const l of town(roads, [{ at: [20, 30] }]).run().lines) expect(Math.abs(l.to[0])).toBeLessThan(4.5);
  });
  it('a deep rural lot: a long line to its own road, up to the set limit', () => {
    const deep = (y: number, limits = {}) => { const t = town([street(0, 'County Road 12')], [{ at: [0, y], a: ['CR 12'] }]); return layOutPipes(t.tile, [], ready, { ...LIMITS, ...limits }).features.filter(isHomeLine); };
    expect(deep(220)).toHaveLength(3); expect(deep(LIMITS.maxM + 40)).toHaveLength(0); expect(deep(220, { maxM: 150 })).toHaveLength(0);
  });
  it('a house at a tile edge: finds its street in the next tile, and only one tile draws it', () => {
    const roads = [street(0, 'Main Street')], house: House = { at: [0, 30], a: ['Main Street'] };
    const here = town(roads, [house], { box: [-500, 20, 500, 500] }), next = town(roads, [{ ...house, outside: true }], { box: [-500, -500, 500, 20] });
    expect(here.run().lines).toHaveLength(3); expect(here.run().features.filter((f) => !isHomeLine(f))).toEqual([]); // the main itself is the other tile's
    expect(next.run().lines).toEqual([]); expect(next.run().features.filter((f) => !isHomeLine(f))).toHaveLength(3);
  });
  it('a house with no valid main gets no line at all', () => {
    expect(town([], [{ at: [0, 0] }]).run().lines).toEqual([]);
    expect(town([{ ...street(20), only: 'barrier' }], [{ at: [0, 0] }]).run().lines).toEqual([]); // a motorway, a ramp or an alley
  });
});

describe('an address and a private lane', () => {
  it('a home on a private lane joins the lane, though its address names the highway beyond', () => {
    const { lines } = town([street(0, 'Pacific Highway'), { c: [[-90, 60], [90, 60]] }], [{ at: [0, 75], a: ['Pacific Highway'] }]).run();
    expect(lines).toHaveLength(3); for (const l of lines) expect(Math.abs(l.to[1] - 60)).toBeLessThan(4.5);
  });
  it('a service road behind the house does not take the place of the street in front', () => {
    for (const l of town([street(0, 'Main Street'), { c: [[-90, 42], [90, 42]] }], [{ at: [0, 28], a: ['Main Street'] }]).run().lines) expect(Math.abs(l.to[1])).toBeLessThan(4.5);
  });
  it('an address whose street is not mapped: the unnamed lane right beside the home will do, one further off will not', () => {
    const lane = (y: number) => town([{ c: [[-90, 0], [90, 0]] }], [{ at: [0, y], a: ['Lakeview Lane'] }]).run().lines.length;
    expect(lane(18)).toBe(3); expect(lane(110)).toBe(0);
  });
});

describe('what stops a service line', () => {
  it('another building in the way', () => {
    const out = town([street(0, 'Main Street')], [{ at: [0, 60], a: ['Main Street'] }, { at: [0, 25], size: [60, 10], a: ['Main Street'] }]).run();
    expect(out.lines).toHaveLength(3); expect(out.rejected.filter((r) => r.why === 'another building in the way')).toHaveLength(3);
  });
  it('a different road in the way, even when the address is beyond it', () => {
    const out = town([street(0, 'Main Street'), { ...street(20), only: 'barrier' }], [{ at: [0, 45], a: ['Main Street'] }]).run();
    expect(out.lines).toEqual([]); expect(out.rejected.every((r) => r.why === 'a different road in the way')).toBe(true);
  });
  it('the lot of another house, from its parcel or, without parcels, from running close past the house', () => {
    const lot = (x0: number, y0: number, x1: number, y1: number): P[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
    const houses: House[] = [{ at: [0, 80], a: ['Main Street'] }, { at: [18, 25], a: ['Main Street'] }], roads = [street(0, 'Main Street')];
    expect(town(roads, houses).run().lines).toHaveLength(6);
    const out = town(roads, houses, { parcels: [lot(-15, 50, 40, 110), lot(-15, 5, 40, 50)] }).run(); expect(out.lines).toHaveLength(3); expect(out.rejected.every((r) => r.why === 'the lot of another house')).toBe(true);
    const back = town(roads, [houses[0], { at: [6.5, 25], a: ['Main Street'] }]).run().lines.filter((l) => l.from[1] > 50); expect(back.length).toBeGreaterThan(0); for (const l of back) expect(l.from[0]).toBeLessThanOrEqual(-2.5);
  });
  it('a line longer than the way to its street and a small margin', () => {
    const { run, ll } = town([street(0, 'Main Street')], [{ at: [0, 30], a: ['Main Street'] }]);
    const out = run([main(ll, 'water', [[-400, -28], [-60, -28]]), main(ll, 'water', [[-60, -28], [400, -28]])]); // recorded, 28 m beyond the street
    expect(out.lines.filter((l) => l.kind === 'water')).toEqual([]); expect(out.rejected.map((r) => r.why)).toEqual(['too long for the lot']);
  });
  it('starts at the wall of a building whose middle lies outside it, such as a U-shaped one', () => {
    const t = town([street(0)], [{ at: [0, 40] }]), u: P[] = [[-15, 30], [15, 30], [15, 50], [8, 50], [8, 36], [-8, 36], [-8, 50], [-15, 50], [-15, 30]];
    for (const r of [u, u.map(([x, y]): P => [x, 80 - y])]) { // open to the back, and open to the street
      const tile = { ...t.tile, blocks: [{ r: r.map(t.ll), home: true }], homes: [{ ...t.tile.homes[0], c: t.ll([0, 42]) }] }, lines = layOutPipes(tile, [], ready).features.filter(isHomeLine); expect(lines).toHaveLength(3);
      for (const f of lines) { const [y, x] = f.geometry.kind === 'line' ? f.geometry.path[0] : [0, 0], [px, py] = world().xy([y, x]); expect(Math.min(...r.slice(1).map((v, i) => { const q = r[i], L = (v[0] - q[0]) ** 2 + (v[1] - q[1]) ** 2, k = Math.max(0, Math.min(1, ((px - q[0]) * (v[0] - q[0]) + (py - q[1]) * (v[1] - q[1])) / L)); return Math.hypot(px - q[0] - k * (v[0] - q[0]), py - q[1] - k * (v[1] - q[1])); }))).toBeLessThan(0.1); }
    }
  });
  it('starts at the nearest wall where the main runs under the edge of the building', () => {
    for (const l of town([street(0)], [{ at: [0, 6], size: [20, 24] }, { at: [9, 26], size: [10, 8] }]).run().lines.filter((x) => x.from[1] < 20)) { expect(l.from[1]).toBeCloseTo(-6, 1); expect(Math.hypot(l.to[0] - l.from[0], l.to[1] - l.from[1])).toBeLessThan(11); }
  });
  it('steps aside along its own wall for a shed, and stays on its own street', () => {
    const { lines } = town([street(0, 'Main Street')], [{ at: [0, 40], size: [24, 10], a: ['Main Street'] }, { at: [0, 20], size: [6, 5], other: true }]).run();
    expect(lines).toHaveLength(3); for (const l of lines) { expect(Math.abs(l.from[0])).toBeGreaterThan(3); expect(l.to[0]).toBeCloseTo(l.from[0], 1); }
  });
});

describe('the final gate', () => {
  const at = (lat = 35) => { const m = localMetres(lat); return ([x, y]: P): P => [x / m.x, y / m.y]; }, box = (x: number, y: number, h = 5): P[] => [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h], [x - h, y - h]];
  const setUp = (blocks: { r: P[]; home?: boolean }[], roads: P[][] = [[[-100, 0], [100, 0]]]) => { const k = at(), m = localMetres(35), s = new Surroundings(roads.map((c, i) => ({ id: i + 1, c: c.map(k), w: true, u: true })), [{ r: box(0, 40), home: true }, ...blocks].map((b) => ({ ...b, r: b.r.map(k) })), [{ c: k([0, 40]), w: true, u: true, b: 0 }], [], 200, LIMITS, ([x, y]) => [x * m.x, y * m.y]); return { s, spot: s.spots[0], front: { road: s.roads[0], d: 35 } }; };
  it('judges a finished line by itself, however it was made', () => {
    const run = (o: ReturnType<typeof setUp>, l: { from: P; to: P }) => o.s.gate(o.spot, l, o.front), ok = { from: [0, 35] as P, to: [0, 0] as P };
    expect(run(setUp([]), ok)).toBeNull();
    expect(run(setUp([{ r: box(0, 20) }]), ok)).toBe('another building in the way');
    expect(run(setUp([{ r: box(0, 2) }]), ok)).toBe('another building in the way'); // ends inside it
    expect(run(setUp([], [[[-100, 0], [100, 0]], [[-100, 15], [100, 15]]]), ok)).toBe('a different road in the way');
    expect(run(setUp([], [[[-100, 0], [100, 0]], [[-100, 90], [100, 90]]]), { from: [0, 45], to: [0, 88] })).toBe('no main in its street');
    expect(run(setUp([]), { from: [0, 35], to: [90, 0] })).toBe('too long for the lot');
    expect(run(setUp([]), { from: [0, 35], to: [NaN, 0] })).toBe('road data missing here');
  });
});

describe('service and data', () => {
  it('draws no line where the data shows no public system, and keeps the possible mains', () => {
    const out = town([{ ...street(0, 'Farm Road'), zone: false }], [{ at: [0, 30], w: false, u: false }]).run();
    expect(out.lines).toEqual([]); expect(new Set(out.rejected.map((r) => r.why))).toEqual(new Set(['no public system known here']));
    expect(out.features.map((f) => f.name).sort()).toEqual(['Possible sewer main', 'Possible storm drain', 'Possible water main']);
  });
  it('draws only the water line where only water is served', () => {
    expect(town([street(0)], [{ at: [0, 30], w: true, u: false }]).run().lines.map((l) => l.kind)).toEqual(['water']);
  });
  it('a recorded main in the street counts as service; a septic record on the property rules a sewer line out', () => {
    const t = town([{ ...street(0), zone: false }], [{ at: [0, 30], w: false, u: false }]);
    expect(t.run([main(t.ll, 'water', [[-400, 3], [400, 3]])]).lines.map((l) => l.name)).toEqual(['Estimated water service line']);
    const s = town([street(0)], [{ at: [0, 30] }]), [x, y] = s.ll([4, 34]);
    const septic = { id: 'ref:s', layer: 'sewer', name: 'Permit 1', reference: { noun: 'Septic system (property record)' }, geometry: { kind: 'point', at: [y, x] } } as unknown as GisFeature;
    expect(s.run([septic]).lines.map((l) => l.kind).sort()).toEqual(['storm', 'water']);
  });
  it('missing data never counts as a pass: no outline, no roads or a stretch that was not read means no line', () => {
    const { tile } = town([street(0)], [{ at: [0, 30] }]), why = (t: EstimateTile) => { const o = layOutPipes(t, [], ready); expect(o.features.filter(isHomeLine)).toEqual([]); return [...new Set(o.rejected.map((r) => r.why))]; };
    expect(estimatePipes(tile, [], ready).filter(isHomeLine)).toHaveLength(3);
    expect(why({ ...tile, blocks: [], homes: [{ c: tile.homes[0].c, w: true, u: true }] })).toEqual(['building outlines missing here']);
    expect(why({ ...tile, blocks: tile.blocks.map((b) => ({ ...b, guess: true })) })).toEqual(['building outlines missing here']);
    expect(why({ ...tile, streets: [] })).toEqual(['no street in reach']);
    const edge = town([street(-60)], [{ at: [0, 10] }], { box: [-500, 0, 500, 500], reach: 40 }); expect(why(edge.tile)).toEqual(['no street in reach']);
  });
  it('a house known only by its address stands in the way of others', () => {
    const { tile } = town([street(0, 'Front Street')], [{ at: [0, 60], a: ['Front Street'] }, { at: [0, 30], size: [16, 16] }]);
    const lines = layOutPipes({ ...tile, blocks: tile.blocks.map((b, i) => (i ? { ...b, guess: true } : b)) }, [], ready).features.filter(isHomeLine); expect(lines).toEqual([]);
  });
  it('works without names or homes', () => {
    const { tile } = town([street(0)], [{ at: [0, 30] }]);
    expect(estimatePipes({ ...tile, blocks: [], homes: [], streets: [] }, [], ready)).toEqual([]);
  });
  it('measures true metres in every state', () => {
    // The radii of curvature of the WGS84 ellipsoid, exact.
    const A = 6_378_137, E2 = 0.00669437999014, rad = Math.PI / 180;
    for (const lat of [19, 21.3, 30, 45, 61.2, 71.4]) { const q = 1 - E2 * Math.sin(lat * rad) ** 2, m = localMetres(lat); expect(Math.abs(m.x / ((A / Math.sqrt(q)) * Math.cos(lat * rad) * rad) - 1)).toBeLessThan(1e-4); expect(Math.abs(m.y / (((A * (1 - E2)) / q ** 1.5) * rad) - 1)).toBeLessThan(1e-4); }
    for (const lat of [19.7, 61.2]) { const l = town([street(0)], [{ at: [0, 30] }], { lat }).run().lines.find((q) => q.kind === 'sewer')!; expect(l.from[1]).toBeCloseTo(25, 0); expect(l.to[1]).toBeCloseTo(0, 1); }
  });
});

describe('street names', () => {
  it('knows one street written two ways, and tells different ones apart', () => {
    for (const [a, b] of [['6643 N MAIN ST'.slice(5), 'North Main Street'], ['South 272ND Street', 'S 272nd St'], ['CR 12', 'County Road 12'], ['State Highway 16', 'TX 16'], ['PEPPERRELL PLACE ST', 'Pepperrell Place Street'], ['North Ave', 'North Avenue'], ['SADDLEWOOD', 'Saddlewood Drive'], ['MC QUEEN RD', 'McQueen Road'], ['First Avenue', '1st Ave'], ['68 Street', '68th Street'], ['92 HWY', 'US 92'], ["CADE'S Cove", 'Cades Cove']]) expect([a, b, sameStreet(a, b)]).toEqual([a, b, true]);
    for (const [a, b] of [['N Main St', 'S Main St'], ['Oak Court', 'Oak Lane'], ['12th Street', '13th Street'], ['CR 12', 'County Road 121'], ['', 'Main Street']]) expect([a, b, sameStreet(a, b)]).toEqual([a, b, false]);
    for (const [a, b, like] of [['FOREST HILL Drive', 'Forest Hills Drive', true], ['EAST RIDGE Drive', 'Eastridge Drive', true], ['West Side Dr', 'Westside Drive', true], ['NORTH GATE BLVD', 'Northgate Boulevard', true], ['CONNOR GOVE Court', 'Connor Grove Court', true], ['RAYMOND Drive', 'Raymond Street', true], ['South 274TH Street', 'South 274th Place', false], ['12th Street', '13th Street', false], ['Oak Lane', 'Elm Lane', false], ['N Main St', 'S Main St', false]] as const) expect([a, b, likeStreet(a, b)]).toEqual([a, b, like]);
  });
});
