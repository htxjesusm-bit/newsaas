import { describe, expect, it } from 'vitest';
import type { RefRecord } from '../gisFetch.js';
import { addTotals, classifyHomes, emptyTotals, homeKindOf, metresTo, squaresOf, tilesOfHomes } from './homes.js';

// About 1 m of longitude at latitude 30.
const M = 1 / (111_320 * Math.cos((30 * Math.PI) / 180));
const home = { lat: 30, lng: -95, addr: '123 MAIN ST' };
const line = (layer: string, noun: string, dx: number, a: Record<string, string> = {}) =>
  ({ id: noun + dx, layer, noun, name: noun, g: { t: 'l', c: [[-95 + dx * M, 29.999], [-95 + dx * M, 30.001]] }, a }) as unknown as RefRecord;
const point = (layer: string, noun: string, dx: number, a: Record<string, string> = {}) =>
  ({ id: noun + dx, layer, noun, name: noun, g: { t: 'p', c: [-95 + dx * M, 30] }, a }) as unknown as RefRecord;
const official = (r: RefRecord) => ({ r, community: false });

describe('every home: what a record near a home does and does not say', () => {
  it('measures from the building to the nearest part of a line', () => {
    expect(metresTo(line('water', 'Water main', 25).g, 30, -95)).toBeCloseTo(25, 0);
    expect(metresTo(point('pole', 'Pole', 10).g, 30, -95)).toBeCloseTo(10, 0);
  });

  it('a main in the street is nearby, never a service connection', () => {
    const t = classifyHomes([home], [official(line('water', 'Water main', 12))]);
    expect(t).toMatchObject({ homes: 1, anyRecord: 1, service: 0, confirmed: 0, core: 0 });
    expect(t.nearby.water).toBe(1);
  });

  it('a service line counts as a service record, and as confirmed only when it names this address', () => {
    expect(classifyHomes([home], [official(line('sewer', 'Sewer lateral', 8))])).toMatchObject({ service: 1, confirmed: 0 });
    expect(classifyHomes([home], [official(point('water', 'Water meter', 5, { ADDRESS: '123 Main St.' }))])).toMatchObject({ service: 1, confirmed: 1 });
    expect(classifyHomes([home], [official(point('water', 'Water meter', 5, { ADDRESS: '125 Main St' }))])).toMatchObject({ service: 1, confirmed: 0 });
  });

  it('a nearby inventory point never confirms a water connection, even with an address match', () => {
    const t = classifyHomes([home], [official(point('water', 'Water service line (inventory record)', 0, { ADDRESS: home.addr }))]);
    expect(t).toMatchObject({ anyRecord: 1, service: 0, confirmed: 0, nearby: { water: 1 } });
  });

  it('transmission lines and interstate pipelines pass homes: reported apart, never the home record', () => {
    const t = classifyHomes([home], [official(line('electric', 'Electric transmission line', 10)), official(line('gas', 'Natural gas transmission pipeline', 10)), official(line('pipeline', 'Crude oil pipeline', 10))]);
    expect(t).toMatchObject({ anyRecord: 0, none: 1 });
    expect(t.nearby).toMatchObject({ transmission: 1, electric: 0, gas: 0 });
  });

  it('community records (OpenStreetMap) are counted apart from official ones', () => {
    expect(classifyHomes([home], [{ r: point('sewer', 'Sewer manhole (OSM)', 5), community: true }])).toMatchObject({ anyRecord: 0, communityOnly: 1, none: 0 });
  });

  it('core utilities need water, sewer, electric and gas, each on its own record; far records do not count', () => {
    const near = ['water', 'sewer', 'electric', 'gas'].map((k) => official(line(k, `${k} main`, 15)));
    expect(classifyHomes([home], near).core).toBe(1);
    expect(classifyHomes([home], near.slice(0, 3)).core).toBe(0);
    expect(classifyHomes([home], [official(line('water', 'Water main', 45))])).toMatchObject({ anyRecord: 0, none: 1 });
  });

  it('names the utility of each layer: fiber apart from telecom, conduit by its noun', () => {
    expect(homeKindOf('fiber_route', 'Fiber route')).toBe('fiber');
    expect(homeKindOf('telecom', 'Fiber optic cable')).toBe('fiber');
    expect(homeKindOf('telecom', 'Telephone cable')).toBe('telecom');
    expect(homeKindOf('utility', 'Conduit (use not stated)')).toBe('conduit');
    expect(homeKindOf('gas', 'Gas main')).toBe('gas');
  });

  it('walks every land square once, most populous counties first, and groups homes by street tile', () => {
    const sq = squaresOf([[10, 5, 2, 'A', 1], [3, 4, 1, 'B', 0]], new Map([['A', 10], ['B', 99]]));
    expect(sq.map((s) => `${s.county}${s.x}`)).toEqual(['B3', 'A10', 'A11']);
    const tiles = tilesOfHomes([home, { ...home, lng: -95.0001 }, { ...home, lat: 31 }]);
    expect(tiles.map((t) => t.homes.length).sort()).toEqual([1, 2]);
    expect(addTotals(emptyTotals(), classifyHomes([home], [])).none).toBe(1);
  });
});
