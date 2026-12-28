import { describe, expect, it, vi } from 'vitest';
import { pickAddress, pickBuilding, propertyAt } from './property.js';

const sq = (x: number, y: number, d: number) => ({ rings: [[[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d], [x - d, y - d]]] });
describe('building at a point', () => {
  const fs = [{ attributes: { BUILD_ID: 1, PRIM_OCC: 'Unclassified', OCC_CLS: 'Residential', SQFEET: 1063 }, geometry: sq(-95, 30, 0.0001) }, { attributes: { BUILD_ID: 2 }, geometry: sq(-94.9995, 30, 0.0001) }];
  it('takes the footprint that contains the point', () => { const r = pickBuilding(fs, [30, -95], 0)!; expect(r.b).toMatchObject({ id: '1', contains: true, use: 'Residential', areaSqFt: 1063 }); });
  it('is land when no footprint contains the point', () => { expect(pickBuilding(fs, [30.001, -95], 0)).toBeNull(); });
  it('takes the closest one near an address', () => { const r = pickBuilding(fs, [30.0002, -94.9995], 40)!; expect(r.b).toMatchObject({ id: '2', contains: false }); });
});

describe('address of a building', () => {
  const ring: [number, number][] = [[40.7281, -73.795], [40.7281, -73.7948], [40.7283, -73.7948], [40.7283, -73.795]];
  const on = { street: '18 175 STREET', city: 'FRESH MEADOWS', state: 'New York', zip: '11366' };
  it('takes the building record when both sources agree or only one answers', () => {
    expect(pickAddress({ street: '901 BAGBY ST', city: 'HOUSTON', state: 'Texas', zip: '77002' }, { LongLabel: 'Public Safety, 901 Bagby St, Houston, TX, 77002, USA', AddNum: '901' }, ring)).toEqual({ address: '901 BAGBY ST, HOUSTON, Texas 77002', addressSource: 'USA Structures' });
    expect(pickAddress(on, undefined, ring)).toEqual({ address: '18 175 STREET, FRESH MEADOWS, New York 11366', addressSource: 'USA Structures' });
    expect(pickAddress(undefined, { LongLabel: '67456, Lindsborg, KS, USA' }, undefined)).toEqual({ address: '67456, Lindsborg, KS, USA', addressSource: 'nearest address, Esri' });
    expect(pickAddress(undefined, undefined, undefined)).toEqual({});
  });
  it('takes the address point that lies on the building when the numbers disagree', () => {
    const point = { LongLabel: 'Springfield Garden, 7420 175th St, Fresh Meadows, NY, 11366, USA', PlaceName: 'Springfield Garden', AddNum: '7420', X: '-73.7949', Y: '40.7282' };
    expect(pickAddress(on, point, ring)).toEqual({ address: '7420 175th St, Fresh Meadows, NY, 11366, USA', addressSource: 'nearest address, Esri' });
    expect(pickAddress(on, { ...point, X: '-73.7' }, ring).address).toMatch(/^18 175/);
  });
  it('leaves the name of a business or park out of an address', () => {
    expect(pickAddress(undefined, { LongLabel: 'Public Safety, 901 Bagby St, Houston, TX, 77002, USA', PlaceName: 'Public Safety', AddNum: '901' }, undefined).address).toBe('901 Bagby St, Houston, TX, 77002, USA');
  });
  it('looks up the address of a place, not the park or shop on it', async () => {
    vi.stubGlobal('fetch', async (u: string) => {
      if (/USA_Structures/.test(String(u))) return new Response(JSON.stringify({ features: [] }));
      const kinds = new URL(String(u)).searchParams.get('featureTypes')?.split(',') ?? ['POI'];
      return new Response(JSON.stringify({ address: kinds.includes('POI') ? { LongLabel: 'Springfield Garden, 7420 175th St, Fresh Meadows, NY, 11366, USA', PlaceName: 'Springfield Garden', AddNum: '7420' } : { LongLabel: '74-24 175th St, Fresh Meadows, NY, 11366, USA', AddNum: '74-24' } }));
    });
    expect((await propertyAt(40.7282, -73.7949, 40)).address).toBe('74-24 175th St, Fresh Meadows, NY, 11366, USA');
    vi.unstubAllGlobals();
  });
});
