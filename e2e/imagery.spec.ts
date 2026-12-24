import { expect, test, type Page } from '@playwright/test';

/** Choosing another source of pictures: it is asked first, its gaps are filled from the default one, its credit is shown, and
 * the choice is kept. Every picture is made up here; no provider is asked. */
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const at = (page: Page, zoom: number) => page.evaluate((z) => (window as never as { __ractifyMap: { jumpTo(o: object): void } }).__ractifyMap.jumpTo({ center: [-95.37, 29.76], zoom: z }), zoom);
const ready = (page: Page) => page.waitForFunction(() => !!(window as never as { __ractifyMap?: { getLayer(i: string): unknown } }).__ractifyMap?.getLayer('poly-fill'), undefined, { timeout: 60_000 });

test('another picture source is filled from the default, credited and remembered', async ({ page }) => {
  test.setTimeout(150_000);
  const asked: string[] = []; // host + zoom of each picture
  const cors = { 'access-control-allow-origin': '*' };
  await page.route(/World_Imagery\/MapServer\/tile|USGSImageryOnly\/MapServer\/tile/, (r) => {
    const u = new URL(r.request().url()), z = Number(/tile\/(\d+)/.exec(u.pathname)![1]); asked.push(`${u.host} ${z}`);
    return u.host.startsWith('clarity') && z >= 17 ? r.fulfill({ status: 404, headers: cors }) : r.fulfill({ body: PIXEL, contentType: 'image/png', headers: cors });
  });
  await page.route('**/api/gis/public', (r) => r.fulfill({ json: { sources: [], unconnected: [], layers: [], owners: [] } }));
  await page.goto('/mapping'); await ready(page);
  await page.getByRole('button', { name: 'Layers', exact: true }).first().click();
  const pick = (name: string) => page.locator('.gbase').getByRole('button', { name, exact: true });
  await expect(pick('Satellite')).toHaveAttribute('aria-pressed', 'true');
  const credit = page.locator('.maplibregl-ctrl-attrib');
  await expect(credit).toContainText('Vantor');

  await pick('Archive').click(); asked.length = 0; await at(page, 15);
  await expect.poll(() => asked.some((a) => a.startsWith('clarity'))).toBe(true);
  expect(asked.some((a) => a.startsWith('server.arcgisonline'))).toBe(false);
  await expect(credit).toContainText('World Imagery (Clarity)');
  asked.length = 0; await at(page, 18.5); // no picture this close: the default's is shown
  await expect.poll(() => asked.some((a) => /^server\.arcgisonline\.com 1[789]$/.test(a)), { timeout: 15_000 }).toBe(true);

  await pick('USGS aerial').click(); asked.length = 0; await at(page, 15);
  await expect.poll(() => asked.some((a) => a.startsWith('basemap.nationalmap'))).toBe(true);
  await expect(credit).toContainText('USGS The National Map');
  asked.length = 0; await at(page, 18.5); await expect.poll(() => asked.some((a) => a.startsWith('server.arcgisonline')), { timeout: 15_000 }).toBe(true);
  expect(asked.some((a) => /nationalmap\.gov 1[789]$/.test(a))).toBe(false);

  await page.waitForTimeout(1200); await page.reload(); await ready(page);
  await page.getByRole('button', { name: 'Layers', exact: true }).first().click();
  await expect(pick('USGS aerial')).toHaveAttribute('aria-pressed', 'true');
});
