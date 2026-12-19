import { expect, test } from '@playwright/test';
import { neighborhoodReport, COUNTY_ROWS } from '../api/_lib/neighborhoods';

/** The neighborhood inventory on the admin page, answered by the same code and counts as in production. */
test('neighborhoods: nation, state, county, area; filters; an area opens on the map', async ({ page }) => {
  test.setTimeout(90_000);
  await page.route('**/api/gis/public', async (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'ops_me') return r.fulfill({ json: { admin: true } });
    if (b.action === 'ops_neighborhoods') return r.fulfill({ json: await neighborhoodReport({ state: b.state || undefined, county: b.county || undefined, status: b.status || undefined, kind: b.kind || undefined, page: b.page }, null) });
    return r.fulfill({ status: 503, json: { error: 'Not set up in this test.' } });
  });
  const total = COUNTY_ROWS.reduce((s, r) => s + r[3], 0), county = COUNTY_ROWS.filter((r) => r[1] === 'AL').sort((a, b) => b[3] - a[3])[0];
  await page.goto('/data-ops');
  await page.getByRole('tab', { name: 'Neighborhoods' }).click();
  await expect(page.getByLabel('Neighborhood totals').getByText(total.toLocaleString('en-US'), { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('table', { name: 'Areas by utility' }).getByRole('row')).toHaveCount(7);
  await expect(page.getByRole('table', { name: 'States' }).getByRole('row')).toHaveCount(new Set(COUNTY_ROWS.map((r) => r[1])).size + 1);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/hoods.png` });
  await page.getByRole('button', { name: 'AL', exact: true }).click();
  await page.getByRole('button', { name: county[2], exact: true }).click();
  await expect(page.getByRole('heading', { name: `${county[3].toLocaleString('en-US')} areas` })).toBeVisible({ timeout: 20_000 });
  if (county[3] > 100) { await page.getByRole('button', { name: 'Next' }).click(); await expect(page.getByText('Page 2 of')).toBeVisible(); }
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/hoods-county.png` });
  await page.getByLabel('Missing utility').selectOption('gas');
  const link = page.getByRole('table', { name: 'Areas', exact: true }).getByRole('link').first(), at = (await link.getAttribute('href'))!.split('at=')[1].split(',').map(Number);
  await link.click();
  await page.waitForFunction(() => !!(window as unknown as { __ractifyMap?: unknown }).__ractifyMap, undefined, { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => { const c = (window as unknown as { __ractifyMap: { getCenter: () => { lat: number; lng: number } } }).__ractifyMap.getCenter(); return [c.lat, c.lng]; }).then((c) => Math.hypot(c[0] - at[0], c[1] - at[1])), { timeout: 20_000 }).toBeLessThan(0.002);
});
