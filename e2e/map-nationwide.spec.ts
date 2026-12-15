import { expect, test, type Page } from '@playwright/test';

/**
 * Nationwide map: opens on the continental United States, fills its box at every zoom, tilt and rotation (never
 * showing past the edge of the world), and moves freely to any state. Real mouse input where it matters.
 */
test.use({ actionTimeout: 15_000, viewport: { width: 1440, height: 900 } });
const SHOTS = process.env.SHOTS; // optional folder for screenshots

type M = {
  jumpTo: (o: object) => void; getCenter: () => { lat: number; lng: number }; getZoom: () => number; getPitch: () => number; getBearing: () => number;
  getLayer: (id: string) => unknown; getCanvas: () => HTMLCanvasElement; unproject: (p: [number, number]) => { lat: number; lng: number }; project: (p: [number, number]) => { x: number; y: number };
};
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).evaluate((b: HTMLButtonElement) => b.click());
const state = (page: Page) => page.evaluate(() => {
  const m = (window as unknown as { __ractifyMap: M }).__ractifyMap; const c = m.getCanvas(), w = c.clientWidth, h = c.clientHeight, at = m.getCenter();
  const corners = ([[0, 0], [w, 0], [w, h], [0, h]] as [number, number][]).map((p) => m.unproject(p).lat);
  const r = c.getBoundingClientRect(), b = document.querySelector('.gisx__map')!.getBoundingClientRect();
  return { lat: at.lat, lng: at.lng, zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing(), corners, canvas: [r.x, r.y, r.width, r.height].map(Math.round), box: [b.x, b.y, b.width, b.height].map(Math.round), right: Math.round(innerWidth - b.right), bottom: Math.round(innerHeight - b.bottom) };
});
const jump = (page: Page, o: object) => page.evaluate((o) => (window as unknown as { __ractifyMap: M }).__ractifyMap.jumpTo(o), o);
const sees = (page: Page, pts: [number, number][]) => page.evaluate((pts) => { const m = (window as unknown as { __ractifyMap: M }).__ractifyMap, c = m.getCanvas(); return pts.every((p) => { const s = m.project(p); return s.x >= 0 && s.y >= 0 && s.x <= c.clientWidth && s.y <= c.clientHeight; }); }, pts);
/** The world ends at ±85.0511°: a corner beyond it would show empty space. */
async function filled(page: Page, label: string) {
  const s = await state(page);
  for (const lat of s.corners) expect(Math.abs(lat), `${label}: ${JSON.stringify(s)}`).toBeLessThan(85.2);
  expect(s.canvas, label).toEqual(s.box);
  return s;
}
async function open(page: Page) {
  await page.goto('/mapping');
  await page.waitForFunction(() => !!(window as unknown as { __ractifyMap?: M }).__ractifyMap?.getLayer('poly-fill'), undefined, { timeout: 60_000 });
  await page.waitForTimeout(400); // past the page's own opening placement
}
async function drag(page: Page, dx: number, dy: number) {
  await page.mouse.move(800, 520); await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(800 + (dx * i) / 8, 520 + (dy * i) / 8); await page.waitForTimeout(25); }
  await page.waitForTimeout(250); await page.mouse.up(); await page.waitForTimeout(300); // held still first: no glide
}
const CONUS: [number, number][] = [[-124.7, 48.4], [-67, 44.8], [-80.1, 25.2], [-117.1, 32.5]]; // WA, ME, FL, CA corners
const STATES: Record<string, [number, number]> = {
  AL: [-86.8, 32.8], AK: [-152, 64.2], AZ: [-111.7, 34.2], AR: [-92.4, 34.8], CA: [-119.5, 37.2], CO: [-105.5, 39], CT: [-72.7, 41.6], DE: [-75.5, 39], FL: [-81.7, 28.5], GA: [-83.4, 32.6],
  HI: [-157.5, 20.8], ID: [-114.5, 44.3], IL: [-89.2, 40], IN: [-86.3, 39.9], IA: [-93.5, 42], KS: [-98.4, 38.5], KY: [-85.3, 37.5], LA: [-91.9, 31], ME: [-69.2, 45.3], MD: [-76.8, 39], MA: [-71.8, 42.3],
  MI: [-84.7, 44.3], MN: [-94.3, 46.3], MS: [-89.7, 32.7], MO: [-92.5, 38.4], MT: [-109.6, 47], NE: [-99.8, 41.5], NV: [-116.6, 39.3], NH: [-71.6, 43.7], NJ: [-74.7, 40.2], NM: [-106.1, 34.4], NY: [-75.5, 42.9],
  NC: [-79.4, 35.5], ND: [-100.5, 47.4], OH: [-82.8, 40.3], OK: [-97.5, 35.6], OR: [-120.5, 43.9], PA: [-77.8, 40.9], RI: [-71.5, 41.7], SC: [-80.9, 33.9], SD: [-100.2, 44.4], TN: [-86.3, 35.8], TX: [-99.3, 31.5],
  UT: [-111.7, 39.3], VT: [-72.7, 44.1], VA: [-78.8, 37.5], WA: [-120.4, 47.4], WV: [-80.6, 38.6], WI: [-89.8, 44.6], WY: [-107.6, 43],
};

test('opens on the whole United States, edge to edge, and refits when the window changes', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  const s = await filled(page, 'open');
  expect(await sees(page, CONUS)).toBe(true);
  expect(s.pitch).toBe(0);
  expect(s.zoom).toBeGreaterThan(3.5); expect(s.zoom).toBeLessThan(5.5);
  expect([s.right, s.bottom]).toEqual([0, 0]); // the map reaches the window's right and bottom edges
  if (SHOTS) { await page.waitForTimeout(4000); await page.screenshot({ path: `${SHOTS}/n-open.png` }); }
  for (const [width, height] of [[1280, 720], [1920, 1080], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => { const t = await state(page); return t.canvas.join() === t.box.join() && t.right === 0 && t.bottom === 0; }).toBe(true);
    await filled(page, `${width}x${height}`);
  }
  // Full screen: the map workspace takes the whole display, and the canvas follows it in and out.
  await page.getByRole('button', { name: 'Enter fullscreen' }).click();
  await expect.poll(async () => { const t = await state(page), h = await page.evaluate(() => [document.fullscreenElement?.classList.contains('gisx'), Math.round(document.querySelector('.gisx')!.getBoundingClientRect().height) === innerHeight]); return h.every(Boolean) && t.canvas.join() === t.box.join() && t.bottom === 0; }).toBe(true);
  await page.getByRole('button', { name: 'Exit fullscreen' }).click();
  await expect.poll(async () => { const t = await state(page); return t.canvas.join() === t.box.join() && t.canvas[1] > 100; }).toBe(true);
  // Opening a panel narrows the map; its canvas follows.
  await press(page, 'Expand panel');
  await expect.poll(async () => { const t = await state(page); return t.canvas.join() === t.box.join(); }).toBe(true);
});

test('dragging, wheel and zoom buttons move the map anywhere; U.S. view brings it back', async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  const a = await state(page);
  await drag(page, 300, 0); const w = await state(page); expect(w.lng).toBeLessThan(a.lng - 5);
  await drag(page, -300, 0); await drag(page, -300, 0); const e = await state(page); expect(e.lng).toBeGreaterThan(a.lng + 5);
  await drag(page, 0, 200); const n = await state(page); expect(n.lat).toBeGreaterThan(e.lat + 3);
  await drag(page, 0, -200); await drag(page, 0, -200); expect((await state(page)).lat).toBeLessThan(n.lat - 6);
  // Wheel and buttons zoom without moving the map back.
  const z0 = (await state(page)).zoom;
  await page.mouse.move(800, 520); await page.mouse.wheel(0, -600);
  await expect.poll(async () => (await state(page)).zoom).toBeGreaterThan(z0 + 0.5);
  await page.waitForTimeout(600); const z1 = (await state(page)).zoom;
  await press(page, 'Zoom out'); await expect.poll(async () => (await state(page)).zoom).toBeLessThan(z1 - 0.5);
  // Every state can be reached and stays where it was put (no bounds, no snapping back), and so can the rest of the world.
  for (const [name, c] of [...Object.entries(STATES), ['London', [-0.1, 51.5]], ['Sydney', [151.2, -33.9]]] as [string, [number, number]][]) {
    await jump(page, { center: c, zoom: 7 });
    const s = await filled(page, name); expect(s.lng, name).toBeCloseTo(c[0], 1); expect(s.lat, name).toBeCloseTo(c[1], 1);
  }
  expect(Object.keys(STATES)).toHaveLength(50);
  // Alaska by dragging from the national view.
  await press(page, 'Reset view to the United States'); await expect.poll(() => sees(page, CONUS)).toBe(true);
  await page.waitForTimeout(1000);
  for (let i = 0; i < 4; i++) await drag(page, 350, 260);
  const ak = await state(page); expect(ak.lat).toBeGreaterThan(58); expect(ak.lng).toBeLessThan(-135);
  await filled(page, 'Alaska by drag');
  for (const [n2, c, z] of [['n-alaska', [-152, 64.2], 4.2], ['n-hawaii', [-157.5, 20.8], 7]] as const) if (SHOTS) { await jump(page, { center: c, zoom: z }); await page.waitForTimeout(3500); await page.screenshot({ path: `${SHOTS}/${n2}.png` }); }
  await press(page, 'Reset view to the United States');
  await expect.poll(() => sees(page, CONUS)).toBe(true);
});

test('3D never shows past the edge of the map, and its tilt returns on zooming in', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page);
  await press(page, '3D');
  await page.waitForTimeout(1500);
  for (const [label, o] of [
    ['n3-world', { center: [-98.5, 39.5], zoom: 1, pitch: 60, bearing: 0 }], ['n3-turned', { center: [-98.5, 39.5], zoom: 2.5, pitch: 70, bearing: 35 }],
    ['n3-us', { center: [-98.5, 39.5], zoom: 4.3, pitch: 60, bearing: 0 }], ['n3-alaska', { center: [-152, 66], zoom: 3.6, pitch: 60, bearing: -20 }],
  ] as const) {
    await jump(page, o); await filled(page, label);
    if (SHOTS) { await page.waitForTimeout(5000); await page.screenshot({ path: `${SHOTS}/${label}.png`, timeout: 60_000 }); await filled(page, `${label} settled`); }
  }
  // Zoomed out the tilt eases off; zoomed back in (tilt not asked for again) it returns.
  await jump(page, { center: [-98.5, 39.5], zoom: 4.5, pitch: 60, bearing: 0 });
  await jump(page, { zoom: 2 }); expect((await state(page)).pitch).toBeLessThan(55);
  await jump(page, { zoom: 8 }); expect((await state(page)).pitch).toBeCloseTo(60, 0);
  // Back to 2D while zoomed out: flat, and still flat after zooming in.
  await jump(page, { zoom: 2 }); await press(page, '2D');
  await expect.poll(async () => (await state(page)).pitch).toBeLessThan(0.5);
  await page.waitForTimeout(700);
  await jump(page, { zoom: 8 }); expect((await state(page)).pitch).toBeLessThan(0.5);
});
