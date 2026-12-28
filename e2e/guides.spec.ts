import { expect, test } from '@playwright/test';

test('guides: own title, tables, questions and links between them @mobile', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/home');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Utility maps' }).click();
  await expect(page).toHaveURL(/\/utility-maps$/);
  await expect(page).toHaveTitle('Underground Utility Maps for Construction | Ractify');
  await expect(page.locator('h1')).toHaveText('Underground utility maps for construction');
  await expect(page.getByRole('row', { name: /^Water Blue/ })).toBeVisible();
  for (const [name, h1] of [['Gas line maps', 'Gas line maps and how deep gas lines must be'], ['811 rules by state', '811 rules by state for contractors']] as const) {
    await page.locator('.guide__more').getByRole('link', { name }).click();
    await expect(page.locator('h1')).toHaveText(h1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), name).toBeLessThanOrEqual(1);
    if (process.env.SHOTS) { if (name.startsWith('811')) await page.locator('#tx').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/${name.split(' ')[0]}-${info.project.name}.png` }); }
  }
  await expect(page.locator('#tx')).toContainText('800-344-8377');
  await expect(page.locator('#states ~ div tbody tr')).toHaveCount(51);
  // Leaving a guide gives the shared tab title back.
  await page.getByRole('contentinfo').getByRole('link', { name: 'FAQ' }).click();
  await expect(page).toHaveTitle('Ractify | Artificial Maps');
  expect(errors).toEqual([]);
});
