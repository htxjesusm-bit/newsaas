import { expect, test, type Page } from '@playwright/test';

/**
 * Zoomed out, public networks whose publisher runs a map service stay on screen as images drawn by that service;
 * zoomed in, the records take over. The catalog and the map service are mocked (fictional publisher).
 */
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });
type MapLike = { jumpTo: (o: object) => void; once: (e: string, f: () => void) => void; loaded: () => boolean; areTilesLoaded: () => boolean; getLayer: (id: string) => unknown };
declare global { interface Window { __ractifyMap?: MapLike } }
const panel = (page: Page) => page.locator('.gisx__panel');
async function openPanel(page: Page, name: string) { const b = page.getByRole('navigation', { name: 'Map panels' }).getByRole('button', { name }).first(); if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click(); }
async function view(page: Page, lat: number, lng: number, zoom: number) {
  await page.evaluate(([lat, lng, zoom]) => new Promise<void>((done) => {
    const m = window.__ractifyMap!; m.jumpTo({ center: [lng, lat], zoom, bearing: 0, pitch: 0 });
    const check = () => (m.loaded() && m.areTilesLoaded() ? done() : setTimeout(check, 100)); m.once('idle', check);
  }), [lat, lng, zoom] as const);
}
// 1x1 transparent PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

test('zoomed out, a city network is drawn as an image by its publisher; zoomed in, records load instead', async ({ page }) => {
  test.setTimeout(90_000);
  const images: URL[] = []; const tiles: number[] = [];
  await page.route('https://gis.example.invalid/**', (r) => { images.push(new URL(r.request().url())); return r.fulfill({ contentType: 'image/png', body: PNG, headers: { 'access-control-allow-origin': '*' } }); });
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { unconnected: [], sources: [{ id: 'tc', provider: 'Test City (fictional)', name: 'Test City water (fictional)', homepage: 'https://example.invalid', class: 'official_record', confidence: 'recorded', contents: 'Water mains', coverageLabel: 'Test City', geometry: 'Lines', license: 'Test', attribution: 'Test', updated: '2025', crs: 'WGS 84', accuracy: 'Not stated', limitations: 'Reference only.', access: 'Public',
      layers: [{ id: 'tc-main', title: 'Sewer mains', layer: 'sewer', noun: 'Sewer main', geometry: 'line', adapter: 'arcgis', url: 'https://example.invalid/0', tileZoom: 16, minZoom: 15.5, overviewZoom: 14, coverage: [-96, 29, -95, 30],
        overviewImage: { service: 'https://gis.example.invalid/arcgis/rest/services/Sewer/MapServer', ids: [2], width: 0.6, shows: 'all sewer mains' } },
      // Water is drawn only at street level, so its picture is neither requested nor announced.
      { id: 'tc-water', title: 'Water mains', layer: 'water', noun: 'Water main', geometry: 'line', adapter: 'arcgis', url: 'https://example.invalid/1', tileZoom: 16, minZoom: 15.5, overviewZoom: 14, coverage: [-96, 29, -95, 30],
        overviewImage: { service: 'https://gis.example.invalid/arcgis/rest/services/Water/MapServer', ids: [3], width: 0.6, shows: 'all water mains' } }] }] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'cloud_status') return r.fulfill({ json: { connected: false, canManage: false, layers: [] } });
    if (b.action === 'tile') { tiles.push(b.z); return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results: { 'tc-main': { truncated: false, fetchedAt: '2026-12-14T10:00:00Z', records: [] } } } }); }
    return r.fulfill({ status: 400, json: {} });
  });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Mapping & GIS' }).first().click();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });

  // City scale: the publisher draws the network; Ractify asks for its own records restyled in the sewer color.
  await view(page, 29.76, -95.37, 11);
  await expect.poll(() => images.length, { timeout: 15_000 }).toBeGreaterThan(0);
  const u = images[0];
  expect(u.pathname).toBe('/arcgis/rest/services/Sewer/MapServer/export');
  expect(JSON.parse(u.searchParams.get('dynamicLayers')!)[0]).toMatchObject({ id: 2, drawingInfo: { renderer: { symbol: { color: [139, 90, 43, 255] } } } });
  expect(await page.evaluate(() => !!window.__ractifyMap!.getLayer('ni-tc-main'))).toBe(true);
  await openPanel(page, 'Layers');
  await expect(page.getByTitle('At this distance Test City (fictional) network is drawn as images by the publisher (sewer mains).')).toBeVisible();
  expect(images.filter((i) => i.pathname.includes('/Water/'))).toEqual([]);
  await expect(panel(page)).toContainText('Zoomed out: sewer mains drawn as an image by Test City (fictional) (all sewer mains). A picture of their records, not clickable');

  // Turning the sewer layer off removes the image, like the records.
  await panel(page).getByRole('button', { name: 'Hide Sewer (wastewater)', exact: true }).click();
  await expect.poll(() => page.evaluate(() => !!window.__ractifyMap!.getLayer('ni-tc-main'))).toBe(false);
  await panel(page).getByRole('button', { name: 'Show Sewer (wastewater)', exact: true }).click();
  await expect.poll(() => page.evaluate(() => !!window.__ractifyMap!.getLayer('ni-tc-main'))).toBe(true);

  // Outside the publisher's coverage nothing is requested.
  const before = images.length;
  await view(page, 40.7, -74.0, 11);
  await page.waitForTimeout(1000);
  // Requests still finishing for the previous (Houston) view may arrive; none is for the area outside coverage.
  const bboxW = (u: URL) => Number((u.searchParams.get('bbox') ?? 'NaN').split(',')[0]);
  expect(images.slice(before).filter((u) => bboxW(u) > -8_300_000 && bboxW(u) < -8_200_000)).toEqual([]);

  // Street level: records load and no more images are requested.
  await view(page, 29.76, -95.37, 16.2);
  await expect.poll(() => tiles.filter((z) => z === 16).length, { timeout: 15_000 }).toBeGreaterThan(0);
  const atStreet = images.length;
  await view(page, 29.7605, -95.3705, 16.3);
  expect(images.length).toBe(atStreet);
});
