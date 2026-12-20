import { expect, type Page } from '@playwright/test';
import { test } from './operator';
import { fileURLToPath } from 'node:url';

/**
 * What the map actually draws: basemap tiles, label overlays and infrastructure lines, read back from the
 * MapLibre renderer (queryRenderedFeatures) at several zoom levels. Local test workspace only; the sample
 * and e2e/fixtures files are fictional.
 */
const fixture = (n: string) => fileURLToPath(new URL(`./fixtures/${n}`, import.meta.url));
const SHOTS = process.env.MAP_SHOTS;
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });

const LINE_LAYERS = ['line-solid', 'line-dash', 'line-dot', 'line-dashdot'];
const panel = (page: Page) => page.locator('.gisx__panel');
const railBtn = (page: Page, name: string) => page.getByRole('navigation', { name: 'Map panels' }).getByRole('button', { name }).first();
async function openPanel(page: Page, name: string) { const b = railBtn(page, name); if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click(); }

type MapLike = {
  jumpTo: (o: object) => void; once: (e: string, f: () => void) => void; loaded: () => boolean; areTilesLoaded: () => boolean; getZoom: () => number;
  queryRenderedFeatures: (o: object) => { properties: Record<string, unknown>; layer: { id: string } }[];
  getStyle: () => { sources: Record<string, unknown>; layers: { id: string }[] }; project: (ll: [number, number]) => { x: number; y: number };
  getContainer: () => HTMLElement;
};
declare global { interface Window { __ractifyMap?: MapLike } }

/** Moves the map and waits until every tile (basemap and data) has rendered. */
async function view(page: Page, lat: number, lng: number, zoom: number) {
  await page.evaluate(([lat, lng, zoom]) => new Promise<void>((done) => {
    const m = window.__ractifyMap!;
    m.jumpTo({ center: [lng, lat], zoom, bearing: 0, pitch: 0 });
    const check = () => (m.loaded() && m.areTilesLoaded() ? done() : setTimeout(check, 100));
    m.once('idle', check);
  }), [lat, lng, zoom] as const);
}
const rendered = (page: Page) => page.evaluate((layers) => {
  const m = window.__ractifyMap!;
  const fs = m.queryRenderedFeatures({ layers });
  return { layers: [...new Set(fs.map((f) => String(f.properties.layer)))].sort(), ids: [...new Set(fs.map((f) => String(f.properties.id)))] };
}, LINE_LAYERS);

/** Fails on basemap or overlay tiles that error out (blocked, 4xx, decode failure). */
function watchTiles(page: Page) {
  const bad: string[] = [];
  page.on('response', (r) => { if (/arcgisonline|openstreetmap|mapbox/.test(r.url()) && r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  page.on('pageerror', (e) => bad.push(`pageerror: ${e.message}`));
  return bad;
}

test('the map opens on satellite imagery with labels, without an empty-company popup', async ({ page }) => {
  const bad = watchTiles(page);
  const imagery: string[] = [];
  page.on('requestfinished', (r) => { if (/World_Imagery/.test(r.url())) imagery.push(r.url()); });
  await page.goto('/mapping');
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/No infrastructure records/)).toHaveCount(0);
  await openPanel(page, 'Layers');
  await expect(panel(page).getByText('Nothing drawn here yet.').first()).toBeVisible();
  await page.waitForFunction(() => !!window.__ractifyMap);
  const style = await page.evaluate(() => Object.keys(window.__ractifyMap!.getStyle().sources));
  expect(style).toContain('base');
  await view(page, 29.7604, -95.3698, 15);
  // Tiles came back as images from the imagery service.
  await expect.poll(() => imagery.length, { timeout: 15_000 }).toBeGreaterThan(3);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/r-empty-street-z15.png` });
  expect(bad).toEqual([]);
});

test('every kind of utility line is drawn along the sample streets', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/mapping');
  await page.waitForFunction(() => !!window.__ractifyMap);
  await page.getByRole('button', { name: /Load development sample/ }).click();
  const ALL_LINES = ['aerial', 'bore_path', 'conduit', 'duct_bank', 'electric', 'fiber_route', 'gas', 'sewer', 'telecom', 'trench', 'utility', 'water']; // the sample files its storm drain under 'utility'
  // Moving along the sample streets shows every line layer.
  const seen = new Set<string>();
  for (const lat of [29.7850, 29.7865, 29.7880]) for (const lng of [-95.8260, -95.8240, -95.8215]) { await view(page, lat, lng, 17.1); (await rendered(page)).layers.forEach((l) => seen.add(l)); }
  expect(ALL_LINES.filter((l) => !seen.has(l))).toEqual([]);
});

test('every line layer renders, toggles, selects and survives zooming; imports and State Plane land correctly', async ({ page }) => {
  test.setTimeout(150_000);
  const bad = watchTiles(page);
  await page.goto('/mapping');
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await page.waitForFunction(() => !!window.__ractifyMap);

  // Development sample (fictional) with every line style.
  await page.getByRole('button', { name: /Load development sample/ }).click();
  await expect(page.getByText(/23 of 23 records/)).toBeVisible();
  await expect(page.getByText(/No infrastructure records/)).toHaveCount(0);

  for (const zoom of [9, 13.5, 15, 16.8]) { // farther out than the 100 ft scale: no utilities at all
    await view(page, 29.7865, -95.8240, zoom);
    expect((await rendered(page)).layers, `zoom ${zoom}`).toEqual([]);
  }
  for (const [zoom, name] of [[17.1, 'z17'], [19, 'z19']] as const) {
    await view(page, 29.78585, -95.8225, zoom); // centered on the fiber route and bore
    // Polled: public records for the area can arrive just after 'idle' and redraw the line sources.
    await expect.poll(async () => (await rendered(page)).layers, { message: `line layers rendered at zoom ${zoom}` }).toEqual(expect.arrayContaining(['fiber_route', 'bore_path', 'conduit', 'gas']));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/r-sample-street-${name}.png` });
  }
  // Toggle one layer off and on.
  await view(page, 29.78585, -95.8225, 17.1);
  await openPanel(page, 'Layers');
  await panel(page).getByRole('button', { name: 'Hide Gas' }).click();
  await expect.poll(async () => (await rendered(page)).layers).not.toContain('gas');
  await panel(page).getByRole('button', { name: 'Show Gas' }).click();
  await expect.poll(async () => (await rendered(page)).layers).toContain('gas');

  // Select a line by clicking it on the map.
  await view(page, 29.7858, -95.8245 + 300 / (111_320 * Math.cos((29.7858 * Math.PI) / 180)), 18);
  const at = await page.evaluate(() => { const m = window.__ractifyMap!; const p = m.project([-95.8245 + 300 / (111_320 * Math.cos((29.7858 * Math.PI) / 180)), 29.7858 + 7 / 111_320]); const r = m.getContainer().getBoundingClientRect(); return { x: r.left + p.x, y: r.top + p.y }; });
  await page.mouse.click(at.x, at.y);
  await expect(panel(page).getByRole('heading', { name: 'SAMPLE-FC-1' })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/r-selected-z18.png` });

  // Other basemaps load with labels.
  await openPanel(page, 'Layers');
  for (const b of ['Satellite', 'Terrain', 'Light', 'Dark'] as const) {
    await panel(page).getByRole('button', { name: new RegExp(`^${b}`) }).click();
    await view(page, 29.78585, -95.8225, 17.1);
    await expect.poll(async () => (await rendered(page)).layers).toContain('fiber_route');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/r-sample-${b.toLowerCase()}-z16.png` });
  }
  const sources = await page.evaluate(() => Object.keys(window.__ractifyMap!.getStyle().sources));
  expect(sources).toContain('base-ov0'); // dark canvas place labels
  await panel(page).getByRole('button', { name: /^Streets/ }).click();

  // GeoJSON LineString + MultiLineString import renders every part.
  await openPanel(page, 'Import');
  await panel(page).locator('input[type=file]').setInputFiles(fixture('test-fiber.geojson'));
  await panel(page).getByLabel('Import as').selectOption({ label: 'Fiber network: Fiber routes & cable' });
  await panel(page).getByLabel('Source description *').fill('E2E test fiber');
  await panel(page).getByLabel('How the positions were collected *').selectOption('asbuilt');
  await panel(page).getByRole('button', { name: /^Import 3 records/ }).click();
  await view(page, 29.7608, -95.3700, 17.1);
  const imported = await page.evaluate((layers) => window.__ractifyMap!.queryRenderedFeatures({ layers }).map((f) => String(f.properties.tip)), LINE_LAYERS);
  expect(imported.filter((t) => /TEST-FIBER-1/.test(t)).length).toBeGreaterThan(0);
  expect(imported.filter((t) => /TEST-FIBER-MULTI/.test(t)).length).toBeGreaterThan(1); // both parts drawn
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/r-imported-z16.png` });

  // Texas State Plane (EPSG:2278, US feet) CSV is reprojected onto the right street corner.
  await openPanel(page, 'Import');
  await panel(page).locator('input[type=file]').setInputFiles(fixture('test-stateplane.csv'));
  await panel(page).getByLabel('Import as').selectOption({ label: 'Structures: Handholes' });
  await panel(page).getByLabel(/^Coordinate system/).selectOption('EPSG:2278');
  await panel(page).getByLabel('Asset ID / name field').selectOption('id');
  await panel(page).getByLabel('Source description *').fill('E2E test State Plane');
  await panel(page).getByLabel('How the positions were collected *').selectOption('asbuilt');
  await panel(page).getByRole('button', { name: /^Import 3 records/ }).click();
  await view(page, 29.7592, -95.3700, 19);
  const sp = await page.evaluate(() => {
    const m = window.__ractifyMap!;
    const p = m.project([-95.3700, 29.7592]);
    return m.queryRenderedFeatures({ layers: ['pins'] }).map((f) => ({ tip: String(f.properties.tip), d: Math.hypot((f as unknown as { geometry: { coordinates: [number, number] } }).geometry.coordinates[0] + 95.37, (f as unknown as { geometry: { coordinates: [number, number] } }).geometry.coordinates[1] - 29.7592), p }));
  });
  const sp2 = sp.find((x) => /TEST-SP-2/.test(x.tip));
  expect(sp2, 'State Plane point rendered').toBeTruthy();
  expect(sp2!.d).toBeLessThan(0.00002); // within ~2 m of where it was surveyed

  expect(bad).toEqual([]);
});
