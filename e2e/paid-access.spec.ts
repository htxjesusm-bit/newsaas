import { expect, test } from '@playwright/test';

test('plan selection carries pricing and billing period into authentication @mobile', async ({ page }) => {
  await page.route('**/api/billing/plans**', (r) => r.fulfill({ json: { prices: {}, missing: [], stripeConfigured: false } }));
  await page.goto('http://localhost:5175/pricing');
  await expect(page.locator('.lp-price__amt strong')).toHaveText(['$150', '$300', '$600']);
  await page.getByRole('radio', { name: 'Monthly' }).press('ArrowRight');
  await expect(page.getByRole('radio', { name: /Annual/ })).toBeChecked();
  await page.getByRole('link', { name: 'Choose Professional' }).click();
  await expect(page.getByRole('heading', { name: 'Create your Ractify account' })).toBeVisible();
  await expect(page.locator('.lp-auth__plan')).toContainText('Professional · Annual');
  await expect(page.getByRole('link', { name: 'Change plan' })).toHaveAttribute('href', '/pricing');
  const next = '/billing?plan=professional&interval=year';
  expect(new URL(page.url()).searchParams.get('next')).toBe(next);
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page.locator('.lp-auth__plan')).toContainText('Professional · Annual');
  expect(new URL(page.url()).searchParams.get('next')).toBe(next);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('unpaid workspace cannot open the map via a direct URL or a success parameter', async ({ page }) => {
  await page.route('**/api/billing/status**', (r) => r.fulfill({ json: { hasAccess: false, canManage: true, subscription: null } }));
  await page.goto('/mapping?checkout=success');
  await expect(page.getByRole('heading', { name: 'Activate Ractify' })).toBeVisible();
  await expect(page.locator('.gisx')).toHaveCount(0);
  await page.getByRole('link', { name: 'Choose your Ractify plan' }).click();
  await expect(page).toHaveURL(/\/billing$/);
});

test('paid workspace can create and select a project on the map', async ({ page }) => {
  await page.route('**/api/billing/status**', (r) => r.fulfill({ json: { hasAccess: true, canManage: true, subscription: { status: 'active' } } }));
  await page.goto('/mapping');
  await page.getByRole('link', { name: 'Create project' }).click();
  await page.getByLabel('Project name *').fill('Fiber Route');
  await page.getByLabel('Customer *').fill('Contractor');
  await page.getByLabel('Street address *').fill('100 Main St');
  await page.getByLabel('City, State *').fill('Austin, TX');
  await page.getByLabel('Project manager *').selectOption({ index: 1 });
  await page.getByLabel('Start date *').fill('2027-01-01');
  await page.getByLabel('End date *').fill('2027-01-10');
  await page.getByRole('button', { name: 'Save project' }).click();
  await expect(page).toHaveURL(/\/mapping\?project=/);
  await expect(page.locator('#gproj option:checked')).toHaveText('Fiber Route');
});
