import { describe, expect, it } from 'vitest';
import { drawn, insideAreas, padded, placed, roadUse, spotsOf, streetOf, toStreet, zoned } from './estimateTile';
import { localMetres } from '../../src/core/gis/serviceLines';

const sq = (a: number, b: number): [number, number][] => [[a, a], [b, a], [b, b], [a, b], [a, a]];
describe('zones for estimated pipes', () => {
  it('counts a hole in a service area as outside', () => {
    const a = [{ rings: [sq(0, 10), sq(4, 6)] }];
    expect(insideAreas([2, 2], a)).toBe(true); expect(insideAreas([5, 5], a)).toBe(false); expect(insideAreas([11, 5], a)).toBe(false);
  });
  const m = localMetres(36.7), at = (x: number, y: number): [number, number] => [-91.5 + x / m.x, 36.7 + y / m.y];
  const b = (x: number, y: number, o: Record<string, unknown> = {}, half = 6) => ({ attributes: { OCC_CLS: 'Residential', SQMETERS: 4 * half * half, ...o }, centroid: { x: at(x, y)[0], y: at(x, y)[1] }, geometry: { rings: [[at(x - half, y - half), at(x + half, y - half), at(x + half, y + half), at(x - half, y + half), at(x - half, y - half)]] } });
  const ad = (x: number, y: number, no: string, st: string, t = 'Residential') => ({ Longitude: at(x, y)[0], Latitude: at(x, y)[1], AddNo_Full: no, StNam_Full: st, Addr_Type: t });
  it('keeps every building, and adds an address only where no building stands', () => {
    const { homes, blocks } = spotsOf([b(0, 0), b(0, 300, {}, 50)], [20, 220, 120, 125, 150].map((y, i) => ad(0, y, String(i + 1), 'Oak Street')).concat(ad(0, 160, '9', 'Oak Street', 'Vacant'), { Longitude: null, Latitude: null } as never), m);
    expect(homes.map((h) => Math.round((h.c[1] - 36.7) * m.y))).toEqual([0, 300, 120, 150]); expect(blocks).toHaveLength(4); expect(homes.map((h) => h.b)).toEqual([0, 1, 2, 3]);
  });
  it('ignores a fake road drawn across the country', () => {
    expect(drawn([[-74.4, 41.4], [-109.2, 39]])).toBe(false); expect(drawn([[-98.2, 39.78], [-98.1, 39.78]])).toBe(true); expect(drawn([[-98.2, 39.78]])).toBe(false);
  });
  it('takes an outline with impossible positions as missing, so the house gets no line and the area still loads', () => {
    const bad = b(0, 0); bad.geometry = { rings: [[[-10931000, 4833000], [-10930990, 4833000], [-10930990, 4833010], [-10931000, 4833010], [-10931000, 4833000]]] } as never;
    const { homes, blocks } = spotsOf([bad, b(60, 0)], [], m); expect(homes).toHaveLength(2); expect(blocks.map((x) => !!x.guess)).toEqual([true, false]);
  });
  it('counts a house once when another map draws it a few metres away', () => {
    const at = (x: number, y: number, dx: number, dy: number) => { const [cx, cy] = [-91.5 + x / m.x, 36.7 + y / m.y]; return [[-dx, -dy], [-dx, dy], [dx, dy], [dx, -dy], [-dx, -dy]].map(([a, c]): [number, number] => [cx + a / m.x, cy + c / m.y]); };
    const { homes, blocks } = spotsOf([b(0, 0)], [], m, [at(6.5, 0, 8, 6), at(40, 0, 6, 6)]); // the first one's middle lies just outside
    expect(homes).toHaveLength(1); expect(blocks.map((x) => [x.of, !!x.home])).toEqual([[undefined, true], [0, false], [undefined, true]]);
  });
  it('adds the buildings FEMA lacks from the other maps, once, and gives an address the outline it lies in', () => {
    const ring = (x: number, y: number, h = 6) => b(x, y, {}, h).geometry.rings[0], { homes, blocks } = spotsOf([b(0, 0)], [ad(102, 0, '5', 'Oak Street'), ad(300, 0, '9', 'Oak Street')], m, [ring(0.2, 0), ring(0, 2), ring(100, 0), ring(200, 0), ring(260, 0, 2)]);
    expect(homes.map((h) => [Math.round((h.c[0] + 91.5) * m.x), h.a?.[0], !!blocks[h.b].guess])).toEqual([[0, undefined, false], [100, 'Oak Street', false], [300, 'Oak Street', true]]);
    expect(blocks.slice(3).map((x) => [x.of, !!x.home])).toEqual([[0, false], [undefined, true], [undefined, false]]); // what sticks out of the first house, a house, a shed
  });
  it('keeps every separate part of a building', () => {
    const one = b(0, 0), two = b(40, 0), ccw = (r: [number, number][]) => [...r].reverse(), { blocks, homes } = spotsOf([{ ...one, geometry: { rings: [ccw(one.geometry.rings[0]), ccw(two.geometry.rings[0])] } }], [], m);
    expect(homes).toHaveLength(1); expect(blocks.map((x) => x.of)).toEqual([undefined, 0]);
  });
  it('keeps sheds and barns as things in the way, never as homes', () => {
    const { homes, blocks } = spotsOf([b(0, 0), b(30, 0, { OUTBLDG: 'Y' }), b(60, 0, { OCC_CLS: 'Agriculture' })], [], m); expect(homes).toHaveLength(1); expect(blocks.map((x) => !!x.home)).toEqual([true, false, false]);
  });
  it('takes the street from the address points, else from FEMA, and ignores an address that many buildings share', () => {
    expect(spotsOf([b(0, 0, { PROP_ADDR: '12 ELM ST' }), b(100, 0, { PROP_ADDR: '14 ELM ST APT 3' })], [ad(2, 0, '5', 'Oak Street')], m).homes.map((h) => h.a)).toEqual([['Oak Street'], ['ELM ST']]);
    expect(spotsOf([0, 1, 2, 3].map((i) => b(i * 100, 0)), [0, 1, 2, 3].map((i) => ad(i * 100, 0, '1255', 'Arizona Avenue')), m).homes.every((h) => h.a === undefined)).toBe(true);
    expect(streetOf('6643 CADE S CV')).toEqual({ key: '6643 CADE S CV', street: 'CADE S CV' }); expect(streetOf('123 25TH DRIVE SOUTH UNIT 4')?.street).toBe('25TH DRIVE SOUTH'); expect(['4312 48 STREET', '43-12 48 STREET', '43-12 A 68 Street', '12 1/2 N MAIN ST', '12 N 5TH ST'].map((x) => streetOf(x)?.street)).toEqual(['48 STREET', '48 STREET', '68 Street', 'N MAIN ST', 'N 5TH ST']); expect(streetOf('MAIN ST')).toBeNull(); expect(streetOf(' ')).toBeNull();
  });
  it('places a building listed in metres by the centre of its outline', () => {
    const f = placed({ attributes: { LONGITUDE: 414770.7, LATITUDE: 2120600.5, SQMETERS: 150 }, centroid: { x: -91.2, y: 42.2 } }); expect([f.LONGITUDE, f.LATITUDE]).toEqual([-91.2, 42.2]);
    expect(placed({ attributes: { LONGITUDE: -91.2, LATITUDE: 42.2 } })).toEqual({ LONGITUDE: -91.2, LATITUDE: 42.2 });
  });
  it('reads the same distance around a tile in every state', () => {
    for (const lat of [19.7, 45, 64.8]) { const box = padded([-150, lat, -149.99, lat + 0.005], 150), k = localMetres(lat); expect((-150 - box[0]) * k.x).toBeGreaterThan(149); expect((-150 - box[0]) * k.x).toBeLessThan(151); expect((lat - box[1]) * k.y).toBeCloseTo(150, 0); }
  });
  it('gives mains to private and service roads, none to alleys and motorways, and houses none on a dirt track', () => {
    expect([['residential', null], ['service', null], ['service', 'alley'], ['motorway_link', null], ['track', null]].map(([h, s]) => roadUse(h!, s))).toEqual([undefined, undefined, 'barrier', 'barrier', 'main']);
  });
  it('cuts a street at the edge of a zone and keeps the part in none, for the possible mains', () => {
    const p = zoned([[1, 1], [3, 1], [13, 1], [15, 1], [30, 1], [32, 1]], { id: 7, n: ['Main St'] }, [{ rings: [sq(0, 10)] }], [{ rings: [sq(0, 20)] }]);
    expect(p.map((x) => [x.w, x.u, x.c.length])).toEqual([[true, true, 3], [false, true, 2], [false, false, 3]]); expect(p.every((x) => x.id === 7 && x.n![0] === 'Main St')).toBe(true);
  });
  it('measures to the nearest street a house can front, not to a barrier', () => {
    expect(toStreet(at(0, 0), [{ id: 1, c: [at(-50, 20), at(50, 20)], only: 'barrier' }, { id: 2, c: [at(-50, 60), at(50, 60)] }], m)).toBeCloseTo(60, 3); expect(toStreet(at(0, 0), [], m)).toBe(Infinity);
  });
});
