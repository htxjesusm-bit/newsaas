import { describe, expect, it, vi } from 'vitest';
import { LAYER_INDEX } from './gisRegistry';
import { normalizeArcGIS, tileBBox } from './gisFetch';
import { tileAction } from './tileAction';
import { snapshotBox, snapshotInfo } from './usSnapshots';
import { copyForCompany, originOf, toFeature, type CatalogSource } from '../../src/core/gis/reference';
import { depthOf } from '../../src/core/gis/depth';
import { lineVertical, structure3d } from '../../src/core/gis/stand3d';
import { utilityKindOf } from '../../src/core/gis/utilityKind';

async function features(id: string, x: number, y: number) {
  const l = LAYER_INDEX.get(id)!;
  const z = l.tileZoom;
  const { results } = await tileAction({ layers: [id], z, x, y }, null);
  const r = results[id];
  expect(r.error).toBeUndefined();
  expect(r.truncated).toBe(false);
  expect(r.records.length).toBeGreaterThan(0);
  expect(r.fetchedAt.slice(0, 10)).toBe((await snapshotInfo(id)).date);
  const origin = originOf(l.source as unknown as CatalogSource, id);
  const [w, s, e, n] = tileBBox(z, x, y);
  return r.records.map((record) => {
    const f = toFeature(record, origin, r.fetchedAt);
    if (f.geometry.kind === 'point') {
      const [lat, lon] = f.geometry.at;
      expect(lon >= w && lon < e && lat > s && lat <= n).toBe(true);
    }
    return f;
  });
}

describe('published street tiles', () => {
  it('uses only reported hub heights and keeps other generation sites at the surface', async () => {
    expect((await snapshotInfo('usgs-wind')).count).toBe(76_940);
    expect((await snapshotInfo('eia-plants')).count).toBe(14_325);
    const turbine = (await features('usgs-wind', 793, 4058)).find(f => f.details?.['USWTDB case ID'] === '3041265')!;
    expect(structure3d(turbine)).toMatchObject({ m: 75, up: true, basis: 'record_height' });
    const unmeasured = (await features('usgs-wind', 1437, 3638)).find(f => !f.details?.['Hub height (m)'])!;
    const plant = (await features('eia-plants', 1056, 3489))[0];
    for (const site of [plant, unmeasured]) {
      expect(structure3d(site)).toMatchObject({ m: 0, basis: 'marker' });
    }
  });

  it('decodes both well files through the tile API without a database or network', async () => {
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network unavailable'));
    try {
      expect((await snapshotInfo('usgs-domestic-well')).count).toBe(5_782_555);
      for (const [x, y] of [[8771, 12081], [7889, 11758]]) {
        const rows = await features('usgs-domestic-well', x, y);
        const well = rows.find((f) => f.details?.['Well depth'])!;
        const depth = parseFloat(well.details!['Well depth']);
        expect(depthOf(well)).toMatchObject({ ft: depth, kind: 'recorded' });
        expect(structure3d(well)).toMatchObject({ up: false, basis: 'record_depth', m: depth * 0.3048 });
        const missing = rows.find((f) => !f.details?.['Well depth'])!;
        expect(depthOf(missing)).toBeNull();
        expect(structure3d(missing)).toMatchObject({ basis: 'marker', m: 0 });
      }
      expect(network).not.toHaveBeenCalled();
    } finally { network.mockRestore(); }
  });

  it('keeps address points and outfalls on the surface after a copy', async () => {
    for (const point of [(await features('chicago-inventory', 16791, 24340))[0], (await features('epa-cso', 4825, 6158))[0],
      (await features('epa-storm-outfall', 1055, 3491))[0], (await features('epa-sewer-outfall', 1060, 3486))[0]]) {
      const copy = { ...point, reference: undefined, ...copyForCompany(point, undefined, 'tester') };
      for (const f of [point, copy]) {
        expect(depthOf(f)).toBeNull();
        expect(structure3d(f)).toMatchObject({ basis: 'marker', m: 0 });
      }
    }
  });

  it('does not pass household attributes through inventory points', () => {
    const l = LAYER_INDEX.get('dallas-inventory')!;
    expect(l.ask).toEqual(['OBJECTID']);
    for (const layer of [l, { id: 'inventory', layer: l.layer, noun: l.noun }]) {
      const [row] = normalizeArcGIS(layer, [{ geometry: { x: -96.8, y: 32.8 }, attributes: { OBJECTID: 1, name: 'resident', location: 'address', notes: 'private' } }]);
      expect(row.a).toEqual({});
    }
  });

  it('uses reported obstacle heights above ground and infers no fiber route', async () => {
    for (const f of [(await features('faa-transmission', 4902, 5980))[0], (await features('faa-pole', 2859, 6614))[0], (await features('faa-antenna', 2978, 6480))[0]]) {
      expect(structure3d(f)).toMatchObject({ basis: 'record_height', up: true, estimated: false });
      expect(depthOf(f)).toBeNull();
      expect(utilityKindOf(f)).toBe(f.layer === 'electric' ? 'electric' : 'unknown');
    }
  });

  it('retains drainage geometry and surface placement on copied channels', async () => {
    const [channel] = await features('nhd-storm-channel', 2197, 3222);
    const copy = { ...channel, reference: undefined, ...copyForCompany(channel, undefined, 'tester') };
    expect(lineVertical(channel)?.basis).toBe('surface');
    expect(lineVertical(copy)?.basis).toBe('surface');
    expect(depthOf(copy)).toBeNull();
    const [pipe] = await features('nhd-storm-pipe', 1405, 3271);
    expect(pipe.geometry.kind).toBe('line');
    expect(lineVertical(pipe)).not.toBeNull();
  });

  it('shows Texas bore depths vertically and leaves missing depths at the surface', async () => {
    expect((await snapshotInfo('tx-water-wells')).count).toBe(175758);
    const wells = await features('tx-water-wells', 7006, 12812);
    const well = wells.find(f => f.details?.['TWDB record ID'] === 'TX0081754')!;
    expect(depthOf(well)).toMatchObject({ kind: 'recorded', ft: 576 });
    expect(structure3d(well)).toMatchObject({ up: false, m: 576 * 0.3048, basis: 'record_depth' });
    const unknown = (await features('tx-water-wells', 7017, 12811)).find(f => !f.details?.['Well depth'])!;
    expect(structure3d(unknown)).toMatchObject({ basis: 'marker', m: 0 });
    expect(depthOf(unknown)).toBeNull();
  });

  it('requests only public IDs for Texas service inventory points', () => {
    const layers = [...LAYER_INDEX.values()].filter(l => /^tx-.*-inventory$/.test(l.id));
    expect(layers.length).toBeGreaterThanOrEqual(13);
    for (const l of layers) {
      expect(l.ask).toHaveLength(1);
      expect(l.ask![0]).toMatch(/^(objectid|fid)$/i);
      expect(l.fields).toEqual([]);
      expect(l.geometry).toBe('point');
    }
  });

  it('accepts only registered snapshot names', async () => {
    await expect(snapshotInfo('../wells-east')).rejects.toThrow('Unknown map dataset');
  });
});

describe('records of a stored dataset in any box (address report)', () => {
  it('returns every record in the box and none outside it, across page borders', async () => {
    const zoom = 12, n = 2 ** zoom, lng = (Math.floor(((-97.6 + 180) / 360) * n) / n) * 360 - 180; // a page border in Kansas
    const box: [number, number, number, number] = [lng - 0.09, 38.44, lng + 0.09, 38.6];
    const got = await snapshotBox('usgs-domestic-well', box);
    const at = got.map((f) => f.geometry as { x: number; y: number });
    expect(got.length).toBeGreaterThan(20);
    expect(at.every((p) => p.x >= box[0] && p.x <= box[2] && p.y >= box[1] && p.y <= box[3])).toBe(true);
    expect(new Set(at.map((p) => p.x < lng)).size).toBe(2); // both sides of the border
    expect(new Set(got.map((f) => f.attributes.OBJECTID)).size).toBe(got.length);
    // The same records as four smaller boxes together.
    const [w, s, e, t] = box, mx = lng, my = 38.52;
    const quarters = (await Promise.all(([[w, s, mx, my], [mx, s, e, my], [w, my, mx, t], [mx, my, e, t]] as [number, number, number, number][]).map((b) => snapshotBox('usgs-domestic-well', b)))).flat();
    expect(new Set(quarters.map((f) => f.attributes.OBJECTID)).size).toBe(got.length);
  });
  it('keeps to the box for every dataset, points and lines', async () => {
    const box: [number, number, number, number] = [-95.42, 29.7, -95.3, 29.8];
    const tested: string[] = [];
    for (const id of ['epa-storm-outfall', 'epa-sewer-outfall', 'tx-water-wells', 'faa-transmission', 'nhd-storm-pipe', 'nhd-storm-channel']) {
      const got = await snapshotBox(id, box);
      if (got.length) tested.push(id);
      for (const { geometry: g } of got) {
        const ps = 'paths' in g ? g.paths.flat() : [[g.x, g.y]], xs = ps.map((q) => q[0]), ys = ps.map((q) => q[1]);
        expect(Math.min(...xs) <= box[2] && Math.max(...xs) >= box[0] && Math.min(...ys) <= box[3] && Math.max(...ys) >= box[1], id).toBe(true);
      }
    }
    expect(tested.length).toBeGreaterThan(2);
  });
});
