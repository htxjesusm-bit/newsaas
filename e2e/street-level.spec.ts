import { expect, test, type Page } from '@playwright/test';

/**
 * The map-wide rule: nothing utility-related is requested, drawn or announced until the scale bar reads 100 ft, in 2D
 * and 3D alike, on loading, zooming and panning. And what the status says when a source fails: "could not be loaded",
 * asked again by itself, never "no records". The catalog and records are mocked (fictional publisher).
 */
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });
type MapLike = { jumpTo: (o: object) => void; easeTo: (o: object) => void; on: (e: string, f: () => void) => void; getZoom: () => number; getLayer: (id: string) => unknown; getStyle: () => { layers: { id: string; layout?: { visibility?: string } }[] }; queryRenderedFeatures: (o: object) => unknown[]; getSource: (id: string) => { getData?: () => Promise<{ features: unknown[] }> } };
declare global { interface Window { __ractifyMap?: MapLike; __early?: number[] } }
const AT: [number, number] = [29.76, -95.37];
const UTILITY = ['poly-fill', 'poly-case', 'poly-line', 'line-hl', 'line-casing', 'line-solid', 'line-dash', 'line-dot', 'line-dashdot', 'line-aerial', 'line-util', 'line-hit', 'actual', 'structs', 'struct-pins', 'clusters', 'pins', 'line-label', 'warn'];
const source = { id: 'tc', provider: 'Test City (fictional)', name: 'Test City utilities (fictional)', homepage: 'https://example.invalid', class: 'official_record', confidence: 'recorded', contents: '', coverageLabel: '', geometry: 'Lines', license: 'Test', attribution: 'Test', updated: '2025', crs: 'WGS 84', accuracy: 'Not stated', limitations: '', access: '',
  layers: ['water', 'sewer', 'storm', 'electric', 'gas'].map((layer) => ({ id: `tc-${layer}`, title: `${layer} lines`, layer, noun: `${layer} main`, geometry: 'line', adapter: 'arcgis', url: `https://example.invalid/${layer}`, tileZoom: 16, minZoom: 15.5, overviewZoom: 14, coverage: [-180, 10, -60, 72], overviewImage: { service: 'https://gis.example.invalid/arcgis/rest/services/All/MapServer', ids: [1], width: 1, shows: 'all' } })) };
const box = (z: number, x: number, y: number) => { const lng = (v: number) => (v / 2 ** z) * 360 - 180, lat = (v: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / 2 ** z))) * 180) / Math.PI; return [lng(x), lat(y + 1), lng(x + 1), lat(y)]; };

async function setup(page: Page, opts: { tile?: (b: { z: number; x: number; y: number }, n: number) => object | null; discover?: (n: number) => boolean } = {}) {
  const tiles: number[] = [], images: string[] = []; let asked = 0;
  await page.route('https://gis.example.invalid/**', (r) => { images.push(r.request().url()); return r.abort(); });
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { unconnected: [], sources: [source] } });
    if (b.action === 'discover') return opts.discover && !opts.discover(++asked) ? r.fulfill({ status: 503, json: { error: 'down' } }) : r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'cloud_status') return r.fulfill({ json: { connected: false, canManage: false, layers: [] } });
    if (b.action === 'owners') return r.fulfill({ json: { owners: [] } });
    if (b.action === 'tile') {
      tiles.push(b.z);
      const own = opts.tile?.(b, tiles.length); if (own) return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results: own } });
      const [w, s, e, n] = box(b.z, b.x, b.y);
      return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results: Object.fromEntries(b.layers.map((id: string, i: number) => [id, { truncated: false, fetchedAt: '2026-12-14T10:00:00Z', records: [0.25, 0.5, 0.75].map((k) => ({ id: `${id}:${b.x}-${b.y}-${k}`, layer: id.slice(3), noun: `${id.slice(3)} main`, name: id, g: { t: 'l', c: [[w, s + (n - s) * (k + i * 0.03)], [e, s + (n - s) * (k + i * 0.03)]] }, a: {} })) }])) } });
    }
    return r.fulfill({ status: 400, json: {} });
  });
  return { tiles, images };
}
const open = async (page: Page) => { await page.goto('/mapping'); await page.waitForFunction(() => !!window.__ractifyMap?.getLayer('poly-fill'), undefined, { timeout: 60_000 }); };
const jump = (page: Page, zoom: number, at = AT) => page.evaluate(([c, zoom]) => window.__ractifyMap!.jumpTo({ center: [(c as number[])[1], (c as number[])[0]], zoom }), [at, zoom] as const);
const state = (page: Page) => page.evaluate(async (ids) => { const m = window.__ractifyMap!; const ls = m.getStyle().layers.filter((l) => ids.includes(l.id));
  return { layers: ls.length, shown: ls.filter((l) => l.layout?.visibility !== 'none').length, held: (await m.getSource('lines').getData!()).features.length + (await m.getSource('points').getData!()).features.length + (await m.getSource('structs').getData!()).features.length, drawn: m.queryRenderedFeatures({ layers: ls.map((l) => l.id) }).length }; }, UTILITY);

test('no utility is requested, drawn or announced before the 100 ft scale; all appear at it, everywhere', async ({ page }) => {
  test.setTimeout(150_000);
  const { tiles, images } = await setup(page);
  await open(page);
  for (const z of [4, 9, 13, 15, 16, 16.9]) {
    await jump(page, z); await page.waitForTimeout(700);
    expect(await state(page), `zoom ${z}`).toEqual({ layers: UTILITY.length, shown: 0, held: 0, drawn: 0 });
    await expect(page.getByTestId('street-hint')).toBeVisible();
    await expect(page.locator('.gisx__loading')).toHaveCount(0);
    for (const id of ['water-status', 'storm-status']) await expect(page.getByTestId(id)).toHaveCount(0);
  }
  expect(tiles).toEqual([]); expect(images).toEqual([]);
  await jump(page, 17.1);
  await expect.poll(async () => (await state(page)).drawn, { timeout: 20_000 }).toBeGreaterThan(4);
  expect((await state(page)).shown).toBe(UTILITY.length);
  await expect(page.locator('.maplibregl-ctrl-scale')).toHaveText(['50 m', '100 ft']);
  await expect(page.getByTestId('water-status')).toHaveAttribute('data-state', 'mapped');
  await expect(page.getByTestId('street-hint')).toHaveCount(0);
  // Panning at street level brings the next streets.
  const before = tiles.length; await jump(page, 17.3, [29.78, -95.39]);
  await expect.poll(() => tiles.length).toBeGreaterThan(before);
  // Out again: gone in the same frame, although the records are still in memory.
  expect(await page.evaluate(() => { const m = window.__ractifyMap!; m.jumpTo({ zoom: 16.5 }); return m.getStyle().layers.find((l) => l.id === 'line-solid')!.layout?.visibility; })).toBe('none');
  await expect.poll(() => state(page)).toMatchObject({ shown: 0, held: 0, drawn: 0 });
  // The rule is the ground scale, not a zoom number: the same street distance is zoom 15.6 in northern Alaska.
  await jump(page, 15.4, [71.29, -156.78]); await page.waitForTimeout(400); expect((await state(page)).shown).toBe(0);
  await jump(page, 15.8, [71.29, -156.78]); await expect.poll(async () => (await state(page)).drawn, { timeout: 20_000 }).toBeGreaterThan(0);
});

test('opening on a saved street, and zooming through, never flashes utilities too early', async ({ page }) => {
  test.setTimeout(150_000);
  await setup(page);
  await open(page);
  await jump(page, 17.4); await expect.poll(async () => (await state(page)).drawn, { timeout: 20_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1000); // the view is remembered
  await jump(page, 15.5); await page.waitForTimeout(1000);
  await page.reload(); await page.waitForFunction(() => !!window.__ractifyMap?.getLayer('poly-fill'), undefined, { timeout: 60_000 });
  expect(await page.evaluate(() => window.__ractifyMap!.getZoom())).toBeCloseTo(15.5, 0);
  expect(await state(page)).toMatchObject({ shown: 0, held: 0, drawn: 0 });
  // Every frame of a smooth zoom: shown only past the threshold.
  const early = await page.evaluate(() => new Promise<number[]>((done) => {
    const m = window.__ractifyMap!, bad: number[] = [];
    m.on('render', () => { if (m.getZoom() < 17 && m.getStyle().layers.find((l) => l.id === 'line-solid')!.layout?.visibility !== 'none') bad.push(m.getZoom()); });
    m.easeTo({ zoom: 17.6, duration: 1200 }); setTimeout(() => done(bad), 2500);
  }));
  expect(early).toEqual([]);
  await expect.poll(async () => (await state(page)).drawn, { timeout: 20_000 }).toBeGreaterThan(0);
});

test('a failed source and a failed search are reported as failed, then recover by themselves', async ({ page }) => {
  test.setTimeout(150_000);
  let down = true;
  const gone = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { records: [], truncated: false, fetchedAt: '2026-12-14T10:00:00Z', error: 'The service did not answer.' }]));
  await setup(page, { tile: () => (down ? gone(source.layers.map((l) => l.id)) : null), discover: () => !down });
  await open(page);
  await jump(page, 17.3);
  for (const id of ['water-status', 'storm-status']) await expect(page.getByTestId(id)).toHaveAttribute('data-state', 'failed', { timeout: 20_000 });
  await expect(page.locator('body')).not.toContainText(/not published/i);
  down = false; // the publisher is back; the map has not been touched
  await expect(page.getByTestId('water-status')).toHaveAttribute('data-state', 'mapped', { timeout: 60_000 });
  await expect(page.getByTestId('storm-status')).toHaveAttribute('data-state', 'mapped');
});

test('a main just outside the view is named as the nearest one', async ({ page }) => {
  test.setTimeout(90_000);
  await setup(page, { tile: (b) => { const [w, , e] = box(b.z, b.x, b.y); return { 'tc-water': { truncated: false, fetchedAt: '2026-12-14T10:00:00Z', records: w < -95.37 && e > -95.37 ? [{ id: 'tc-water:1', layer: 'water', noun: 'Water main', name: 'Main', g: { t: 'l', c: [[-95.371, 29.7635], [-95.369, 29.7635]] }, a: {} }] : [] } }; } });
  await open(page); await jump(page, 18.2);
  await expect(page.getByTestId('water-status')).toHaveText(/Water mains: none recorded in view, nearest [\d,.]+ (ft|mi) away/, { timeout: 30_000 });
});
