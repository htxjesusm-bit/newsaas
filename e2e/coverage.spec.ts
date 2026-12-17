import { expect, test } from '@playwright/test';
import { coverageReport } from '../api/_lib/usCoverage';

/** The coverage report on the admin page, answered by the same code and counts as in production. */
test('coverage by state, then by county and city, with what is missing', async ({ page }) => {
  test.setTimeout(90_000);
  await page.route('**/api/gis/public', async (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'ops_me') return r.fulfill({ json: { admin: true } });
    if (b.action === 'ops_coverage') return r.fulfill({ json: await coverageReport(b.state || undefined) });
    return r.fulfill({ status: 503, json: { error: 'Not set up in this test.' } });
  });
  await page.goto('/data-ops');
  await page.getByRole('tab', { name: 'Coverage' }).click();
  await expect(page.getByText(/does not mean nothing is buried there/)).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('Filter states').fill('Texas');
  await page.getByRole('button', { name: 'Texas' }).click();
  await expect(page.getByRole('row', { name: /^Harris County/ })).toContainText('City of Houston');
  await page.getByLabel('Areas').selectOption('places');
  await expect(page.getByRole('row', { name: /^Houston city/ })).toContainText('Water, sewer and storm mains');
  await page.getByLabel('Coverage', { exact: true }).selectOption('none');
  await expect(page.getByRole('row').nth(1)).toContainText('No public records found');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/coverage.png` });
});
