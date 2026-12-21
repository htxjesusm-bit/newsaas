import { expect, test, type Page } from '@playwright/test';

/**
 * Navigation in the map-focused app (2026-12-21): the map is home, and the only other section is Ractify AI.
 * Section row and page menu, breadcrumbs, search to any page, the account menu, unknown addresses,
 * refresh/back/forward, the tablet menu and the phone tab bar. Local test workspace (empty, in memory).
 */
test.use({ actionTimeout: 10_000 });
const main = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const crumbs = (page: Page) => page.getByRole('navigation', { name: 'Breadcrumb' });

test('the map is home; section row, page menu, breadcrumbs, back and forward', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page).toHaveURL('/mapping', { timeout: 15_000 });
  await expect(main(page).getByRole('link', { name: 'Map', exact: true })).toHaveClass(/is-active/);
  await expect(page.getByRole('navigation', { name: 'Primary' })).toHaveCount(0); // no left sidebar
  for (const gone of ['Dashboard', 'Projects', 'Fiber Networks', 'Field Operations', 'Materials', 'AI & Automation']) await expect(main(page).getByRole('link', { name: gone, exact: true })).toHaveCount(0);

  await main(page).getByRole('link', { name: 'Ractify AI', exact: true }).click();
  await expect(page).toHaveURL('/ai');
  await expect(main(page).getByRole('link', { name: 'Ractify AI', exact: true })).toHaveClass(/is-active/);
  await expect(page.locator('main h1').first()).toContainText('Ractify AI');

  // The section's page menu, by keyboard: Enter opens it, Escape returns focus, Enter on an item navigates.
  const btn = main(page).getByRole('button', { name: 'Ractify AI pages' });
  await btn.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('dialog', { name: 'Ractify AI pages' });
  await expect(menu.getByRole('link')).toHaveCount(2);
  await expect(menu.getByRole('link').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(btn).toBeFocused();
  await btn.click();
  await menu.getByRole('link', { name: /AI Setup/ }).click();
  await expect(page).toHaveURL('/ai/setup');
  await expect(menu).toHaveCount(0);
  await expect(crumbs(page)).toHaveText(/Map.*Ractify AI.*AI Setup/);

  await crumbs(page).getByRole('link', { name: 'Ractify AI' }).click();
  await expect(page).toHaveURL('/ai');
  await page.goBack(); await expect(page).toHaveURL('/ai/setup');
  await page.goForward(); await expect(page).toHaveURL('/ai');
  await crumbs(page).getByRole('link', { name: 'Map' }).click();
  await expect(page).toHaveURL('/mapping');
});

test('deep links load directly and survive a refresh; unknown addresses say so', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ai/setup');
  const tab = page.getByRole('link', { name: 'AI Setup', exact: true }).and(page.locator('.fb-tabs__link'));
  await expect(tab).toHaveClass(/is-active/, { timeout: 15_000 });
  await page.reload();
  await expect(tab).toHaveClass(/is-active/, { timeout: 15_000 });
  await expect(page).toHaveURL('/ai/setup');
  await page.goto('/mapping/no-such-page');
  await expect(page.getByRole('heading', { name: 'There is no page at this address' })).toBeVisible({ timeout: 15_000 });
});

test('search goes to any page; account menu', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ai');
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Control+k');
  const search = page.getByRole('dialog', { name: 'Search' });
  await search.getByRole('textbox', { name: 'Search' }).fill('ai setup');
  await expect(search.getByRole('option', { name: /Ractify AI: AI setup/i })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/ai/setup');

  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('dialog', { name: 'Account' }).getByRole('link', { name: 'Billing' }).click();
  await expect(page).toHaveURL('/billing');
  await expect(page.getByRole('dialog', { name: 'Account' })).toHaveCount(0);
  await expect(crumbs(page)).toHaveText(/Map.*Billing/);
});

test('tablet: the section row becomes a menu with every section and page', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto('/ai/setup');
  await expect(main(page)).toBeHidden();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const drawer = page.getByRole('dialog', { name: 'Navigation' });
  await expect(drawer.getByRole('link', { name: 'AI Setup' })).toHaveClass(/is-active/); // current section open
  await drawer.getByRole('link', { name: 'Map', exact: true }).click();
  await expect(page).toHaveURL('/mapping');
  await expect(drawer).toHaveCount(0);
});

test('phone: bottom tab bar on Ractify AI, and the map has its own bar; nothing overflows @mobile', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone layout only');
  await page.goto('/ai');
  const tabs = page.getByRole('navigation', { name: 'Quick' });
  await expect(tabs.getByRole('link', { name: 'AI' })).toHaveClass(/is-active/, { timeout: 15_000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await tabs.getByRole('link', { name: 'Map' }).click();
  await expect(page).toHaveURL('/mapping');
  await expect(page.getByRole('navigation', { name: 'Quick' })).toHaveCount(0);
});
