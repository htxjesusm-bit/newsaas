import { expect, test, type Page } from '@playwright/test';

/**
 * Map experience: utility colors, names along lines, address autocomplete with a marker, and layer choices that come
 * back after a reload. Services are mocked (no network in tests); the source, records and addresses are fictional.
 */
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });
type Feat = { properties: Record<string, unknown>; layer: { id: string } };
type MapLike = { queryRenderedFeatures: (o?: object) => Feat[]; jumpTo: (o: object) => void; getStyle: () => { glyphs?: string } };
declare global { interface Window { __ractifyMap?: MapLike } }

const layer = (id: string, kind: string, noun: string) => ({ id, title: noun, layer: kind, noun, geometry: 'line', adapter: 'arcgis', url: 'https://example.invalid/0', tileZoom: 16, minZoom: 15.5, coverage: [-96, 29, -95, 30] });
const catalog = { sources: [{ id: 'mx', provider: 'Test City (fictional)', name: 'Test City utilities (fictional)', homepage: 'https://example.invalid', class: 'official_record', confidence: 'recorded', contents: 'Water and sewer mains', coverageLabel: 'Test City', geometry: 'Lines', license: 'Test', attribution: 'Test', updated: '2025', crs: 'WGS 84', accuracy: 'Not stated', limitations: 'Reference only.', access: 'Public', layers: [layer('mx-water', 'water', 'Water main'), layer('mx-sewer', 'sewer', 'Gravity sewer main')] }], unconnected: [] };
const tileBox = (z: number, x: number, y: number) => {
  const n = 2 ** z; const lat = (j: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / n))) * 180) / Math.PI;
  return [(x / n) * 360 - 180, lat(y + 1), ((x + 1) / n) * 360 - 180, lat(y)];
};

async function mockServices(page: Page) {
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: catalog });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'cloud_status') return r.fulfill({ json: { connected: false, canManage: false, layers: [] } });
    if (b.action === 'tile') {
      const [w, s, e, n] = tileBox(b.z, b.x, b.y);
      const lines = (b.layers as string[]).map((id) => {
        const water = id === 'mx-water'; const cy = s + (n - s) * (water ? 0.3 : 0.7);
        const rec = { id: `${id}:${b.x}-${b.y}`, layer: water ? 'water' : 'sewer', noun: water ? 'Water main' : 'Gravity sewer main', name: water ? `8" Water Main ${b.x}-${b.y}` : `12" Sanitary Sewer ${b.x}-${b.y}`, g: { t: 'l', c: [[w + (e - w) * 0.05, cy], [w + (e - w) * 0.95, cy]] }, a: { MATERIAL: 'PVC', DIAMETER: water ? '8' : '12', STATUS: 'Unknown' } };
        return JSON.stringify({ id, r: { truncated: false, fetchedAt: new Date().toISOString(), records: [rec] } });
      });
      return r.fulfill({ body: `${lines.join('\n')}\n{"done":true}\n`, contentType: 'application/x-ndjson; charset=utf-8' });
    }
    return r.fulfill({ status: 400, json: {} });
  });
}
const lines = (page: Page) => page.evaluate(() => window.__ractifyMap?.queryRenderedFeatures({ layers: ['line-solid', 'line-dash', 'line-dot', 'line-dashdot'] }).map((f) => ({ id: String(f.properties.id), color: String(f.properties.color), lbl: f.properties.lbl as string | undefined })) ?? []);
const labels = (page: Page) => page.evaluate(() => window.__ractifyMap?.queryRenderedFeatures({ layers: ['line-label'] }).map((f) => String(f.properties.lbl)) ?? []);

async function openMap(page: Page) {
  await page.goto('/mapping');
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await page.waitForFunction(() => !!window.__ractifyMap);
}

test('utilities draw in their own colors with names along the lines, and no legend', async ({ page }) => {
  test.setTimeout(90_000);
  await mockServices(page);
  await openMap(page);
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ center: [-95.37, 29.76], zoom: 17.2 }));
  await expect.poll(async () => (await lines(page)).filter((l) => l.id.startsWith('ref:mx-')).length, { timeout: 30_000 }).toBeGreaterThan(1);
  const ls = await lines(page);
  expect(ls.find((l) => l.id.startsWith('ref:mx-water'))!.color).toBe('#2563eb');
  const sewer = ls.find((l) => l.id.startsWith('ref:mx-sewer'));
  if (sewer) expect(sewer.color).toBe('#8b5a2b');
  // Glyphs are served by this site, and names are placed along the lines.
  expect(await page.evaluate(() => window.__ractifyMap!.getStyle().glyphs)).toContain(`${new URL(page.url()).origin}/fonts/`);
  await expect.poll(() => labels(page), { timeout: 20_000 }).toEqual(expect.arrayContaining([expect.stringMatching(/Water Main/)]));
  // Each line carries its name once, even where it crosses internal tile boundaries.
  const ls2 = await labels(page);
  expect(new Set(ls2).size).toBe(ls2.length);
  await expect(page.locator('.glegend')).toHaveCount(0);
  await expect(page.locator('.gisx__chip', { hasText: /utilities in view/ })).toBeVisible();
  // Zoomed out: no names (no room), lines stay.
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ center: [-95.37, 29.76], zoom: 15.6 }));
  await expect.poll(() => labels(page), { timeout: 10_000 }).toEqual([]);
});

test('address search suggests as you type, selects with the keyboard and drops a marker', async ({ page }) => {
  const asked: string[] = [];
  await page.route('https://geocode.arcgis.com/**/suggest**', (r) => {
    const text = new URL(r.request().url()).searchParams.get('text') ?? '';
    asked.push(text);
    return r.fulfill({ json: { suggestions: text.toLowerCase().startsWith('100 test') ? [{ text: '100 Test Ave, Testville, TX, 77000, USA', magicKey: 'k1', isCollection: false }, { text: '100 Testing Rd, Testville, TX, 77000, USA', magicKey: 'k2', isCollection: false }] : [] } });
  });
  await page.route('https://geocode.arcgis.com/**/findAddressCandidates**', (r) => r.fulfill({ json: { candidates: [{ location: { x: -95.36, y: 29.75 }, score: 100 }] } }));
  await openMap(page);
  const box = page.getByLabel('Search the map');
  await box.pressSequentially('100 test', { delay: 20 });
  const list = page.locator('#gsearch-list');
  await expect(list.getByRole('option', { name: /100 Test Ave/ })).toBeVisible();
  await expect(list.getByRole('option', { name: /100 Testing Rd/ })).toBeVisible();
  // Debounced: one request for the finished words, not one per key.
  expect(asked.length).toBeLessThanOrEqual(2);
  await box.press('ArrowDown');
  await box.press('Enter');
  await expect(page.locator('.gsearch-marker')).toHaveCount(1);
  await expect(page.locator('.gsearch-marker')).toHaveAttribute('aria-label', /100 Testing Rd/);
  // Nothing found: a clear message, no made-up addresses.
  await box.fill('zzqx nowhere');
  await expect(list).toContainText('No matching addresses, utilities or projects');
});

test('layer choices are kept and come back after a reload', async ({ page }) => {
  await openMap(page);
  const eye = () => page.locator('.glayer__eye[aria-label$=" Gas"]').first();
  await expect(page.locator('.gisx__panel')).toHaveCount(0); // the map opens full width
  await page.getByRole('button', { name: 'Expand panel' }).click();
  await expect(eye()).toBeVisible();
  const was = (await eye().getAttribute('aria-pressed')) === 'true';
  await eye().click();
  await expect(eye()).toHaveAttribute('aria-pressed', String(!was));
  await page.waitForTimeout(300);
  await page.reload();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  if (!(await eye().isVisible())) await page.getByRole('navigation', { name: 'Map panels' }).getByRole('button', { name: 'Layers' }).first().click();
  await expect(eye()).toHaveAttribute('aria-pressed', String(!was));
});

test('a city from the nationwide list loads its pipes, and is asked only for its own area', async ({ page }) => {
  test.setTimeout(90_000);
  const asked: string[] = [];
  const city = { id: 'd-0123456789ab', url: 'https://gis.example.gov/arcgis/rest/services/Water/MapServer/0', title: 'Water Mains', service: 'Water', owner: 'City of Testville (fictional)', layer: 'water', noun: 'Water main', geometry: 'line', countInCell: 9, reviewed: 'approved', extent: [-97.3, 31.4, -97.0, 31.7], terms: 'Provided as is (test).' };
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { ...catalog, sources: [] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: b.at[1] < -96.5 ? [city] : [] } });
    if (b.action === 'owners') return r.fulfill({ json: { owners: [
      { kind: 'water', source: 'EPA', asOf: '2025', owners: [{ name: 'WACO CITY OF', id: 'TX1550008' }] },
      { kind: 'electric', source: 'HIFLD', asOf: '2023', owners: [{ name: 'ONCOR', phone: '(888) 875-6279', website: 'https://www.oncor.com/' }] },
      { kind: 'gas', source: 'HIFLD', asOf: '2017', owners: [] }] } });
    if (b.action === 'cloud_status') return r.fulfill({ json: { connected: false, canManage: false, layers: [] } });
    if (b.action !== 'tile') return r.fulfill({ status: 400, json: {} });
    const [w, s, e, n] = tileBox(b.z, b.x, b.y);
    asked.push(...(b.discovered as { id: string }[]).map((d) => `${d.id}@${w.toFixed(1)}`));
    const out = (b.discovered as { id: string }[]).map((d) => JSON.stringify({ id: d.id, r: { truncated: false, fetchedAt: new Date().toISOString(), records: [{ id: `${d.id}:${b.x}-${b.y}`, layer: 'water', noun: 'Water main', name: 'Water main 1', a: { DIAMETER: '8 in' }, g: { t: 'l', c: [[w, (s + n) / 2], [e, (s + n) / 2]] } }] } }));
    return r.fulfill({ body: `${out.join('\n')}\n{"done":true}\n`, contentType: 'application/x-ndjson; charset=utf-8' });
  });
  await openMap(page);
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ center: [-97.147, 31.549], zoom: 17.2 }));
  await expect.poll(async () => (await lines(page)).filter((l) => l.id.startsWith('ref:d-')).length, { timeout: 30_000 }).toBeGreaterThan(0);
  // Public records on the map are not reported as hidden when no filter is set.
  if (!(await page.locator('[data-testid="layer-why"], .gstack, .gisx__panel').first().isVisible().catch(() => false))) await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await expect(page.getByText('Telecom fiber (others)')).toBeVisible();
  await expect(page.getByText('All hidden by the active filters.')).toHaveCount(0);
  // Who to call here, whether or not they publish their lines.
  const who = page.getByRole('region', { name: 'Who serves this spot' });
  await expect(who.getByText('WACO CITY OF')).toBeVisible();
  await expect(who.getByRole('link', { name: 'ONCOR' })).toHaveAttribute('href', 'https://www.oncor.com/');
  await expect(who.getByText('None on record here')).toBeVisible();
  // Another city: the first city's server is not asked about it.
  const before = asked.length;
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ center: [-95.37, 29.76], zoom: 17.2 }));
  await page.waitForTimeout(2500);
  expect(asked.slice(before)).toEqual([]);
});
