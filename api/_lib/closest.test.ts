import { describe, expect, it } from 'vitest';
import { closestOf, kindOf, type NearSource } from './closest.js';
import type { RefRecord } from './gisFetch.js';
import type { BBox } from './publicGis.js';

const AT: [number, number] = [40, -100];
/** Degrees east or north of the address for a distance in meters. */
const east = (m: number) => -100 + m / (111_320 * Math.cos((40 * Math.PI) / 180)), north = (m: number) => 40 + m / 110_574;
const point = (id: string, m: number, noun = 'Fire hydrant'): RefRecord => ({ id, layer: 'water', noun, name: id, a: {}, g: { t: 'p', c: [east(m), 40] } } as RefRecord);
/** A main running north to south, m meters east of the address. */
const main = (id: string, m: number): RefRecord => ({ id, layer: 'water', noun: 'Water main', name: id, a: {}, g: { t: 'l', c: [[east(m), north(-500)], [east(m), north(500)]] } } as RefRecord);
const hits = (r: RefRecord, [w, s, e, n]: BBox) => { const c = r.g.t === 'p' ? [r.g.c] : r.g.c, xs = c.map((p) => p[0]), ys = c.map((p) => p[1]); return Math.min(...xs) <= e && Math.max(...xs) >= w && Math.min(...ys) <= n && Math.max(...ys) >= s; };
function source(id: string, records: RefRecord[], o: Partial<NearSource> & { fail?: boolean; asked?: BBox[] } = {}): NearSource {
  return {
    id, kind: 'water', provider: `Publisher ${id}`, extent: [-101, 39, -99, 41],
    count: async (b) => { if (o.fail) throw new Error('silent'); return records.filter((r) => hits(r, b)).length; },
    read: async (b, max) => { o.asked?.push(b); if (o.fail) throw new Error('silent'); const all = records.filter((r) => hits(r, b)); return all.slice(0, max); },
    ...o,
  };
}

describe('the closest published record of each utility', () => {
  it('takes the closest line of every source, and a hydrant never stands in for the main', async () => {
    const r = await closestOf(AT, [source('a', [main('far main', 120), point('hydrant', 10)]), source('b', [main('near main', 45)])]);
    expect(r.closest.water).toMatchObject({ provider: 'Publisher b', record: { id: 'near main' } });
    expect(Math.round(r.closest.water!.distanceM)).toBe(45);
  });
  it('gives a structure when no line is on record near the address', async () => {
    expect((await closestOf(AT, [source('a', [point('hydrant', 90)])])).closest.water!.record.id).toBe('hydrant');
  });
  it('looks farther out until something is found', async () => {
    const r = await closestOf(AT, [source('a', [main('m', 2600), main('n', 7000)])]);
    expect(r.closest.water!.record.id).toBe('m'); expect(r.closest.water!.distanceM / 2600).toBeCloseTo(1, 2);
  });
  it('finds the true closest at the edge of a city with more pipes than one answer holds', async () => {
    const city = Array.from({ length: 3000 }, (_, i) => main(`m${i}`, 4000 + ((i * 7919) % 3000)));
    const r = await closestOf(AT, [source('a', city)]);
    expect(r.closest.water!.distanceM / 4000).toBeCloseTo(1, 2);
    expect(r.closest.water!.record.id).toBe('m0');
  });
  it('never calls a corner of the search box the closest when something nearer lies just outside it', async () => {
    const corner = { ...point('corner', 0), g: { t: 'p', c: [east(780), north(780)] } } as RefRecord; // 1,103 m away, inside the 800 m box
    expect((await closestOf(AT, [source('a', [corner, point('axis', 900)])])).closest.water!.record.id).toBe('axis');
  });
  it('measures from the wall of the building, as the lines on the map do, however long the building is', async () => {
    // A warehouse that reaches 100 m east of the point: the main 190 m east is 90 m from its wall, the one 140 m west is 140 m from it.
    const outline: [number, number][] = [[north(-10), east(0)], [north(10), east(0)], [north(10), east(100)], [north(-10), east(100)]];
    const r = await closestOf(AT, [source('a', [main('east', 190), main('west', -140)])], { outline });
    expect(r.closest.water!.record.id).toBe('east'); expect(Math.round(r.closest.water!.distanceM)).toBe(90);
    expect(Math.round((r.closest.water!.at[1] - AT[1]) * 111_320 * Math.cos((40 * Math.PI) / 180))).toBe(190); // the spot on the pipe
  });
  it('says which utilities had a source that did not answer, and still answers with the others', async () => {
    const r = await closestOf(AT, [source('a', [], { fail: true }), source('b', [main('m', 45)]), source('c', [], { fail: true, kind: 'gas' })]);
    expect(r.closest.water!.record.id).toBe('m'); expect(r.closest.gas).toBeUndefined(); expect(r.silent.sort()).toEqual(['gas', 'water']);
  });
  it('finds nothing beyond five miles, and does not ask sources whose area is elsewhere', async () => {
    const asked: BBox[] = [];
    const r = await closestOf(AT, [source('a', [main('m', 9000)]), source('b', [main('n', 45)], { extent: [-90, 30, -89, 31], asked })]);
    expect(r.closest).toEqual({}); expect(r.silent).toEqual([]); expect(asked).toEqual([]);
  });
  it('asks a source that did not answer only once, so it cannot hold up the wider search', async () => {
    let asked = 0; const dead = source('dead', [], { count: async () => { asked++; throw new Error('silent'); }, read: async () => { asked++; throw new Error('silent'); } });
    const r = await closestOf(AT, [dead, source('b', [main('m', 6000)])]);
    expect(asked).toBe(1); expect(r.closest.water!.record.id).toBe('m'); expect(r.silent).toEqual(['water']);
  });
  it('stops at its time limit and names what it could not finish', async () => {
    const never = source('slow', [], { kind: 'sewer', read: () => new Promise(() => {}), count: () => new Promise(() => {}) });
    const r = await closestOf(AT, [never, source('b', [main('m', 45)])], { limitMs: 200 });
    expect(r.closest.water!.record.id).toBe('m'); expect(r.silent).toEqual(['sewer']);
  });
});

describe('which utility a kind of record answers for', () => {
  it('keeps wells, inventories, meters, ditches and street lights apart from pipes and lines', () => {
    expect(kindOf('water', 'Water main')).toBe('water'); expect(kindOf('water', 'Fire hydrant')).toBe('water');
    expect(kindOf('water', 'Domestic water well')).toBe('well'); expect(kindOf('water', 'Water supply well')).toBe('well');
    expect(kindOf('water', 'Water service line (inventory record)')).toBeUndefined(); expect(kindOf('water', 'Water meter')).toBeUndefined();
    expect(kindOf('sewer', 'Septic system (property record)')).toBe('septic'); expect(kindOf('sewer', 'Sewer manhole')).toBe('sewer');
    expect(kindOf('sewer', 'Permitted wastewater outfall')).toBeUndefined(); expect(kindOf('sewer', 'Combined sewer outfall')).toBeUndefined(); expect(kindOf('storm', 'Permitted stormwater outfall')).toBeUndefined();
    expect(kindOf('storm', 'Open drainage channel')).toBeUndefined(); expect(kindOf('pipeline', 'Crude oil pipeline')).toBe('gas');
    expect(kindOf('electric', 'Overhead electric line')).toBe('electric'); expect(kindOf('pole', 'Street light')).toBeUndefined(); expect(kindOf('pole', 'Utility pole')).toBe('electric');
    expect(kindOf('fiber_route', 'Fiber route')).toBe('telecom'); expect(kindOf('cabinet', 'Traffic signal cabinet')).toBeUndefined(); expect(kindOf('utility', 'Manhole (utility not stated)')).toBeUndefined();
  });
});
