import { expect, test } from '@playwright/test';

/** The landing page's interactive 3D street section. */
test('landing 3D demo loads near the screen, turns, zooms and switches views @mobile', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && /THREE|shader/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.goto('/home');
  const demo = page.locator('.lp-ug'); const canvas = page.locator('.lp-ug__c');
  await demo.scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible({ timeout: 60_000 });
  await expect(demo).not.toContainText(/illustration|not real/i);
  const shot = async (n: string) => { await page.waitForTimeout(3500); if (process.env.SHOTS) await demo.screenshot({ path: `${process.env.SHOTS}/${n}-${page.viewportSize()!.width}.png`, timeout: 60_000 }); };
  const label = page.locator('.lp-ug__labels span').first();
  const at = () => label.evaluate((e) => (e as HTMLElement).style.transform);
  // Turning stops the slow rotation and moves the labels with the pipes.
  await canvas.focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(1800);
  const a = await at(); await page.waitForTimeout(800); expect(await at()).toBe(a);
  await shot('demo-both');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(at).not.toBe(a);
  await page.getByRole('button', { name: 'Zoom in' }).click(); await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Underground', exact: true }).click();
  await shot('demo-underground');
  await page.getByRole('button', { name: 'Reset view' }).click();
  await page.getByRole('button', { name: 'Water main' }).click(); await shot('demo-water');
  await page.getByRole('button', { name: 'Street', exact: true }).click(); await shot('demo-street');
  // The page still scrolls past the model with the wheel.
  if ((page.viewportSize()?.width ?? 0) > 760) {
    await page.mouse.move(5, 5); const b = (await canvas.boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    const y = await page.evaluate(() => scrollY); await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y);
  }
  expect(errors).toEqual([]);
});

test('the 3D model opens the page: first in view, with the introduction and the way in beside it @mobile', async ({ page }) => {
  await page.goto('/home');
  const first = page.locator('main section').first();
  await expect(first).toHaveAttribute('id', 'underground');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1, name: 'AI-powered underground infrastructure intelligence.' })).toBeInViewport({ ratio: 1 });
  const legend = first.getByRole('group', { name: 'Inspect a utility' });
  await expect(legend.getByRole('button')).toHaveCount(5);
  await expect(legend).toBeInViewport({ ratio: 0.99 });
  expect(await legend.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(page.locator('#how-it-works li')).toHaveCount(3);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/intro-${page.viewportSize()!.width}.png` });
  const cta = first.getByRole('link', { name: 'View plans' });
  await expect(cta).toBeInViewport({ ratio: 1 });
  // Sign in is always in sight: in the header, or beside the button where the header folds into a menu.
  await expect(page.getByRole('link', { name: 'Sign in' }).locator('visible=true').first()).toBeInViewport();
  const share = await page.evaluate(() => document.querySelector('.lp-ug')!.getBoundingClientRect().height / innerHeight);
  expect(share).toBeGreaterThan(0.45);
  await cta.click(); await expect(page).toHaveURL(/\/pricing$/);
});

test('without WebGL a still picture of the model takes its place, and utilities can still be read about @mobile', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, t: string, ...a: unknown[]) { return /webgl/.test(t) ? null : (g as (...x: unknown[]) => unknown).call(this, t, ...a); } as typeof g; });
  await page.goto('/home');
  await expect(page.getByText('3D is not available in this browser')).toBeVisible({ timeout: 30_000 });
  const still = page.getByRole('img', { name: /street cut open/ });
  await expect(still).toBeVisible();
  expect(await still.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1600);
  await page.getByRole('button', { name: 'Storm sewer' }).click();
  await expect(page.locator('.lp-ug__info')).toContainText('drain into it');
  expect(errors).toEqual([]);
});

test('clicking a pipe in the model says what it is', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' }); // the model holds still
  await page.goto('/home');
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(2500);
  const b = (await page.locator('.lp-ug__c').boundingBox())!;
  const info = page.locator('.lp-ug__info');
  // Down the middle of the model: some pipe is met before the floor.
  for (let y = 0.45; y < 0.75 && !(await info.count()); y += 0.04) { await page.mouse.click(b.x + b.width * 0.55, b.y + b.height * y); await page.waitForTimeout(400); }
  await expect(info).toContainText(/down|surface/);
});

const ready = async (page: import('@playwright/test').Page) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/home');
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  const b = (await page.locator('.lp-ug__c').boundingBox())!;
  const label = page.locator('.lp-ug__labels span').first();
  return { b, x: b.x + b.width / 2, y: b.y + b.height / 2, at: () => label.evaluate((e) => (e as HTMLElement).style.transform), top: () => page.evaluate(() => scrollY) };
};

test('mouse: holding the model controls it and never scrolls the page; outside it the page scrolls', async ({ page }) => {
  test.setTimeout(150_000);
  const { b, x, y, at, top } = await ready(page);
  // Drag down with the wheel moving at the same time (a trackpad does this).
  let was = await at();
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y + 90, { steps: 6 });
  await page.mouse.wheel(0, 300); await page.mouse.move(x + 120, y + 140, { steps: 6 }); await page.mouse.up();
  await expect.poll(at).not.toBe(was); expect(await top()).toBe(0);
  // The wheel now zooms, also after passing over a button of the preview.
  was = await at(); await page.mouse.move(x, y); await page.mouse.wheel(0, -300);
  await expect.poll(at).not.toBe(was);
  await page.getByRole('button', { name: 'Zoom in' }).hover(); await page.mouse.wheel(0, 300);
  await page.mouse.move(x, y); await page.mouse.wheel(0, 300); await page.waitForTimeout(600);
  expect(await top()).toBe(0);
  // Right-drag moves the model.
  await page.waitForTimeout(1500); was = await at();
  await page.mouse.down({ button: 'right' }); await page.mouse.move(x - 80, y, { steps: 6 }); await page.mouse.up({ button: 'right' });
  await expect.poll(at).not.toBe(was);
  // Below the preview the page scrolls; coming back without pressing, it still does.
  await page.mouse.move(x, b.y + b.height + 60); await page.mouse.wheel(0, 120);
  await expect.poll(top).toBeGreaterThan(0);
  const s = await top(); await page.mouse.move(x, y - 100); await page.mouse.wheel(0, 120);
  await expect.poll(top).toBeGreaterThan(s);
});

test('touch: one finger turns the model without scrolling; a swipe below it scrolls @mobile', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'touch screens only'); test.setTimeout(150_000);
  const { x, y, at, top } = await ready(page);
  const cdp = await page.context().newCDPSession(page);
const swipe = async (sx: number, sy: number, dy: number) => { // real touch events, finger held still at the end (no glide)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', pts: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    await send('touchStart', [{ x: sx, y: sy }]);
    for (let i = 1; i <= 10; i++) { await send('touchMove', [{ x: sx, y: sy + (dy * i) / 10 }]); await page.waitForTimeout(16); }
    await send('touchEnd', []); await page.waitForTimeout(600);
  };
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/home-mobile.png` });
  const was = await at(); await swipe(x, y, -150);
  await expect.poll(at).not.toBe(was); expect(await top()).toBe(0);
  // Vertical swipes on the heading, the utility buttons and the header all still scroll the page.
  for (const sel of ['#underground-title', '.lp-ug__legend']) {
    const h = (await page.locator(sel).boundingBox())!;
    expect(h.y + h.height).toBeLessThanOrEqual(page.viewportSize()!.height); // in reach without scrolling first
    await swipe(x, h.y + h.height / 2, -150);
    await expect.poll(top).toBeGreaterThan(50);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await expect.poll(top).toBe(0);
  }
});
