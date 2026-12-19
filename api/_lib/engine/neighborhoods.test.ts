import { describe, expect, it } from 'vitest';
import { alongStreets, hoodKindOf, measureHood, type Hood, type Street } from './neighborhoods.js';
import type { RefRecord } from '../gisFetch.js';

// A square neighborhood, 400 m a side, with five parallel streets 80 m apart.
const LAT = 40, LNG = -100, mx = 1 / (111_320 * Math.cos((LAT * Math.PI) / 180)), my = 1 / 110_540;
const at = (x: number, y: number): [number, number] => [LNG + x * mx, LAT + y * my];
const hood: Hood = { id: '310010001001', rings: [[at(0, 0), at(400, 0), at(400, 400), at(0, 400), at(0, 0)]], lat: LAT, lng: LNG };
const streets: Street[] = [40, 120, 200, 280, 360].map((y, i) => ({ name: `Street ${i}`, path: [at(-200, y), at(600, y)] }));
const line = (id: string, layer: string, noun: string, ...c: [number, number][]): RefRecord => ({ id, layer, noun, name: noun, g: { t: 'l', c }, a: {} } as RefRecord);
const main = (y: number, id = `w${y}`) => line(id, 'water', 'Water main', at(0, y + 5), at(400, y + 5));

describe('the neighborhood standard', () => {
  it('samples only the streets inside the neighborhood, evenly', () => {
    expect(alongStreets(streets, hood.rings)).toHaveLength(5 * 16);
  });
  it('one or two mapped streets never make a neighborhood', () => {
    expect(measureHood(hood, streets, [main(40)]).u.water).toMatchObject({ level: 'partial', share: 0.2 });
    expect(measureHood(hood, streets, [main(40), main(120)]).full).toBe(0);
    expect(measureHood(hood, streets, [line('x', 'water', 'Water main', at(200, 0), at(200, 400))]).u.water.level).toBe('scattered'); // a line crossing every street
  });
  it('a network runs along at least 80% of the street length', () => {
    const r = measureHood(hood, streets, [40, 120, 200, 280].map((y) => main(y)));
    expect(r.u.water.level).toBe('network'); expect(r.full).toBe(1); expect(r.u.sewer.level).toBe('none');
  });
  it('laterals, structures, transmission lines and pipelines are not the line in the street', () => {
    const r = measureHood(hood, streets, [line('l', 'sewer', 'Sewer service lateral', at(0, 45), at(400, 45)), line('t', 'electric', 'Electric transmission line', at(0, 45), at(400, 45)),
      { id: 'h', layer: 'storm', noun: 'Storm inlet', name: '', g: { t: 'p', c: at(50, 50) }, a: {} } as RefRecord]);
    expect(r.u.sewer.share).toBe(0); expect(r.u.electric.level).toBe('none'); expect(r.u.storm).toMatchObject({ level: 'points', points: 1 });
    expect(hoodKindOf('pipeline', 'Gas transmission pipeline')).toBeNull();
  });
  it('says how well the published ends meet, and joins nothing', () => {
    const half = (id: string, a: number, b: number) => line(id, 'water', 'Water main', at(a, 45), at(b, 45));
    expect(measureHood(hood, streets, [half('a', 10, 200), half('b', 200, 390)]).u.water.joined).toBe(0.5);
    expect(measureHood(hood, streets, [half('a', 10, 190), half('b', 210, 390)]).u.water.joined).toBe(0);
  });
  it('a publisher that did not answer is never reported as no record', () => {
    expect(measureHood(hood, streets, [], ['gas']).u).toMatchObject({ gas: { level: 'unchecked' }, water: { level: 'none' } });
  });
});
