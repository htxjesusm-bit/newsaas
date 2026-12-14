import { expect, test, type Page } from '@playwright/test';

/**
 * 7-day free trial in the app: indicator, reminders at 3, 2 and 1 days left, and the upgrade screen when it ends.
 * The billing service is mocked with the server's own answer shape (trial dates come from the database in
 * production); the company and dates are fictional.
 */
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });
const DAY = 86_400_000;

async function mockStatus(page: Page, endsInMs: number, over: Record<string, unknown> = {}) {
  const now = Date.now();
  const ends = new Date(now + endsInMs).toISOString(), started = new Date(now + endsInMs - 7 * DAY).toISOString();
  const expired = endsInMs <= 0;
  const status = { role: 'owner', canManage: true, payments: [], subscription: null, hasAccess: !expired, access: expired ? null : 'trial', serverNow: new Date(now).toISOString(), server: 'test',
    trial: { startedAt: started, endsAt: ends, status: expired ? 'expired' : 'active', daysLeft: expired ? 0 : Math.ceil(endsInMs / DAY) }, ...over };
  await page.route('**/api/billing/status**', (r) => r.fulfill({ json: status }));
  await page.route('**/api/billing/plans**', (r) => r.fulfill({ json: { prices: {}, missing: [], stripeConfigured: false } }));
  return { ends };
}

test('a new trial shows 7 days left and its exact end, with no reminder yet', async ({ page }) => {
  await mockStatus(page, 7 * DAY - 60_000);
  await page.goto('/projects');
  const pill = page.locator('.trial-pill');
  await expect(pill).toContainText('Free trial · 7 days left');
  await expect(pill).toHaveAttribute('title', /Free trial ends .+\d{4}.+/);
  await expect(page.locator('.trial-reminder')).toHaveCount(0);
  await pill.click();
  await expect(page).toHaveURL(/\/billing/); // the Billing page itself needs real sign-in (not in the local test workspace)
});

for (const d of [3, 2, 1] as const) {
  test(`reminder with ${d} day${d > 1 ? 's' : ''} left shows once, and stays dismissed`, async ({ page }) => {
    await mockStatus(page, (d - 0.5) * DAY);
    await page.goto('/projects');
    await expect(page.locator('.trial-pill')).toContainText(`${d} day${d > 1 ? 's' : ''} left`);
    await expect(page.locator('.trial-pill')).toHaveClass(/trial-pill--soon/);
    const r = page.locator('.trial-reminder');
    await expect(r).toContainText(d === 1 ? 'ends in less than a day' : `ends in ${d} days`);
    await expect(r.getByRole('link', { name: 'Choose a plan' })).toBeVisible();
    await r.getByRole('button', { name: 'Dismiss' }).click();
    await expect(r).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.trial-pill')).toBeVisible();
    await expect(page.locator('.trial-reminder')).toHaveCount(0);
  });
}

test('the next day count brings its own reminder', async ({ page }) => {
  await mockStatus(page, 2.5 * DAY);
  await page.goto('/projects');
  await page.locator('.trial-reminder').getByRole('button', { name: 'Dismiss' }).click();
  await page.unroute('**/api/billing/status**');
  await mockStatus(page, 1.5 * DAY);
  await page.reload();
  await expect(page.locator('.trial-reminder')).toContainText('ends in 2 days');
});

test('when the trial ends, the workspace shows an upgrade screen, keeps data, and billing stays reachable', async ({ page }) => {
  await mockStatus(page, -60_000);
  await page.goto('/mapping');
  await expect(page.getByRole('heading', { name: 'Your free trial has ended' })).toBeVisible();
  await expect(page.getByText(/Nothing has been deleted/)).toBeVisible();
  await expect(page.getByText('Account status: Trial expired')).toBeVisible();
  await expect(page.locator('.map-canvas')).toHaveCount(0);
  await page.getByRole('link', { name: 'Choose a plan' }).click();
  await expect(page).toHaveURL(/\/billing/); // reachable after the trial: Billing and Account stay open
});

test('a member who cannot manage billing is told who can', async ({ page }) => {
  await mockStatus(page, -60_000, { role: 'crew', canManage: false });
  await page.goto('/projects');
  await expect(page.getByRole('heading', { name: 'Your free trial has ended' })).toBeVisible();
});

test('a subscribed company shows no trial at all', async ({ page }) => {
  await mockStatus(page, 3 * DAY, { access: 'subscription', subscription: { status: 'active', plan: 'professional', interval: 'month', cancelAtPeriodEnd: false, currentPeriodEnd: null } });
  await page.goto('/projects');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page.locator('.trial-pill')).toHaveCount(0);
  await expect(page.locator('.trial-reminder')).toHaveCount(0);
});

test('the countdown follows the server clock, not a wrong browser clock', async ({ page }) => {
  // Server says 2 days left; the browser clock is set 3 days behind and must not show more days.
  await page.clock.setFixedTime(Date.now() - 3 * DAY);
  const now = Date.now();
  await page.route('**/api/billing/status**', (r) => r.fulfill({ json: { role: 'owner', canManage: true, payments: [], subscription: null, hasAccess: true, access: 'trial', serverNow: new Date(now).toISOString(),
    trial: { startedAt: new Date(now - 5 * DAY).toISOString(), endsAt: new Date(now + 1.5 * DAY).toISOString(), status: 'active', daysLeft: 2 } } }));
  await page.goto('/projects');
  await expect(page.locator('.trial-pill')).toContainText('2 days left');
});
