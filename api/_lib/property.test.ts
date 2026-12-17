import { describe, expect, it } from 'vitest';
import { pickBuilding } from './property.js';

const sq = (x: number, y: number, d: number) => ({ rings: [[[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d], [x - d, y - d]]] });
describe('building at a point', () => {
  const fs = [{ attributes: { BUILD_ID: 1, PRIM_OCC: 'Unclassified', OCC_CLS: 'Residential', SQFEET: 1063 }, geometry: sq(-95, 30, 0.0001) }, { attributes: { BUILD_ID: 2 }, geometry: sq(-94.9995, 30, 0.0001) }];
  it('takes the footprint that contains the point', () => { const r = pickBuilding(fs, [30, -95], 0)!; expect(r.b).toMatchObject({ id: '1', contains: true, use: 'Residential', areaSqFt: 1063 }); });
  it('is land when no footprint contains the point', () => { expect(pickBuilding(fs, [30.001, -95], 0)).toBeNull(); });
  it('takes the closest one near an address', () => { const r = pickBuilding(fs, [30.0002, -94.9995], 40)!; expect(r.b).toMatchObject({ id: '2', contains: false }); });
});
