import { expect, test } from '@playwright/test';

test('full Ractify logo loads on public pages and sign-in @mobile', async ({ page }) => {
  for (const path of ['/pricing', '/signin']) {
    await page.goto('http://localhost:5175' + path);
    const logos = page.locator('.lp-brand .brand__wordmark');
    await expect(logos).toHaveCount(path === '/pricing' ? 2 : 1);
    for (const logo of await logos.all()) {
      await expect(logo).toBeVisible();
      await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(2172);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
