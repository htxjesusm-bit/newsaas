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
  await expect(demo).toContainText('Not real utility records');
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
