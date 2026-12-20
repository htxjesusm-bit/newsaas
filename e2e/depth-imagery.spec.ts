import { expect, type Page } from '@playwright/test';
import { test } from './operator';
import { fileURLToPath } from 'node:url';

/** Imagery detection (licensed provider or a clear "needs imagery license") and the 3D depth view. Fictional fixtures. */
const fixture = (n: string) => fileURLToPath(new URL(`./fixtures/${n}`, import.meta.url));
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });
const panel = (page: Page) => page.locator('.gisx__panel');
const railBtn = (page: Page, name: string) => page.getByRole('navigation', { name: 'Map panels' }).getByRole('button', { name }).first();
async function openPanel(page: Page, name: string) { const b = railBtn(page, name); if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click(); }
declare global { interface Window { __ractifyMap?: { jumpTo: (o: object) => void; once: (e: string, f: () => void) => void; loaded: () => boolean } } }

async function stub(page: Page, detect: object) {
  await page.route('**/api/gis/public', (r) => {
    const a = r.request().postDataJSON()?.action;
    if (a === 'catalog') return r.fulfill({ json: { sources: [], unconnected: [] } });
    if (a === 'imagery_detect') return r.fulfill({ json: detect });
    return r.fulfill({ json: { results: {}, layers: [], stored: [] } });
  });
}
async function go(page: Page) {
  await page.goto('/mapping');
  await page.waitForFunction(() => !!window.__ractifyMap);
  await page.evaluate(() => new Promise<void>((done) => { const m = window.__ractifyMap!; m.jumpTo({ center: [-95.37, 29.7604], zoom: 17.1 }); m.once('idle', () => done()); }));
}

test('without an imagery license, detection is skipped with a clear message', async ({ page }) => {
  await stub(page, { status: 'needs_license', configured: false, provider: 'mapillary', message: 'Needs imagery license: pole and junction-box detection uses a licensed street-imagery provider. An administrator sets IMAGERY_API_KEY on the server to turn it on.', records: [], requests: 0 });
  await go(page);
  await openPanel(page, 'Layers');
  await panel(page).getByRole('button', { name: 'Detect in this view' }).click();
  await expect(page.getByTestId('imagery-msg')).toHaveText(/Needs imagery license/);
});

test('with a provider, detections are added as AI-inferred records with attribution', async ({ page }) => {
  await stub(page, { status: 'ok', configured: true, provider: 'mapillary', requests: 1, attribution: { text: 'Detections © Mapillary', url: 'https://www.mapillary.com/' },
    records: [{ id: 'mly:1', layer: 'pole', noun: 'Utility pole (detected in street imagery)', name: 'Utility pole 000001', label: 'AI-detected, not verified', a: {}, g: { t: 'p', c: [-95.37, 29.7604] }, e: { cls: 'ai_inferred', v: 1, ret: '2026-12-14T00:00:00Z' } }] });
  await go(page);
  await openPanel(page, 'Layers');
  await panel(page).getByRole('button', { name: 'Detect in this view' }).click();
  await expect(page.getByTestId('imagery-msg')).toHaveText(/1 detected object added/);
  await expect(panel(page).getByRole('link', { name: /Mapillary/ })).toBeVisible();
});

test('3D depth view places imported underground lines at an estimated depth until a real one is entered', async ({ page }) => {
  test.setTimeout(90_000);
  await stub(page, { status: 'needs_license', records: [] });
  await go(page);
  await openPanel(page, 'Import');
  await panel(page).locator('input[type=file]').setInputFiles(fixture('test-gas.geojson'));
  await panel(page).getByLabel('Import as').selectOption({ label: 'Other utilities: Gas' });
  await panel(page).getByLabel('Source description *').fill('E2E test gas');
  await panel(page).getByLabel('How the positions were collected *').selectOption('asbuilt');
  await panel(page).getByRole('button', { name: /^Import 2 records/ }).click();
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ zoom: 17.2 }));
  await openPanel(page, 'Layers');
  await panel(page).getByRole('button', { name: 'Open 3D depth view' }).click();
  await expect(page.getByTestId('depth3d-summary')).toHaveText(/0 at a recorded depth .*2 at an estimated typical depth/);
  const painted = await page.getByTestId('depth3d-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n;
  });
  expect(painted).toBeGreaterThan(500);
  if (process.env.MAP_SHOTS) await page.screenshot({ path: `${process.env.MAP_SHOTS}/depth3d.png` });
  await page.getByLabel('Vertical exaggeration ×20').fill('40');
  await expect(page.getByText(/Depths are exaggerated ×40/)).toBeVisible();
});
