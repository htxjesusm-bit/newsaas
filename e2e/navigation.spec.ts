import { expect, test, type Page } from '@playwright/test';

/**
 * Navigation: the section row and its page menus, breadcrumbs, a project's related pages, search to any page,
 * the account menu, dashboard figures, unknown addresses, refresh/back/forward, and the phone tab bar and menu.
 * Local test workspace (empty, in memory): records are created in the browser and never reloaded.
 */
test.use({ actionTimeout: 10_000 });
const main = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const crumbs = (page: Page) => page.getByRole('navigation', { name: 'Breadcrumb' });

async function createProject(page: Page, name: string) {
  await page.goto('/projects/new');
  await page.getByLabel('Project name *').fill(name);
  const customer = page.getByLabel('Customer *');
  if (await customer.evaluate((el) => el.tagName === 'SELECT')) await customer.selectOption({ index: 1 }); else await customer.fill('Test Customer');
  await page.getByLabel('Street address *').fill('100 Main St');
  await page.getByLabel('City, State *').fill('Katy, TX');
  const pm = page.getByLabel('Project manager *');
  if (await pm.locator('option').count() > 1) await pm.selectOption({ index: 1 });
  await page.getByLabel('Start date *').fill('2027-01-04');
  await page.getByLabel('End date *').fill('2027-03-01');
  await page.getByRole('button', { name: /create project/i }).click();
  await expect(page.locator('main h1').first()).toHaveText(new RegExp(name));
}

test('section row, page menus by mouse and keyboard, breadcrumbs, back and forward', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Get started' })).toBeVisible({ timeout: 15_000 });
  await expect(main(page).getByRole('link', { name: 'Dashboard' })).toHaveClass(/is-active/);
  await expect(page.getByRole('navigation', { name: 'Primary' })).toHaveCount(0); // no left sidebar

  // Every section is one click away and becomes the active one.
  for (const [label, url, h1] of [['Projects', '/projects', 'Projects'], ['Fiber Networks', '/fiber', 'Fiber Networks'], ['Materials', '/resources', 'Materials'], ['Mapping & GIS', '/mapping', '']] as const) {
    await main(page).getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(main(page).getByRole('link', { name: label, exact: true })).toHaveClass(/is-active/);
    if (h1) await expect(page.locator('main h1').first()).toContainText(h1);
  }
  // Removed sections are not in the navigation.
  for (const gone of ['Finance', 'Quality & Safety', 'People & Equipment']) await expect(main(page).getByRole('link', { name: gone, exact: true })).toHaveCount(0);

  // A section's page menu: mouse.
  await main(page).getByRole('button', { name: 'Field Operations pages' }).click();
  const menu = page.getByRole('dialog', { name: 'Field Operations pages' });
  await expect(menu.getByRole('link')).toHaveCount(9);
  await menu.getByRole('link', { name: /Daily Reports/ }).click();
  await expect(page).toHaveURL('/operations/reports');
  await expect(menu).toHaveCount(0); // closes after choosing
  await expect(page.getByRole('navigation', { name: 'Field operations sections' }).getByRole('link', { name: 'Daily Reports' })).toHaveClass(/is-active/);
  await expect(crumbs(page)).toHaveText(/Dashboard.*Field Operations.*Daily Reports/);

  // Keyboard: open, arrow down, Escape returns focus to the button; Enter on an item navigates.
  const btn = main(page).getByRole('button', { name: 'Fiber Networks pages' });
  await btn.focus();
  await page.keyboard.press('Enter');
  const fin = page.getByRole('dialog', { name: 'Fiber Networks pages' });
  await expect(fin.getByRole('link').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(fin).toHaveCount(0);
  await expect(btn).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  await expect(fin.getByRole('link', { name: /Route Tracing/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/fiber/trace');

  // Breadcrumbs lead back up; browser back and forward follow.
  await crumbs(page).getByRole('link', { name: 'Fiber Networks' }).click();
  await expect(page).toHaveURL('/fiber');
  await page.goBack(); await expect(page).toHaveURL('/fiber/trace');
  await page.goBack(); await expect(page).toHaveURL('/operations/reports');
  await page.goForward(); await expect(page).toHaveURL('/fiber/trace');
  await crumbs(page).getByRole('link', { name: 'Dashboard' }).click();
  await expect(page).toHaveURL('/');
});

test('deep links load directly and survive a refresh; unknown addresses say so', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [url, tab] of [['/resources/requests', 'Requests'], ['/fiber/capacity', 'Capacity'], ['/ai/setup', 'AI Assistant Setup'], ['/fiber/testing', 'Testing']] as const) {
    await page.goto(url);
    await expect(page.getByRole('link', { name: tab, exact: true }).and(page.locator('.fb-tabs__link'))).toHaveClass(/is-active/, { timeout: 15_000 });
    await page.reload();
    await expect(page.getByRole('link', { name: tab, exact: true }).and(page.locator('.fb-tabs__link'))).toHaveClass(/is-active/, { timeout: 15_000 });
    await expect(page).toHaveURL(url);
  }
  await page.goto('/operations/no-such-page');
  await expect(page.getByRole('heading', { name: 'There is no page at this address' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('link', { name: /Work orders/ }).first().click();
  await expect(page).toHaveURL('/operations/work-orders');
});

test('dashboard figures, a project and its related pages, search to any page, account menu', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, 'Nav Test Ring');
  // The breadcrumb names the project; related pages open filtered to it.
  await expect(crumbs(page)).toHaveText(/Dashboard.*Projects.*Nav Test Ring/);
  const related = page.getByRole('navigation', { name: 'Also for this project' });
  const id = page.url().split('/projects/')[1].split('/')[0];
  await related.getByRole('link', { name: 'Work orders' }).click();
  await expect(page).toHaveURL(`/operations/work-orders?project=${id}`);
  await page.goBack();
  await related.getByRole('link', { name: 'Daily reports' }).click();
  await expect(page).toHaveURL(`/operations/reports?project=${id}`);
  await page.goBack();
  await expect(related.getByRole('link', { name: 'Budget' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Tasks' }).click();
  await expect(page).toHaveURL(`/projects/${id}/tasks`);
  await expect(crumbs(page)).toHaveText(/Nav Test Ring/);

  // Dashboard figures open the page behind the number.
  await main(page).getByRole('link', { name: 'Dashboard' }).click();
  await page.getByRole('link', { name: /^Active projects: 1/ }).click();
  await expect(page).toHaveURL('/projects');
  await page.goBack();
  await page.getByRole('link', { name: 'All projects →' }).click();
  await expect(page).toHaveURL('/projects');

  // Search finds pages, not only records.
  await page.keyboard.press('Control+k');
  const search = page.getByRole('dialog', { name: 'Search' });
  await search.getByRole('textbox', { name: 'Search' }).fill('route tracing');
  await expect(search.getByRole('option', { name: /Fiber Networks: Route tracing/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/fiber/trace');
  await page.keyboard.press('Control+k');
  await search.getByRole('textbox', { name: 'Search' }).fill('nav test ring');
  await search.getByRole('option', { name: /Nav Test Ring/ }).click();
  await expect(page).toHaveURL(`/projects/${id}`);

  // Account menu: settings and billing (moved from the old sidebar).
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('dialog', { name: 'Account' }).getByRole('link', { name: 'Billing' }).click();
  await expect(page).toHaveURL('/billing');
  await expect(page.getByRole('dialog', { name: 'Account' })).toHaveCount(0);
  await expect(crumbs(page)).toHaveText(/Dashboard.*Billing/);
});

test('tablet: the section row becomes a menu with every section and page', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto('/resources/requests');
  await expect(main(page)).toBeHidden();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const drawer = page.getByRole('dialog', { name: 'Navigation' });
  await expect(drawer.getByRole('link', { name: 'Requests' })).toHaveClass(/is-active/); // current section open
  await drawer.getByRole('button', { name: 'Show Fiber Networks pages' }).click();
  await drawer.getByRole('link', { name: 'Route Tracing' }).click();
  await expect(page).toHaveURL('/fiber/trace');
  await expect(drawer).toHaveCount(0);
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Navigation' })).toHaveCount(0);
});

test('phone: bottom tab bar and full menu; nothing overflows @mobile', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone layout only');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Get started' })).toBeVisible({ timeout: 15_000 });
  const tabs = page.getByRole('navigation', { name: 'Quick' });
  await tabs.getByRole('link', { name: 'Projects' }).click();
  await expect(page).toHaveURL('/projects');
  await expect(tabs.getByRole('link', { name: 'Projects' })).toHaveClass(/is-active/);
  await tabs.getByRole('link', { name: 'Field' }).click();
  await expect(page).toHaveURL('/operations');
  await expect(page.getByRole('heading', { name: 'Field Operations', level: 1 })).toBeVisible(); // the new page, not the last one: a route change closes the menu
  await tabs.getByRole('button', { name: 'All sections' }).click();
  const drawer = page.getByRole('dialog', { name: 'Navigation' });
  await drawer.getByRole('link', { name: 'Materials' }).click();
  await expect(page).toHaveURL('/resources');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  // The map has its own bottom bar: the app tab bar steps aside.
  await tabs.getByRole('link', { name: 'Map' }).click();
  await expect(page).toHaveURL('/mapping');
  await expect(page.getByRole('navigation', { name: 'Quick' })).toHaveCount(0);
});
