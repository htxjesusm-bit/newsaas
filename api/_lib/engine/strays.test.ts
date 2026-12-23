import { describe, expect, it } from 'vitest';
import { areaOfRecords, STATE_WIDE, tooWide, type Area } from './strays';

/** A layer server holding these points: answers counts and areas for the box it is asked about. */
const server = (points: number[][]) => {
  const asked: string[] = [];
  const get = async (u: string) => {
    const q = new URL(u).searchParams, b = q.get('geometry')!.split(',').map(Number); asked.push(q.get('geometry')!);
    const inside = points.filter(([x, y]) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);
    if (q.get('returnCountOnly')) return { count: inside.length };
    return { extent: { xmin: Math.min(...inside.map((p) => p[0])), ymin: Math.min(...inside.map((p) => p[1])), xmax: Math.max(...inside.map((p) => p[0])), ymax: Math.max(...inside.map((p) => p[1])) } };
  };
  return { get, asked };
};
const city = Array.from({ length: 200 }, (_, i) => [-97.9 + (i % 20) * 0.005, 30.52 + Math.floor(i / 20) * 0.01]);
const url = 'https://example.gov/arcgis/rest/services/Storm/MapServer/2';

describe('the area of a layer', () => {
  it('leaves out the few records placed at 0,0 or across the world', async () => {
    const s = server([...city, [0, 0], [-107.63, 3.44]]);
    const e = await areaOfRecords({ url, count: 202, stated: [-107.63, 0, 0, 30.63], sample: city.slice(0, 25), get: s.get });
    expect(e).toEqual([-97.9, 30.52, -97.805, 30.61]);
  });
  it('still finds the town when one record in twenty was never placed', async () => { // Marion, North Carolina: its first pipes were drawn in Texas
    const strays = Array.from({ length: 12 }, () => [-95.38, 29.51]);
    const e = await areaOfRecords({ url, count: 212, stated: [-97.9, 29.51, 0, 35.7], sample: city.slice(0, 25), get: server([...city, ...strays, [0, 0]]).get });
    expect(e).toEqual([-97.9, 30.52, -97.805, 30.61]);
  });
  it('keeps the stated area when a third of the records lie elsewhere', async () => {
    const away = Array.from({ length: 100 }, (_, i) => [8.4 + i * 0.001, 6]), stated: Area = [-97.9, 5.98, 8.5, 30.61];
    expect(await areaOfRecords({ url, count: 300, stated, sample: city.slice(0, 25), get: server([...city, ...away]).get })).toEqual(stated);
  });
  it('knows the states that are wider than the limit themselves', async () => {
    expect(tooWide([-116.2, 44.4, -103.8, 49.1])).toBe(false); // Montana's culverts
    expect(tooWide([-174.2, 52.2, -131.5, 70.7])).toBe(false); // Alaska's villages
    expect(tooWide([-106.6, 25.9, -93.5, 36.4])).toBe(false); // Texas
    expect(tooWide([-97.9, 30.5, -97.8, 30.6])).toBe(false);
    expect(tooWide([-124.8, 31.4, -112.0, 43.5])).toBe(true); // California and its neighbors: nobody's own network
    expect(tooWide([-180, 51.8, 180, 68.1])).toBe(true); expect(tooWide([-73.4, 0, 0, 45])).toBe(true);
    const montana: Area = [-116.2, 44.4, -103.8, 49.1], s = server(city);
    expect(await areaOfRecords({ url, count: 200, stated: montana, sample: city, get: s.get })).toEqual(montana); expect(s.asked).toEqual([]);
  });
  it('keeps the stated area when it is not wider than a state, without asking', async () => {
    const s = server(city);
    expect(await areaOfRecords({ url, count: 200, stated: [-97.9, 30.5, -97.8, 30.6], sample: city, get: s.get })).toEqual([-97.9, 30.5, -97.8, 30.6]);
    expect(s.asked).toEqual([]);
  });
  it('does not shrink a layer that really covers the country', async () => {
    const country = Array.from({ length: 200 }, (_, i) => [-120 + (i % 20) * 2.5, 28 + Math.floor(i / 20) * 2]);
    const stated: [number, number, number, number] = [-120, 28, -72.5, 46];
    const e = await areaOfRecords({ url, count: 200, stated, sample: country, get: server(country).get });
    expect(e).toEqual(stated); expect(e![2] - e![0]).toBeGreaterThan(STATE_WIDE);
  });
  it('finds a whole state after the city-sized boxes hold too little', async () => {
    const state = Array.from({ length: 400 }, (_, i) => [-106 + (i % 20) * 0.45, 45 + Math.floor(i / 20) * 0.19]);
    const e = await areaOfRecords({ url, count: 401, stated: [-140, 27, -97, 60], sample: state.filter((_, i) => i % 16 === 0), get: server([...state, [-140, 60]]).get });
    expect(e![0]).toBeCloseTo(-106); expect(e![2]).toBeCloseTo(-97.45); expect(e![2] - e![0]).toBeLessThan(STATE_WIDE);
  });
  it('cuts a line that runs from the city to 0,0 at the box around the city', async () => {
    const get = async (u: string) => (new URL(u).searchParams.get('returnCountOnly') ? { count: 200 } : { extent: { xmin: -97.9, ymin: 0, xmax: 0, ymax: 30.61 } });
    const e = await areaOfRecords({ url, count: 200, stated: [-97.9, 0, 0, 30.61], sample: city, get });
    expect(e![2]).toBeLessThan(-96); expect(e![1]).toBeGreaterThan(29);
  });
  it('measures the area where the server states none', async () => {
    expect(await areaOfRecords({ url, count: 200, stated: null, sample: city.slice(0, 25), get: server(city).get })).toEqual([-97.9, 30.52, -97.805, 30.61]);
    expect(await areaOfRecords({ url, count: 200, stated: null, sample: [], get: server(city).get })).toBeNull();
  });
  it('keeps the stated area when the server cannot answer', async () => {
    const stated: [number, number, number, number] = [-107, 3, 0, 31];
    expect(await areaOfRecords({ url, count: 202, stated, sample: city, get: async () => { throw Error('timeout'); } })).toEqual(stated);
    expect(await areaOfRecords({ url, count: 202, stated, sample: [], get: async () => ({}) })).toEqual(stated);
  });
});
