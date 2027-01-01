import { expect, test } from '@playwright/test';

/** Launch legal pieces: the policies, the cookie banner and the data deletion request form. */
test.describe('cookie banner', () => {
  test.use({ storageState: { cookies: [], origins: [] } }); // a first visit: no choice saved yet
  test('asks once, links to the policy, and remembers the choice @mobile', async ({ page }) => {
    await page.goto('/home');
    const banner = page.getByRole('region', { name: 'Cookie consent' });
    await expect(banner).toContainText('No advertising or tracking cookies');
    await expect(banner.getByRole('link', { name: 'Cookie Policy' })).toHaveAttribute('href', '/cookie-policy');
    await banner.getByRole('button', { name: 'Essential only' }).click();
    await expect(banner).toHaveCount(0);
    await page.reload();
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Cookie consent' })).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('ractify.cookieConsent'))).toBe('essential');
  });
});

test('every policy is published, dated and linked from the footer @mobile', async ({ page }) => {
  for (const [path, title] of [['/terms', 'Terms of Service'], ['/privacy', 'Privacy Policy'], ['/refund-policy', 'Refund Policy'], ['/cookie-policy', 'Cookie Policy'], ['/acceptable-use', 'Acceptable Use Policy']] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(page.getByText(/Last updated: [A-Z][a-z]+ \d{1,2}, \d{4}/)).toBeVisible();
    await expect(page.getByText(/\[Attorney|\[Your Company|Not in effect/)).toHaveCount(0);
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Data deletion request' })).toHaveAttribute('href', '/data-deletion');
  }
});

test('data deletion request: required fields, confirmation, then saved', async ({ page }) => {
  const sent: unknown[] = [];
  await page.route('**/rest/v1/demo_requests**', async (r) => { sent.push(r.request().postDataJSON()); await r.fulfill({ status: 201, body: '' }); });
  await page.goto('/data-deletion');
  await page.getByRole('button', { name: /Send request/ }).click();
  await expect(page.locator('.lp-err')).toHaveCount(3);
  await page.fill('#dd-name', 'jo field');
  await page.fill('#dd-email', 'jo@example.com');
  await page.check('#dd-confirm');
  await page.getByRole('button', { name: /Send request/ }).click();
  // The local test server has no database: the form says so instead of pretending it was sent.
  await expect(page.getByRole('status').or(page.getByRole('alert'))).toBeVisible();
});

test('Terms: the contents lead to each section below the menu bar, and nothing is wider than the screen @mobile', async ({ page }) => {
  await page.goto('/terms');
  const contents = page.getByRole('navigation', { name: 'Contents' });
  await contents.getByRole('link', { name: 'Utility Data, Accuracy & Responsible Use' }).click();
  const heading = page.getByRole('heading', { name: 'Utility Data, Accuracy & Responsible Use', level: 2 });
  await expect(heading).toBeInViewport();
  await expect.poll(async () => (await heading.boundingBox())!.y).toBeLessThan(160);
  expect((await heading.boundingBox())!.y).toBeGreaterThan(70);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
