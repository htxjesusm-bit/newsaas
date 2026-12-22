import { expect, test, type Locator, type Page } from '@playwright/test';

/** Area selection by dragging, sliding tool panels, and 3D offered by ground scale. Uses the fictional dev sample. */
type MapLike = {
  jumpTo: (o: object) => void; getLayer: (id: string) => unknown; getPitch: () => number; getZoom: () => number; getCenter: () => { lng: number; lat: number }; getTerrain: () => unknown;
  getSource: (id: string) => { getData?: () => Promise<{ geometry?: { coordinates: number[][][] } }> } | undefined; isMoving: () => boolean;
};
declare global { interface Window { __ractifyMap?: MapLike } }
test.use({ actionTimeout: 15_000 });
const shot = async (page: Page, n: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${n}.png`, timeout: 60_000 }); };

async function openMap(page: Page, sample = false) {
  await page.route('**/api/gis/public', (r) => r.fulfill({ json: { sources: [], unconnected: [] } }));
  await page.goto('/mapping');
  await page.waitForFunction(() => !!window.__ractifyMap?.getLayer('area-line'), undefined, { timeout: 60_000 });
  if (sample) await page.getByRole('button', { name: /Load development sample/ }).click();
  await page.evaluate((zoom) => window.__ractifyMap!.jumpTo({ center: [-95.8235, 29.7868], zoom }), sample ? 17.1 : 16); // the sample's records are drawn at street level
  await page.waitForTimeout(800);
}
const ring = (page: Page) => page.evaluate(async () => (await window.__ractifyMap!.getSource('area')!.getData!()).geometry?.coordinates[0] ?? null);
async function drag(page: Page, map: Locator, pts: [number, number][], release = true) {
  const b = (await map.boundingBox())!;
  const at = ([x, y]: [number, number]) => [b.x + x * b.width, b.y + y * b.height] as const;
  await page.mouse.move(...at(pts[0])); await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(...at(p), { steps: 6 });
  if (release) await page.mouse.up();
}

test('hold and drag selects an area, shows its size, and feeds the tools', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await openMap(page, true);
  const map = page.locator('.map-canvas');
  // No banner over the map.
  await expect(page.locator('.gisx__safety')).toHaveCount(0);
  const before = await page.evaluate(() => window.__ractifyMap!.getCenter());

  await page.getByRole('button', { name: 'Select area' }).click();
  const bar = page.getByRole('region', { name: 'Select an area' });
  await expect(bar).toContainText('Hold and drag on the map');
  // Visible while dragging, with a live size.
  await drag(page, map, [[0.25, 0.3], [0.5, 0.5], [0.7, 0.7]], false);
  expect((await ring(page))!.length).toBe(5);
  await expect(bar).toContainText(/About .+ acres/);
  await shot(page, 'area-drag');
  await page.mouse.up();
  const done = page.getByRole('region', { name: 'Selected area' });
  await expect(done).toContainText(/About .+ acres selected/);
  // The map did not move while selecting, and moves again afterwards.
  expect(await page.evaluate(() => window.__ractifyMap!.getCenter())).toEqual(before);

  await done.getByRole('button', { name: 'Find utilities' }).click();
  await expect(page.getByRole('region', { name: 'Analysis results' })).toContainText(/\d+ records? in the selected area/);
  await shot(page, 'area-results');
  await done.getByRole('button', { name: 'Conflicts' }).click();
  await expect(page.locator('.gisx__panel')).toContainText(/Showing \d+ of \d+ in the selected area/);
  await done.getByRole('button', { name: 'Field record' }).click();
  await expect(page.locator('.gisx__panel h2')).toHaveText('Capture field records');

  // Freehand, then clear. Escape cancels without losing the previous area.
  await done.getByRole('button', { name: 'Select again' }).click();
  await page.keyboard.press('Escape');
  await expect(done).toBeVisible();
  await done.getByRole('button', { name: 'Select again' }).click();
  await bar.getByRole('button', { name: 'Freehand' }).click();
  await drag(page, map, [[0.3, 0.3], [0.6, 0.25], [0.7, 0.6], [0.4, 0.7], [0.3, 0.32]]);
  await expect(done).toBeVisible();
  expect((await ring(page))!.length).toBeGreaterThan(4);
  await done.getByRole('button', { name: 'Clear' }).click();
  await expect(done).toHaveCount(0);
  expect(await ring(page)).toBeNull();
  // A click is not a selection.
  await page.getByRole('button', { name: 'Select area' }).click();
  await drag(page, map, [[0.5, 0.5], [0.501, 0.501]]);
  await expect(bar).toContainText('Hold and drag on the map');
  expect(errors).toEqual([]);
});

test('an excavation area is drawn by dragging; a route is still drawn point by point', async ({ page }) => {
  test.setTimeout(120_000);
  await openMap(page);
  const map = page.locator('.map-canvas');
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  const panel = page.locator('.gisx__panel');
  await panel.getByLabel(/type/i).first().selectOption('excavation');
  await panel.getByRole('button', { name: 'Draw excavation area' }).click();
  await drag(page, map, [[0.3, 0.35], [0.6, 0.65]]);
  await expect(panel).toContainText(/Area .+ perimeter/);
  await panel.getByLabel('Asset ID (optional)').fill('PIT-A');
  // Routes still take points.
  await panel.getByRole('button', { name: 'Cancel' }).last().click();
  await panel.getByRole('button', { name: 'Distance' }).click();
  await map.click({ position: { x: 300, y: 250 } }); await map.click({ position: { x: 500, y: 300 } });
  await expect(panel).toContainText(/\d+(\.\d+)? (ft|mi)/);
});

test('3D is offered by ground scale, and zooming out returns to 2D', async ({ page }) => {
  test.setTimeout(150_000);
  await openMap(page);
  const m3 = page.getByRole('button', { name: '3D', exact: true }); const m2 = page.getByRole('button', { name: '2D', exact: true });
  await expect(m3).toHaveCount(0);
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ zoom: 17.1 }));
  await expect(m3).toBeVisible();
  // The scale bar the threshold refers to.
  await expect(page.locator('.maplibregl-ctrl-scale')).toHaveText(['50 m', '100 ft']);
  expect(await page.evaluate(() => ({ pitch: window.__ractifyMap!.getPitch(), terrain: !!window.__ractifyMap!.getTerrain() }))).toEqual({ pitch: 0, terrain: false });
  await m3.evaluate((b: HTMLButtonElement) => b.click());
  await expect.poll(() => page.evaluate(() => window.__ractifyMap!.getPitch()), { timeout: 60_000 }).toBeGreaterThan(40);
  await expect(m2).toBeVisible();
  // Out past the threshold: flat again, control and 3D data gone.
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ zoom: 16 }));
  await expect(m2).toHaveCount(0); await expect(m3).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => ({ pitch: Math.round(window.__ractifyMap!.getPitch()), terrain: !!window.__ractifyMap!.getTerrain() })), { timeout: 60_000 }).toEqual({ pitch: 0, terrain: false });
  // Back in: offered, not switched on.
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ zoom: 18 }));
  await expect(m3).toBeVisible();
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => window.__ractifyMap!.getPitch())).toBe(0);
});

test('tool panels slide, tuck away and keep what was entered', async ({ page }) => {
  await openMap(page);
  await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  const panel = page.locator('.gisx__panel'); const grip = page.getByRole('separator', { name: 'Resize panel' });
  await panel.getByLabel('Search distance').fill('42');
  const w = async () => Math.round((await panel.boundingBox())!.width);
  await expect.poll(w).toBe(380);
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + 80); await page.mouse.down(); await page.mouse.move(g.x + 270, g.y + 80, { steps: 8 }); await page.waitForTimeout(150); await page.mouse.up();
  await expect.poll(w).toBeGreaterThan(560);
  await panel.getByRole('button', { name: 'Tuck panel away' }).click();
  await expect.poll(w).toBeLessThan(60);
  await shot(page, 'panel-tucked');
  await panel.getByRole('button', { name: 'Show panel' }).click();
  await expect(panel.getByLabel('Search distance')).toHaveValue('42');
  await grip.focus(); await page.keyboard.press('ArrowLeft');
  await expect(panel).toHaveAttribute('data-pos', '2');
});

test('contractors see no dataset import or data-source setup', async ({ page }) => {
  await openMap(page);
  const rail = page.getByRole('navigation', { name: 'Map panels' });
  await expect(rail.getByRole('button', { name: 'Layers' })).toBeVisible();
  for (const n of ['Import', 'Data sources']) await expect(rail.getByRole('button', { name: n })).toHaveCount(0);
  await rail.getByRole('button', { name: 'Layers' }).click();
  await expect(page.locator('.gisx__panel')).not.toContainText(/import|upload/i);
  await rail.getByRole('button', { name: 'Help' }).click();
  await expect(page.locator('.gisx__panel')).toContainText('Request utility locates through 811');
});

test('phone: bottom sheet drags between heights and gives way to selecting @mobile', async ({ page }) => {
  test.setTimeout(90_000);
  await openMap(page);
  if ((page.viewportSize()?.width ?? 1280) > 760) return;
  await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  const panel = page.locator('.gisx__panel'); const h = async () => Math.round((await panel.boundingBox())!.height);
  await expect.poll(h).toBeGreaterThan(250);
  const std = await h();
  await shot(page, 'phone-sheet');
  const b = (await panel.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + 10); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + 250, { steps: 10 }); await page.waitForTimeout(150); await page.mouse.up();
  await expect.poll(h).toBeLessThan(std - 80);
  await page.getByRole('button', { name: 'Select area' }).click();
  await expect.poll(h).toBeLessThan(60);
  // One finger drags out the area.
  const map = (await page.locator('.map-canvas').boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', map.x + 80, map.y + 120);
  for (let i = 1; i <= 8; i++) await touch('touchMove', map.x + 80 + i * 22, map.y + 120 + i * 14);
  await touch('touchEnd', 0, 0);
  await expect(page.getByRole('region', { name: 'Selected area' })).toContainText('selected');
  await shot(page, 'phone-area');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
