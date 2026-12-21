import { expect, type Page } from '@playwright/test';
import { test } from './operator';

/**
 * GIS Cloud: an admin connects a key, chooses a layer and its utility type, and the company's GIS Cloud records
 * load on the map for the area on screen, labeled as GIS Cloud records and Records-based (never Verified).
 * The /api/gis/public service is mocked (no network in tests); the GIS Cloud map, layers and records are fictional.
 */
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });
type MapLike = {
  jumpTo: (o: object) => void; once: (e: string, f: () => void) => void; loaded: () => boolean; areTilesLoaded: () => boolean;
  queryRenderedFeatures: (o: object) => { properties: Record<string, unknown> }[]; project: (ll: [number, number]) => { x: number; y: number };
};
declare global { interface Window { __ractifyMap?: MapLike } }
const panel = (page: Page) => page.locator('.gisx__panel');
async function openPanel(page: Page, name: string) { const b = page.getByRole('navigation', { name: 'Map panels' }).getByRole('button', { name }).first(); if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click(); }
async function view(page: Page, lat: number, lng: number, zoom: number) {
  await page.evaluate(([lat, lng, zoom]) => new Promise<void>((done) => {
    const m = window.__ractifyMap!; m.jumpTo({ center: [lng, lat], zoom, bearing: 0, pitch: 0 });
    const check = () => (m.loaded() && m.areTilesLoaded() ? done() : setTimeout(check, 100)); m.once('idle', check);
  }), [lat, lng, zoom] as const);
}
const drawnIds = (page: Page) => page.evaluate(() => window.__ractifyMap!.queryRenderedFeatures({ layers: ['line-solid', 'line-dash', 'line-dot', 'line-dashdot'] }).map((f) => String(f.properties.id)));

test('an admin connects GIS Cloud, chooses a layer, and its records load on the map as records-based', async ({ page }) => {
  test.setTimeout(90_000);
  const KEY = 'k'.repeat(32);
  const st = { connected: false, layers: [] as Record<string, unknown>[] };
  const seen: Record<string, unknown>[] = [];
  const tileBox = (z: number, x: number, y: number) => {
    const n = 2 ** z; const lat = (j: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / n))) * 180) / Math.PI;
    return [(x / n) * 360 - 180, lat(y + 1), ((x + 1) / n) * 360 - 180, lat(y)];
  };
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON(); seen.push(b);
    if (b.action === 'catalog') return r.fulfill({ json: { sources: [], unconnected: [] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'cloud_status') return r.fulfill({ json: { connected: st.connected, canManage: true, layers: st.layers, ...(st.connected ? { lastOkAt: '2026-12-14T09:00:00Z', lastError: null } : {}) } });
    if (b.action === 'cloud_connect') { if (b.apiKey !== KEY) return r.fulfill({ status: 400, json: { error: 'GIS Cloud refused the API key (not valid, or no access to this map or layer).' } }); st.connected = true; return r.fulfill({ json: { connected: true, maps: 1 } }); }
    if (b.action === 'cloud_browse') return r.fulfill({ json: { layers: [
      { id: '11', mapId: '901', mapName: 'Network (fictional)', title: 'Water Mains', geometry: 'line', type: 'line', suggested: { layer: 'water', noun: 'Water main' } },
      { id: '13', mapId: '901', mapName: 'Network (fictional)', title: 'Service Area', geometry: null, type: 'polygon', suggested: null }] } });
    if (b.action === 'cloud_layers') { st.layers = b.layers.map((l: Record<string, unknown>) => ({ ...l, mapId: '901', mapName: 'Network (fictional)', title: 'Water Mains', geometry: 'line' })); return r.fulfill({ json: { layers: st.layers } }); }
    if (b.action === 'cloud_tile') {
      const [w, s, e, n] = tileBox(b.z, b.x, b.y); const cy = (s + n) / 2;
      return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results: { 'gc:11': { truncated: false, fetchedAt: '2026-12-14T09:00:00Z', records: [
        { id: `gc-11:${b.x}-${b.y}`, layer: 'water', noun: 'Water main', name: `GC-WM-${b.x}-${b.y}`, g: { t: 'l', c: [[w + (e - w) * 0.1, cy], [w + (e - w) * 0.9, cy]] }, a: { FACILITYID: `GC-WM-${b.x}-${b.y}`, DIAMETER: '8', 'GIS Cloud feature ID': `${b.x}-${b.y}` } }] } } } });
    }
    if (b.action === 'tile') return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results: {} } });
    return r.fulfill({ status: 400, json: { error: 'unexpected' } });
  });

  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Map', exact: true }).first().click();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await openPanel(page, 'Data sources');
  const gc = panel(page).getByRole('region', { name: 'GIS Cloud', exact: true });
  await expect(gc).toContainText('Not connected');

  // A wrong key is refused and nothing is connected.
  await gc.getByLabel('GIS Cloud API key').fill('w'.repeat(32));
  await gc.getByRole('button', { name: 'Connect' }).click();
  await expect(gc).toContainText('refused the API key');
  // The right key connects; the layer list opens with the suggested type; area layers are not offered.
  await gc.getByLabel('GIS Cloud API key').fill(KEY);
  await gc.getByRole('button', { name: 'Connect' }).click();
  await expect(gc).toContainText('Connected');
  await expect(gc.getByLabel('GIS Cloud API key')).toHaveCount(0); // the key is not shown again
  const layers = gc.getByRole('region', { name: 'GIS Cloud layers' });
  await expect(layers).toContainText('not offered (areas such as service boundaries are not utility lines)');
  await expect(layers.getByRole('combobox', { name: 'Utility type' })).toHaveValue('water');
  await layers.getByRole('checkbox').first().check();
  await gc.getByRole('button', { name: 'Save layers' }).click();
  await expect(gc).toContainText('Water Mains (Network (fictional)) as Water');
  expect(seen.find((b) => b.action === 'cloud_layers')).toMatchObject({ layers: [{ id: '11', layer: 'water', enabled: true }] });

  // Records load on their own for the area on screen.
  await view(page, 29.76199, -95.36957, 17.2); // centered on a test line; utilities are drawn from the 100 ft scale
  await expect.poll(async () => (await drawnIds(page)).some((id) => id.startsWith('ref:gc-11:')), { timeout: 15_000 }).toBe(true);
  expect(seen.some((b) => b.action === 'cloud_tile' && Array.isArray(b.layers) && (b.layers as string[]).includes('gc:11'))).toBe(true);

  // Selecting one: GIS Cloud record, records-based, with its GIS Cloud ID.
  const id = (await drawnIds(page)).find((x) => x.startsWith('ref:gc-11:'))!;
  const [x, y] = id.slice('ref:gc-11:'.length).split('-').map(Number);
  const [w, s, e, n] = tileBox(16, x, y);
  await view(page, (s + n) / 2, (w + e) / 2, 17);
  const box = (await page.locator('.map-canvas canvas').boundingBox())!;
  const p = await page.evaluate(([lng, lat]) => window.__ractifyMap!.project([lng, lat]), [(w + e) / 2, (s + n) / 2] as const);
  await page.mouse.click(box.x + p.x, box.y + p.y);
  await expect(panel(page)).toContainText('GIS Cloud record');
  await expect(panel(page)).toContainText('Your GIS Cloud account');
  await expect(panel(page).locator('.gfacts').first()).toContainText('Records-based');
  await panel(page).getByText('About this source and its accuracy').click();
  const verify = panel(page).getByRole('region', { name: 'Verification' });
  await expect(verify).toContainText('Records-based');
  await expect(verify).toContainText('No documented field verification.');
  await expect(panel(page)).toContainText('GIS Cloud feature ID');
});
