import { expect, test, type Page } from '@playwright/test';

/**
 * Loading speed: public records are streamed one layer at a time, kept in the browser, and a repeat visit draws them
 * without asking the server again, keeping the date they were retrieved from the publisher.
 * The /api/gis/public service is mocked (no network in tests); the source and its records are fictional.
 */
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });
type MapLike = { queryRenderedFeatures: (o: object) => { properties: Record<string, unknown> }[]; loaded: () => boolean; jumpTo: (o: object) => void };
declare global { interface Window { __ractifyMap?: MapLike } }

// When the publisher was read (an hour ago, within the 12-hour freshness of official records): must survive the
// browser copy unchanged.
let RETRIEVED = new Date(Date.now() - 3600_000).toISOString();
const layer = (id: string, title: string) => ({ id, title, layer: 'water', noun: 'Water main', geometry: 'line', adapter: 'arcgis', url: 'https://example.invalid/0', tileZoom: 16, minZoom: 15.5, coverage: [-96, 29, -95, 30] });
const catalog = { sources: [{ id: 'tc', provider: 'Test City (fictional)', name: 'Test City water (fictional)', homepage: 'https://example.invalid', class: 'official_record', confidence: 'recorded', contents: 'Water mains', coverageLabel: 'Test City', geometry: 'Lines', license: 'Test', attribution: 'Test', updated: '2025', crs: 'WGS 84', accuracy: 'Not stated', limitations: 'Reference only.', access: 'Public', layers: [layer('tc-main', 'Water mains'), layer('tc-slow', 'Raw water mains')] }], unconnected: [] };
const tileBox = (z: number, x: number, y: number) => {
  const n = 2 ** z; const lat = (j: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / n))) * 180) / Math.PI;
  return [(x / n) * 360 - 180, lat(y + 1), ((x + 1) / n) * 360 - 180, lat(y)];
};
const record = (id: string, z: number, x: number, y: number, f: number) => {
  const [w, s, e, n] = tileBox(z, x, y); const cy = s + (n - s) * f;
  return { id: `${id}:${x}-${y}`, layer: 'water', noun: 'Water main', name: `${id} ${x}-${y}`, g: { t: 'l', c: [[w + (e - w) * 0.1, cy], [w + (e - w) * 0.9, cy]] }, a: {} };
};
const drawn = (page: Page) => page.evaluate(() => window.__ractifyMap?.queryRenderedFeatures({ layers: ['line-solid', 'line-dash', 'line-dot', 'line-dashdot'] }).map((f) => String(f.properties.id)) ?? []);

test('records stream in per layer, are kept in the browser, and a repeat visit draws them without the server', async ({ page }) => {
  test.setTimeout(90_000);
  const tileBodies: Record<string, unknown>[] = [];
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: catalog });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'cloud_status') return r.fulfill({ json: { connected: false, canManage: false, layers: [] } });
    if (b.action === 'tile') {
      tileBodies.push(b);
      const lines = (b.layers as string[]).map((id) => JSON.stringify({ id, r: { truncated: false, fetchedAt: RETRIEVED, records: [record(id, b.z, b.x, b.y, id === 'tc-main' ? 0.3 : 0.7)] } }));
      return r.fulfill({ body: `${lines.join('\n')}\n{"done":true}\n`, contentType: 'application/x-ndjson; charset=utf-8' });
    }
    return r.fulfill({ status: 400, json: {} });
  });

  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Mapping & GIS' }).first().click();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await page.waitForFunction(() => !!window.__ractifyMap);
  await page.waitForTimeout(400); // past the page's own opening placement
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ center: [-95.36957, 29.76199], zoom: 17 })); // between two test lines; water is drawn from zoom 17
  await expect.poll(async () => (await drawn(page)).filter((id) => id.startsWith('ref:tc-main:')).length, { timeout: 30_000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await drawn(page)).filter((id) => id.startsWith('ref:tc-slow:')).length, { timeout: 30_000 }).toBeGreaterThan(0);
  expect(tileBodies.length).toBeGreaterThan(0);
  expect(tileBodies.every((b) => b.stream === true)).toBe(true);
  await expect(page.locator('.gisx__loading')).toHaveCount(0, { timeout: 30_000 });
  const before = (await drawn(page)).sort();

  // The browser copy keeps the publisher's retrieval date, not the date it was copied.
  await expect.poll(() => page.evaluate(() => new Promise<string[]>((done) => {
    const q = indexedDB.open('ractify-gis-tiles');
    q.onsuccess = () => { try { const all = q.result.transaction('tiles').objectStore('tiles').getAll(); all.onsuccess = () => done((all.result as { r: { fetchedAt: string } }[]).map((t) => t.r.fetchedAt)); } catch { done([]); } };
    q.onerror = () => done([]);
  })), { timeout: 10_000 }).toContain(RETRIEVED);

  // Repeat visit: the same records are drawn at once and no tile is asked for again.
  const n = tileBodies.length;
  await page.reload();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await drawn(page)).filter((id) => id.startsWith('ref:tc-')).length, { timeout: 30_000 }).toBeGreaterThan(0);
  await expect(page.locator('.gisx__loading')).toHaveCount(0, { timeout: 30_000 });
  await page.waitForTimeout(1000);
  expect(tileBodies.length).toBe(n);
  expect((await drawn(page)).sort()).toEqual(before);

  // Copies past their freshness are still drawn at once, and asked for again so the map shows current records.
  await page.evaluate(() => new Promise<void>((done) => {
    const q = indexedDB.open('ractify-gis-tiles');
    q.onsuccess = () => { const tx = q.result.transaction('tiles', 'readwrite'); const s = tx.objectStore('tiles'); const c = s.openCursor();
      c.onsuccess = () => { const cur = c.result; if (!cur) return; const v = cur.value as { r: { fetchedAt: string } }; v.r.fetchedAt = new Date(Date.now() - 2 * 86400_000).toISOString(); cur.update(v); cur.continue(); };
      tx.oncomplete = () => done(); };
  }));
  RETRIEVED = new Date().toISOString();
  await page.reload();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => tileBodies.length, { timeout: 30_000 }).toBeGreaterThan(n);
  await expect(page.locator('.gisx__loading')).toHaveCount(0, { timeout: 30_000 });
  // Fresh records replace the stale copies; the redraw is asynchronous.
  await expect.poll(async () => (await drawn(page)).sort(), { timeout: 15_000 }).toEqual(before);
});

test('a tile touched by more nationwide layers than one request carries asks for all of them, in several requests', async ({ page }) => {
  test.setTimeout(90_000);
  // 100 fictional public layers covering the same street block: more than the 80 the server reads from one request.
  const many = Array.from({ length: 100 }, (_, i) => ({ id: `d-test${String(i).padStart(3, '0')}`, url: `https://gis.example.invalid/arcgis/rest/services/L${i}/FeatureServer/0`, title: `Layer ${i}`, service: 'Test', owner: 'Test City (fictional)', layer: 'water', noun: 'Water main', geometry: 'line', extent: [-95.5, 29.6, -95.2, 29.9], countInCell: 10, reviewed: 'approved' }));
  const asked: string[][] = [];
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { ...catalog, sources: [] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [-95.6, 29.6, -95.4, 29.8], layers: many } });
    if (b.action === 'cloud_status') return r.fulfill({ json: { connected: false, canManage: false, layers: [] } });
    if (b.action === 'tile') {
      const ids = ((b.discovered ?? []) as { id: string }[]).map((d) => d.id);
      if (ids.length) asked.push(ids);
      return r.fulfill({ body: `${ids.map((id) => JSON.stringify({ id, r: { truncated: false, fetchedAt: RETRIEVED, records: [] } })).join('\n')}\n{"done":true}\n`, contentType: 'application/x-ndjson; charset=utf-8' });
    }
    return r.fulfill({ status: 400, json: {} });
  });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Mapping & GIS' }).first().click();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ center: [-95.37, 29.76], zoom: 16.2, bearing: 0, pitch: 0 }));
  // Every layer is asked for the tile in the middle of the view, and no request carries more than the server reads.
  await expect.poll(() => new Set(asked.flat()).size, { timeout: 30_000 }).toBe(100);
  expect(Math.max(...asked.map((a) => a.length))).toBeLessThanOrEqual(40);
});
