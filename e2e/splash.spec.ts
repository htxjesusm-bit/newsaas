import { expect, test } from '@playwright/test';

const slowApp = (page: import('@playwright/test').Page) =>
  page.route('**/src/main.tsx', async (r) => { await new Promise((x) => setTimeout(x, 2000)); await r.continue(); });

test('loading screen: isolated symbol, centered, with a progress bar, then gone @mobile', async ({ page }, info) => {
  await slowApp(page);
  await page.goto('/', { waitUntil: 'commit' });
  const logo = page.locator('.splash__logo');
  await expect(logo.locator('img')).toHaveAttribute('src', '/logo-symbol.svg');
  await expect.poll(() => logo.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  const b = (await logo.boundingBox())!, v = page.viewportSize()!;
  expect(Math.abs(b.x + b.width / 2 - v.width / 2)).toBeLessThan(1.5);
  expect(Math.abs(b.y + b.height / 2 - v.height / 2)).toBeLessThan(1.5);
  await page.waitForTimeout(500);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/splash-${info.project.name}.png` });
  await expect(page.locator('#splash')).toBeHidden({ timeout: 20_000 });
});

test('loading screen: static with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await slowApp(page);
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('.splash__logo img')).toBeVisible();
  await expect(page.locator('.splash__bar').first()).toBeHidden();
  await expect(page.locator('#splash')).toBeHidden({ timeout: 20_000 });
});

test('loading screen: gives way to an error message when a page cannot load', async ({ page }) => {
  await page.route('**/src/ProtectedApp.tsx*', (r) => r.abort());
  await page.goto('/projects');
  await expect(page.getByRole('heading', { name: 'This page did not load' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#splash')).toBeHidden();
});
