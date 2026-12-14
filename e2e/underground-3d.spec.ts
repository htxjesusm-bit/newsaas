import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Underground pipes in 3D at a real location: downtown Houston, with real City of Houston gravity sewer mains and
 * manholes (src/core/gis/__fixtures__/houston-sewer-sample.json, public records retrieved 2026-12-14, unchanged).
 * The public-records service is answered locally with those records (the API runs on Vercel, not in this dev
 * server); the ground elevation is the real terrain model (AWS Terrain Tiles), fetched live.
 */
test.use({ actionTimeout: 15_000, viewport: { width: 1440, height: 900 } });

const sample = JSON.parse(readFileSync(fileURLToPath(new URL('../src/core/gis/__fixtures__/houston-sewer-sample.json', import.meta.url)), 'utf8')) as {
  mains: { oid: number; path: [number, number][]; details: Record<string, string> }[];
  manholes: { oid: number; name: string; at: [number, number]; details: Record<string, string> }[];
};

type Snapshot = { selectedId?: string; cutaway: boolean; meshes: number; pipes: { id: string; basis: string; ground: number[]; center: number[]; radius: number; diameterM: number }[] };
type Ug = { snapshot: () => Snapshot; screenOf: (id: string, i: number) => { x: number; y: number } | null; stats: { pipes: number; recorded: number; estimated: number } };
type MapLike = {
  jumpTo: (o: object) => void; getLayer: (id: string) => { implementation?: Ug } | undefined; getPaintProperty: (l: string, p: string) => unknown;
};
declare global { interface Window { __ractifyMap?: MapLike } }
const ug = (page: Page) => page.evaluate(() => window.__ractifyMap!.getLayer('underground-3d')?.implementation?.snapshot() ?? null);
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).evaluate((b: HTMLButtonElement) => b.click());

async function serveHoustonRecords(page: Page) {
  const layer = (id: string, title: string, geometry: string) => ({ id, title, layer: 'sewer', noun: title, geometry, adapter: 'arcgis', url: `https://example.invalid/${id}`, tileZoom: 16, minZoom: 15.5, coverage: [-95.79, 29.51, -94.98, 30.12] });
  const source = {
    id: 'coh-wastewater', provider: 'City of Houston', name: 'Houston wastewater collection system', homepage: 'https://www.houstonpublicworks.org/geographical-information-systems', class: 'official_record', confidence: 'recorded',
    contents: 'Gravity mains and manholes', coverageLabel: 'City of Houston', geometry: 'Lines and points', license: 'City of Houston open data', attribution: 'City of Houston', updated: '2026',
    crs: 'WGS 84', accuracy: 'Not stated by the publisher', limitations: 'General reference only; verify before digging.', access: 'Public REST',
    layers: [layer('coh-sewer-gravity', 'Gravity sewer mains', 'line'), layer('coh-sewer-manhole', 'Sewer manholes', 'point')],
  };
  const records = {
    'coh-sewer-gravity': sample.mains.map((m) => ({ id: `coh-sewer-gravity:${m.oid}`, layer: 'sewer', noun: 'Gravity sewer main', name: `Gravity main ${m.oid}`, label: `${m.details.Diameter} ${m.details.Material} gravity sewer`, g: { t: 'l', c: m.path.map(([lat, lng]) => [lng, lat]) }, a: m.details })),
    'coh-sewer-manhole': sample.manholes.map((h) => ({ id: `coh-sewer-manhole:${h.oid}`, layer: 'sewer', noun: 'Sewer manhole', name: h.name, label: 'Sewer manhole', g: { t: 'p', c: [h.at[1], h.at[0]] }, a: h.details })),
  };
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { sources: [source], unconnected: [] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'tile') {
      const results: Record<string, unknown> = {};
      for (const id of b.layers as string[]) if (id in records) results[id] = { truncated: false, fetchedAt: '2026-12-14T15:00:00Z', records: records[id as keyof typeof records] };
      return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results } });
    }
    return r.fulfill({ json: {} });
  });
}

test('real Houston sewer mains appear as 3D pipes below the real ground, at the depth their records give', async ({ page }) => {
  test.setTimeout(300_000); // the test browser draws 3D in software: terrain tiles arrive slowly
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await serveHoustonRecords(page);
  await page.goto('/mapping');
  await page.waitForFunction(() => !!window.__ractifyMap?.getLayer('poly-fill'), undefined, { timeout: 60_000 });

  // Street level over the sample (downtown Houston), then 3D.
  // Centered on the sample so the tiles with every main and its manholes load (records load for tiles in view).
  const all = sample.mains.flatMap((m) => m.path);
  const c = [all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length];
  await page.evaluate(([lat, lng]) => window.__ractifyMap!.jumpTo({ center: [lng, lat], zoom: 18, bearing: 30 }), c);
  await press(page, '3D');
  await expect.poll(async () => (await ug(page))?.pipes.length ?? 0, { timeout: 150_000 }).toBeGreaterThanOrEqual(4);
  // Manholes can arrive a moment after the mains; the pipes are re-placed when they do.
  await expect.poll(async () => (await ug(page))?.pipes.filter((p) => p.basis === 'rim_invert').length ?? 0, { timeout: 30_000 }).toBeGreaterThanOrEqual(3);
  await expect(page.locator('.gisx__chip', { hasText: /underground pipes? in 3D/ })).toContainText(/placed from records/);

  const snap = (await ug(page))!;
  const byId = Object.fromEntries(snap.pipes.map((p) => [p.id, p]));
  for (const m of sample.mains.slice(0, 3)) expect(byId[`ref:coh-sewer-gravity:${m.oid}`]?.basis).toBe('rim_invert');

  // Every pipe is entirely below the real ground: the top of the pipe under the surface at every point.
  for (const p of snap.pipes) p.center.forEach((z, i) => expect(z + p.diameterM / 2).toBeLessThan(p.ground[i]));
  // The real ground here is downtown Houston (about 12–15 m above sea level), so the terrain model is the real one.
  expect(snap.pipes[0].ground[0]).toBeGreaterThan(5);
  expect(snap.pipes[0].ground[0]).toBeLessThan(25);

  // Depth to invert at the first manhole equals the City's rim minus invert (44.43 - 24.6 = 19.83 ft) below the ground.
  const main = sample.mains[0];
  const p0 = snap.pipes.find((p) => p.id.endsWith(`coh-sewer-gravity:${main.oid}`))!;
  const rim = Number(sample.manholes.find((h) => Math.abs(h.at[0] - main.path[0][0]) < 2e-5 && Math.abs(h.at[1] - main.path[0][1]) < 2e-5)!.details['Rim elevation (ft, city datum)']);
  const inv = Number(main.details['Upstream invert (ft, city datum)']);
  const depthToInvertFt = (p0.ground[0] - (p0.center[0] - p0.diameterM / 2)) * 3.280839895;
  expect(depthToInvertFt).toBeCloseTo(rim - inv, 1);

  // Several pipes at different depths at once.
  const depths = snap.pipes.map((p) => p.ground[0] - p.center[0]);
  expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(1);

  // Clicking a pipe opens its details, with the depth basis, and highlights it.
  const pt = await page.evaluate((id) => window.__ractifyMap!.getLayer('underground-3d')!.implementation!.screenOf(id, 1), p0.id);
  expect(pt).not.toBeNull();
  // A real click at that point, sent inside the page (Playwright's mouse waits on the software renderer).
  await page.evaluate(({ x, y }) => {
    const cv = document.querySelector('.map-canvas canvas') as HTMLCanvasElement;
    const r = cv.getBoundingClientRect();
    const o = { clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true, button: 0, view: window };
    for (const t of ['mousedown', 'mouseup', 'click']) cv.dispatchEvent(new MouseEvent(t, o));
  }, pt!);
  const panel = page.locator('.gisx__panel');
  await expect(panel).toContainText(`Gravity main ${main.oid}`, { timeout: 15_000 });
  await expect(panel).toContainText(/Top of pipe .* below ground/);
  await expect(panel).toContainText(/below rim of Sewer manhole/);
  await expect(panel).toContainText('24 in');
  await expect(panel).toContainText('RCP');
  await expect(panel).toContainText('City of Houston');
  await expect.poll(async () => (await ug(page))?.selectedId, { timeout: 30_000 }).toBe(p0.id);

  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/underground-3d.png` });
  // Underground cutaway: ground dimmed and drop lines; back to the normal view.
  await press(page, 'Underground');
  await expect.poll(() => page.evaluate(() => window.__ractifyMap!.getPaintProperty('base', 'raster-opacity')), { timeout: 60_000 }).toBe(0.38);
  await expect.poll(async () => (await ug(page))?.cutaway, { timeout: 60_000 }).toBe(true);
  if (process.env.SHOTS) {
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `${process.env.SHOTS}/underground-cutaway.png` });
    await page.evaluate(([lat, lng]) => window.__ractifyMap!.jumpTo({ center: [lng, lat], zoom: 19.6, pitch: 68, bearing: 70 }), sample.mains[0].path[2]);
    await page.waitForTimeout(8000);
    await page.screenshot({ path: `${process.env.SHOTS}/underground-close.png` });
  }
  await press(page, 'Surface');
  await expect.poll(() => page.evaluate(() => window.__ractifyMap!.getPaintProperty('base', 'raster-opacity')), { timeout: 60_000 }).toBe(1);

  // Zoomed out past street level, pipes give way to the flat lines.
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ zoom: 14 }));
  await expect.poll(async () => (await ug(page))?.pipes.length ?? -1, { timeout: 20_000 }).toBe(0);
  expect(errors).toEqual([]);
});
