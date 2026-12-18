import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Underground utilities in 3D.
 *
 * Test 1 uses real public records, unchanged (src/core/gis/__fixtures__/, retrieved 2026-12-14): City of Houston
 * gravity sewer mains and manholes, storm sewers and storm manholes, water mains (downtown Houston), and U.S. EIA
 * natural gas pipelines. The public-records service is answered locally with those records (the API runs on Vercel,
 * not in this dev server); the ground is the real terrain model (AWS Terrain Tiles), fetched live.
 *
 * Test 2 uses the development sample (fictional, says so on the map) only to check that every company line type is
 * drawn as a pipe or stays a line as it should; no depth accuracy is claimed from it.
 *
 * The test browser draws WebGL in software: terrain arrives slowly and Playwright's own clicks wait on the busy page,
 * so buttons are pressed inside the page and the waits are long.
 */
test.use({ actionTimeout: 15_000, viewport: { width: 1440, height: 900 } });

const fixture = (n: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../src/core/gis/__fixtures__/${n}`, import.meta.url)), 'utf8'));
type Rec = { oid: number; path: [number, number][]; details: Record<string, string> };
type Mh = { oid: number; name: string; at: [number, number]; details: Record<string, string> };
const sewer = fixture('houston-sewer-sample.json') as { mains: Rec[]; manholes: Mh[] };
const util = fixture('houston-utilities-sample.json') as { water: Rec[]; storm: Rec[]; stormManholes: Mh[]; gas: Rec[] };

type Pipe = { id: string; layer?: string; basis: string; ground: number[]; center: number[]; radius: number; diameterM: number };
type Snapshot = { selectedId?: string; cutaway: boolean; meshes: number; pipes: Pipe[] };
type Ug = {
  pickAll: (pt: { x: number; y: number }) => { id: string }[];
  snapshot: () => Snapshot; screenOf: (id: string, i: number) => { x: number; y: number } | null;
  groundScreenOf: (id: string, i: number) => { x: number; y: number; lngLat: [number, number] } | null;
};
type MapLike = {
  jumpTo: (o: object) => void; getLayer: (id: string) => { implementation?: Ug } | undefined; getPaintProperty: (l: string, p: string) => unknown;
  getSource: (id: string) => { getData?: () => Promise<{ features: { properties: Record<string, unknown> }[] }> } | undefined;
  project: (ll: [number, number]) => { x: number; y: number };
};
declare global { interface Window { __ractifyMap?: MapLike } }

const ug = (page: Page) => page.evaluate(() => window.__ractifyMap!.getLayer('underground-3d')?.implementation?.snapshot() ?? null);
const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first().evaluate((b: HTMLButtonElement) => b.click(), undefined, { timeout: 60_000 });
/** Ids of the records drawn as flat lines (the map's line source). */
const flatLineIds = (page: Page) => page.evaluate(async () => (await window.__ractifyMap!.getSource('lines')!.getData!()).features.map((f) => String(f.properties.id)));
const flatLabelCount = (page: Page) => page.evaluate(async () => (await window.__ractifyMap!.getSource('labels')!.getData!()).features.length);

async function serveRecords(page: Page) {
  const layer = (id: string, title: string, l: string, geometry: string) => ({ id, title, layer: l, noun: title, geometry, adapter: 'arcgis', url: `https://example.invalid/${id}`, tileZoom: 16, minZoom: 15.5, coverage: [-96, 29, -94.9, 30.2] });
  const src = (id: string, provider: string, name: string, layers: unknown[]) => ({
    id, provider, name, homepage: 'https://www.houstonpublicworks.org/geographical-information-systems', class: 'official_record', confidence: 'recorded', contents: name, coverageLabel: 'Houston',
    geometry: 'Lines and points', license: 'Public data', attribution: provider, updated: '2026', crs: 'WGS 84', accuracy: 'Not stated by the publisher', limitations: 'General reference only; verify before digging.', access: 'Public REST', layers,
  });
  const sources = [
    src('coh-wastewater', 'City of Houston', 'Houston wastewater collection system', [layer('coh-sewer-gravity', 'Gravity sewer mains', 'sewer', 'line'), layer('coh-sewer-manhole', 'Sewer manholes', 'sewer', 'point')]),
    src('coh-storm', 'City of Houston', 'Houston stormwater drainage system', [layer('coh-storm-main', 'Storm sewer mains', 'storm', 'line'), layer('coh-storm-manhole', 'Storm manholes', 'storm', 'point')]),
    src('coh-water', 'City of Houston', 'Houston Water distribution system', [layer('coh-water-main', 'Water mains', 'water', 'line')]),
    src('eia', 'U.S. Energy Information Administration', 'Natural gas pipelines (EIA)', [layer('eia-gas', 'Natural gas pipelines', 'gas', 'line')]),
  ];
  const line = (lid: string, l: string, noun: string, r: Rec) => ({ id: `${lid}:${r.oid}`, layer: l, noun, name: `${noun} ${r.oid}`, label: noun, g: { t: 'l', c: r.path.map(([lat, lng]) => [lng, lat]) }, a: r.details });
  const point = (lid: string, l: string, h: Mh) => ({ id: `${lid}:${h.oid}`, layer: l, noun: 'Manhole', name: h.name, label: 'Manhole', g: { t: 'p', c: [h.at[1], h.at[0]] }, a: h.details });
  const records: Record<string, unknown[]> = {
    'coh-sewer-gravity': sewer.mains.map((r) => line('coh-sewer-gravity', 'sewer', 'Gravity main', r)),
    'coh-sewer-manhole': sewer.manholes.map((h) => point('coh-sewer-manhole', 'sewer', h)),
    'coh-storm-main': util.storm.map((r) => line('coh-storm-main', 'storm', 'Storm sewer', r)),
    'coh-storm-manhole': util.stormManholes.map((h) => point('coh-storm-manhole', 'storm', h)),
    'coh-water-main': util.water.map((r) => line('coh-water-main', 'water', 'Water main', r)),
    'eia-gas': util.gas.map((r) => line('eia-gas', 'gas', 'Gas pipeline', r)),
  };
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { sources, unconnected: [] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'tile') {
      const results: Record<string, unknown> = {};
      for (const id of b.layers as string[]) if (id in records) results[id] = { truncated: false, fetchedAt: '2026-12-14T15:00:00Z', records: records[id] };
      return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results } });
    }
    return r.fulfill({ json: {} });
  });
}

async function openMap(page: Page) {
  await page.goto('/mapping');
  await page.waitForFunction(() => !!window.__ractifyMap?.getLayer('poly-fill'), undefined, { timeout: 60_000 });
}

test('real records: every underground category is a 3D pipe below the real ground, flat lines gone in 3D', async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && /THREE|shader/i.test(m.text())) errors.push(m.text().slice(0, 400)); }); // a pipe material that does not compile draws nothing
  await serveRecords(page);
  await openMap(page);

  // Over the downtown sample (records load for the tiles in view).
  const all = [...sewer.mains, ...util.storm, ...util.water].flatMap((m) => m.path);
  const c = [all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length];
  await page.evaluate(([lat, lng]) => window.__ractifyMap!.jumpTo({ center: [lng, lat], zoom: 17.7, bearing: 30 }), c);
  // 2D: the records are flat lines.
  await expect.poll(async () => (await flatLineIds(page)).filter((id) => id.startsWith('ref:')).length, { timeout: 60_000 }).toBeGreaterThan(8);
  expect((await flatLineIds(page)).some((id) => id.includes('coh-water-main'))).toBe(true);

  // 3D: the same records become pipes, and none of their flat lines or labels are drawn.
  await press(page, '3D');
  await expect.poll(async () => (await flatLineIds(page)).filter((id) => id.startsWith('ref:')).length, { timeout: 30_000 }).toBe(0);
  expect(await flatLabelCount(page)).toBe(0);
  const byLayer = async () => { const s = await ug(page); const n: Record<string, number> = {}; for (const p of s?.pipes ?? []) n[p.layer ?? '?'] = (n[p.layer ?? '?'] ?? 0) + 1; return n; };
  await expect.poll(byLayer, { timeout: 200_000 }).toMatchObject({ water: expect.any(Number), sewer: expect.any(Number), storm: expect.any(Number) });
  // Structures load with the lines; wait until mains are placed from them.
  await expect.poll(async () => (await ug(page))?.pipes.filter((p) => p.basis === 'rim_invert').length ?? 0, { timeout: 60_000 }).toBeGreaterThanOrEqual(4);

  const snap = (await ug(page))!;
  // No pipe reaches the surface: the top of each drawn pipe is below the ground at every point.
  for (const p of snap.pipes) p.center.forEach((z, i) => { expect(z + p.radius).toBeLessThan(p.ground[i]); expect(z + p.diameterM / 2).toBeLessThan(p.ground[i]); });
  // The ground is the real terrain model here (downtown Houston, roughly 10–20 m above sea level).
  for (const p of snap.pipes) for (const gz of p.ground) { expect(gz).toBeGreaterThan(3); expect(gz).toBeLessThan(30); }
  // Water mains and gas pipelines have no depth on record: placed as estimates, and said to be.
  for (const p of snap.pipes.filter((x) => x.layer === 'water' || x.layer === 'gas')) expect(p.basis).toBe('estimated');

  // Depth from records: rim minus invert, in feet, for a sewer main and a storm sewer.
  const rimInvertOk = (rec: Rec, idPrefix: string, mhs: Mh[], rimKey: string, invKeys: string[]) => {
    const p = snap.pipes.find((x) => x.id === `ref:${idPrefix}:${rec.oid}` && x.basis === 'rim_invert');
    const mh = mhs.find((h) => Math.hypot((h.at[0] - rec.path[0][0]) * 110540, (h.at[1] - rec.path[0][1]) * 96500) < 2);
    if (!p || !mh) return false;
    // Only a stretch fully built from the first vertex compares at index 0.
    const depthFt = (p.ground[0] - (p.center[0] - p.diameterM / 2)) * 3.280839895;
    const rim = Number(mh.details[rimKey]);
    return invKeys.map((k) => rim - Number(rec.details[k])).some((d) => Math.abs(d - depthFt) < 0.05);
  };
  expect(rimInvertOk(sewer.mains[0], 'coh-sewer-gravity', sewer.manholes, 'Rim elevation (ft, city datum)', ['Upstream invert (ft, city datum)', 'Downstream invert (ft, city datum)'])).toBe(true);
  expect(util.storm.some((r) => rimInvertOk(r, 'coh-storm-main', util.stormManholes, 'Rim elevation (ft)', ['Upstream elevation (ft)', 'Downstream elevation (ft)']))).toBe(true);
  // Different depths at once (sewers several meters down, water about 1.4 m).
  const depths = snap.pipes.map((p) => p.ground[0] - p.center[0]);
  expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(2);

  // Aligned with the terrain after rotating and tilting: the ground above a pipe point, as the pipe layer places it,
  // lands where the map draws that place on its terrain.
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ bearing: -50, pitch: 55 }));
  await page.waitForTimeout(5000);
  const aligned = await page.evaluate(() => {
    const m = window.__ractifyMap!; const L = m.getLayer('underground-3d')!.implementation!;
    return L.snapshot().pipes.slice(0, 8).map((p) => { const g = L.groundScreenOf(p.id, 0); if (!g) return null; const q = m.project(g.lngLat); return Math.hypot(q.x - g.x, q.y - g.y); }).filter((d) => d !== null) as number[];
  });
  expect(aligned.length).toBeGreaterThan(0);
  for (const d of aligned) expect(d).toBeLessThan(3);

  // A water main is picked and shown like any other pipe.
  const water = (await ug(page))!.pipes.find((p) => p.layer === 'water')!;
  const pt = await page.evaluate((id) => window.__ractifyMap!.getLayer('underground-3d')!.implementation!.screenOf(id, 1), water.id);
  expect(pt).not.toBeNull();
  await page.evaluate(({ x, y }) => {
    const cv = document.querySelector('.map-canvas canvas') as HTMLCanvasElement; const r = cv.getBoundingClientRect();
    const o = { clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true, button: 0, view: window };
    for (const t of ['mousedown', 'mouseup', 'click']) cv.dispatchEvent(new MouseEvent(t, o));
  }, pt!);
  await expect(page.locator('.gisx__panel')).toContainText('Water main', { timeout: 30_000 });
  await expect(page.locator('.gisx__panel')).toContainText(/About 4 ft \(approximate/);
  await expect.poll(async () => (await ug(page))?.selectedId, { timeout: 30_000 }).toBe(water.id);

  // The list at that point: the main, how deep, and any record crossing it. Shown alone, then with everything again.
  const card = page.getByRole('region', { name: 'Utilities at this point' });
  await expect(card).toContainText('Water main');
  await expect(card).toContainText(/ft deep/);
  await press(page, 'Show only this');
  await expect.poll(async () => [...new Set((await ug(page))?.pipes.map((p) => p.id))], { timeout: 60_000 }).toEqual([water.id]);
  await press(page, 'Show all');
  await expect.poll(async () => new Set((await ug(page))?.pipes.map((p) => p.layer)).size, { timeout: 60_000 }).toBeGreaterThan(2);
  // One kind of utility off and on again.
  const layersNow = async () => [...new Set((await ug(page))?.pipes.map((p) => p.layer))];
  await press(page, 'Water mains');
  await expect.poll(layersNow, { timeout: 60_000 }).not.toContain('water');
  await press(page, 'Water mains');
  await expect.poll(layersNow, { timeout: 60_000 }).toContain('water');
  // Where two pipes overlap on screen, both are listed and the second can be chosen.
  const cross = await page.evaluate(() => {
    const L = window.__ractifyMap!.getLayer('underground-3d')!.implementation!; const cv = document.querySelector('.map-canvas canvas')!;
    for (let y = 80; y < cv.clientHeight - 80; y += 8) for (let x = 80; x < cv.clientWidth - 80; x += 8) { const h = L.pickAll({ x, y }); if (h.length > 1) return { x, y, ids: h.map((i) => i.id) }; }
    return null;
  });
  expect(cross).not.toBeNull();
  await page.evaluate(({ x, y }) => {
    const cv = document.querySelector('.map-canvas canvas') as HTMLCanvasElement; const r = cv.getBoundingClientRect();
    for (const t of ['mousedown', 'mouseup', 'click']) cv.dispatchEvent(new MouseEvent(t, { clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true, button: 0, view: window }));
  }, cross!);
  await expect(card).toContainText(/\d+ utilities at this point/, { timeout: 30_000 });
  await card.getByRole('listitem').nth(1).getByRole('button').evaluate((b: HTMLButtonElement) => b.click());
  await expect(card.getByRole('listitem').nth(1).getByRole('button')).toHaveAttribute('aria-pressed', 'true');

  // Underground view and back.
  await press(page, 'Underground');
  await expect.poll(() => page.evaluate(() => window.__ractifyMap!.getPaintProperty('base', 'raster-opacity')), { timeout: 60_000 }).toBe(0.38);
  if (process.env.SHOTS) { await page.waitForTimeout(5000); await page.screenshot({ path: `${process.env.SHOTS}/ug-cutaway.png` }); }
  await press(page, 'Surface');
  await expect.poll(() => page.evaluate(() => window.__ractifyMap!.getPaintProperty('base', 'raster-opacity')), { timeout: 60_000 }).toBe(0.78); // dimmed a little so pipes read as underground
  if (process.env.SHOTS) { await page.waitForTimeout(5000); await page.screenshot({ path: `${process.env.SHOTS}/ug-3d.png` }); }

  // Side view: nothing is drawn above ground, and lines well beyond the point looked at have faded out.
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ bearing: 90, pitch: 68 }));
  if (process.env.SHOTS) { await page.waitForTimeout(9000); await page.screenshot({ path: `${process.env.SHOTS}/ug-side.png` }); }
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ bearing: 30, pitch: 55 }));

  // Gas: the real EIA pipelines run about 7 km from downtown; go to one, at street level.
  const g = util.gas[0].path;
  await page.evaluate(([a, b]) => window.__ractifyMap!.jumpTo({ center: [(a[1] + b[1]) / 2, (a[0] + b[0]) / 2], zoom: 17.7, bearing: 0, pitch: 60 }), [g[0], g[1]]);
  await expect.poll(async () => (await ug(page))?.pipes.filter((p) => p.layer === 'gas').length ?? 0, { timeout: 200_000 }).toBeGreaterThan(0);
  for (const p of (await ug(page))!.pipes.filter((x) => x.layer === 'gas')) {
    expect(p.basis).toBe('estimated');
    p.center.forEach((z, i) => expect(z + p.radius).toBeLessThan(p.ground[i]));
  }
  expect((await flatLineIds(page)).filter((id) => id.includes('eia-gas'))).toEqual([]);
  await page.evaluate(([lat, lng]) => window.__ractifyMap!.jumpTo({ center: [lng, lat], zoom: 17.7, bearing: 30 }), c);

  // 2D again at once: pipes gone, flat lines back; 3D again: flat lines gone again.
  await press(page, '2D');
  await expect.poll(async () => (await ug(page)) === null, { timeout: 60_000 }).toBe(true);
  await expect.poll(async () => (await flatLineIds(page)).filter((id) => id.startsWith('ref:')).length, { timeout: 60_000 }).toBeGreaterThan(8);
  await press(page, '3D');
  await expect.poll(async () => (await flatLineIds(page)).filter((id) => id.startsWith('ref:')).length, { timeout: 60_000 }).toBe(0);
  expect(errors).toEqual([]);
});

test('company line types: every utility is in 3D, overhead ones above the ground, unplaced ones just under it; work areas stay flat (fictional sample)', async ({ page }) => {
  test.setTimeout(300_000);
  await page.route('**/api/gis/public', (r) => r.fulfill({ json: { sources: [], unconnected: [] } }));
  await openMap(page);
  await press(page, /Load development sample/);
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ center: [-95.8235, 29.7868], zoom: 17.6 })); // 3D is offered from here (scale bar 50 m)
  await expect.poll(async () => (await flatLineIds(page)).length, { timeout: 60_000 }).toBeGreaterThan(10);
  await press(page, '3D');
  const layersOfPipes = async () => [...new Set(((await ug(page))?.pipes ?? []).map((p) => p.layer))].sort();
  await expect.poll(layersOfPipes, { timeout: 200_000 }).toEqual(expect.arrayContaining(['bore_path', 'conduit', 'duct_bank', 'fiber_route', 'gas', 'sewer', 'water']));
  const pipes = await layersOfPipes();
  // Overhead utilities are drawn above the ground and placement-unknown ones just under it; a trench is not a utility.
  expect(pipes).toContain('aerial');
  expect(pipes).not.toContain('trench');
  // Every pipe record has no flat line; the rest keep theirs.
  const snap = (await ug(page))!;
  const flat = new Set(await flatLineIds(page));
  for (const p of snap.pipes) expect(flat.has(p.id)).toBe(false);
  for (const p of snap.pipes) p.center.forEach((z, i) => {
    if (p.basis === 'overhead') expect(z).toBeGreaterThan(p.ground[i] + 5);
    else expect(z + p.radius).toBeLessThan(p.ground[i]);
  });
  expect(snap.pipes.some((p) => p.basis === 'overhead')).toBe(true);
});
