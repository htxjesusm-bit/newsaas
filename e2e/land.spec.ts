import { expect, test } from '@playwright/test';
import { connections, gridReport } from '../api/_lib/usGrid';
import { cycleOf, gapCounties } from '../api/_lib/engine/gaps';
import { GRID } from '../api/_lib/usGrid.data';
import { emptyTotals, HOME_KINDS, NEAR, quarterOf, SERVICE } from '../api/_lib/engine/homes';
import { HOMES_SAMPLE } from '../api/_lib/homes.data';

/** Land and connection reports on the admin page, answered by the same code and counts as in production. */
test('land by state, county, square and category; publishers and what is not connected', async ({ page }) => {
  test.setTimeout(90_000);
  await page.route('**/api/gis/public', async (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'ops_me') return r.fulfill({ json: { admin: true } });
    if (b.action === 'ops_land') return r.fulfill({ json: await gridReport(b.state || undefined) });
    if (b.action === 'ops_connections') return r.fulfill({ json: await connections() });
    // A sweep that has not started yet: no county searched.
    if (b.action === 'ops_gaps') return r.fulfill({ json: { cycle: cycleOf(), counties: gapCounties(GRID as never).length, searched: 0, servicesFound: 0, queued: 0, lastAt: null, inspections: {}, layers: {}, recent: [] } });
    // Every home: the worker has not started this quarter; the committed nationwide measurement is shown.
    if (b.action === 'ops_homes') return r.fulfill({ json: { cycle: quarterOf(), squares: GRID.reduce((s, x) => s + (x[2] as number), 0), kinds: HOME_KINDS, near: NEAR, service: SERVICE, scanned: 0, withHomes: 0, lastAt: null, all: emptyTotals(), states: {}, recent: [], sample: HOMES_SAMPLE.squares ? HOMES_SAMPLE : null } });
    return r.fulfill({ status: 503, json: { error: 'Not set up in this test.' } });
  });
  await page.goto('/data-ops');
  await page.getByRole('tab', { name: 'Land' }).click();
  await expect(page.getByText('Category score').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: /^every home$/i })).toBeVisible();
  await expect(page.getByText('squares; starts at the next worker run')).toBeVisible();
  if (HOMES_SAMPLE.squares) {
    await expect(page.getByRole('cell', { name: 'No record found', exact: true })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Homes by state' }).getByRole('row')).toHaveCount(Object.keys(HOMES_SAMPLE.states).length + 1);
  }
  for (const k of ['Vaults', 'Cabinets', 'Splice closures', 'Handholes', 'Conduits and duct banks']) await expect(page.getByRole('cell', { name: k, exact: true })).toBeVisible();
  await page.getByLabel('Filter states').fill('Nevada');
  await page.getByRole('button', { name: 'Nevada' }).click();
  await expect(page.getByRole('row', { name: /^Clark County/ })).toBeVisible();
  const map = page.getByRole('img', { name: /Squares of land/ });
  await map.hover();
  await expect(page.getByText(/\d of 13/).last()).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/land.png`, fullPage: true });
  await page.getByLabel('Category on the map').selectOption({ label: 'Water' });
  await page.getByRole('tab', { name: 'Connections' }).click();
  await expect(page.getByText('Not connected, and why')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(`0 of ${gapCounties(GRID as never).length.toLocaleString('en-US')}`, { exact: true })).toBeVisible();
  await expect(page.getByText('starts at the next worker run')).toBeVisible();
});
