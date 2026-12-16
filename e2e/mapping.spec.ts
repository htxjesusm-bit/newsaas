import { expect, type Page } from '@playwright/test';
import { test } from './operator';
import { fileURLToPath } from 'node:url';

// Map workflows on the local test workspace (empty, in memory, nothing saved). Test files in e2e/fixtures are
// clearly labeled fictional data used only here.
const fixture = (n: string) => fileURLToPath(new URL(`./fixtures/${n}`, import.meta.url));
const SHOTS = process.env.MAP_SHOTS;
test.use({ actionTimeout: 10_000 });

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/tile|openstreetmap|arcgis|carto|Failed to load resource|WebGL/i.test(m.text())) errors.push(m.text()); });
  return errors;
}

async function createProject(page: Page, name: string) {
  await page.goto('/projects/new');
  await page.getByLabel('Project name *').fill(name);
  const customer = page.getByLabel('Customer *');
  if (await customer.evaluate((el) => el.tagName === 'SELECT')) await customer.selectOption({ index: 1 }); else await customer.fill('Test Customer');
  await page.getByLabel('Street address *').fill('100 Main St');
  await page.getByLabel('City, State *').fill('Houston, TX');
  const pm = page.getByLabel('Project manager *');
  if (await pm.locator('option').count() > 1) await pm.selectOption({ index: 1 });
  await page.getByLabel('Start date *').fill('2027-01-04');
  await page.getByLabel('End date *').fill('2027-03-01');
  await page.getByRole('button', { name: /create project/i }).click();
  await expect(page.locator('main h1').first()).toHaveText(new RegExp(name));
}

const railBtn = (page: Page, name: string) => page.getByRole('navigation', { name: 'Map panels' }).getByRole('button', { name, exact: false }).first();
/** Opens a map panel (the rail buttons toggle, so only click when it is not already open). */
const rail = (page: Page, name: string) => ({
  click: async () => { const b = railBtn(page, name); if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click(); },
  locator: (s: string) => railBtn(page, name).locator(s),
});
const panel = (page: Page) => page.locator('.gisx__panel');

async function openMap(page: Page) {
  await page.getByRole('navigation').getByRole('link', { name: 'Mapping & GIS' }).first().click();
  await expect(page.getByRole('heading', { name: 'Infrastructure map' })).toBeVisible();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
}

async function importFile(page: Page, file: string, layerLabel: string, source: string) {
  await rail(page, 'Import').click();
  await panel(page).locator('input[type=file]').setInputFiles(fixture(file));
  await panel(page).getByLabel('Import as').selectOption({ label: layerLabel });
  await panel(page).getByLabel('Source description *').fill(source);
  await panel(page).getByLabel('How the positions were collected *').selectOption('asbuilt');
}

test('map: imports, draws a bore, screens conflicts, captures and reviews, saves a view', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await createProject(page, 'Map Test Project');
  await openMap(page);

  // Layers panel with basemaps and grouped layers.
  await rail(page, 'Layers').click();
  await expect(panel(page).getByRole('button', { name: /Satellite/ })).toBeVisible();
  await panel(page).getByRole('button', { name: /Satellite/ }).click();
  await panel(page).getByRole('button', { name: /^Dark/ }).click();
  await expect(panel(page).getByText('Fiber routes & cable')).toBeVisible();

  // GeoJSON import: the record without geometry is listed, not dropped.
  await importFile(page, 'test-gas.geojson', 'Other utilities: Gas', 'E2E test gas records');
  await expect(panel(page).getByText(/^Not importable/).first()).toBeVisible();
  await expect(panel(page).getByText('The feature has no geometry.')).toBeVisible();
  await panel(page).getByRole('button', { name: /^Import 2 records/ }).click();
  await expect(panel(page).getByText(/Imported 2 records \(Gas 2\)/)).toBeVisible();

  // CSV import with a bad row.
  await importFile(page, 'test-handholes.csv', 'Structures: Handholes', 'E2E test handholes');
  await expect(panel(page).getByText('Missing or non-numeric coordinates.')).toBeVisible();
  await panel(page).getByRole('button', { name: /^Import 2 records/ }).click();
  await expect(panel(page).getByText(/Imported 2 records \(Handholes 2\)/)).toBeVisible();
  // Re-importing finds duplicates and imports nothing.
  await importFile(page, 'test-handholes.csv', 'Structures: Handholes', 'E2E test handholes');
  await expect(panel(page).getByRole('button', { name: /^Import 0 records/ })).toBeDisabled();

  // Search by asset ID selects it and opens its details.
  await page.getByLabel('Search the map').fill('TEST-HH-1');
  await page.locator('.gsearch__list').getByText('TEST-HH-1').first().click();
  await expect(panel(page).getByRole('heading', { name: 'TEST-HH-1' })).toBeVisible();
  await expect(panel(page).getByText('No ASCE 38-22 quality level assigned.')).toBeVisible();

  // Draw a proposed bore across the gas line (click on the map canvas).
  await rail(page, 'Draw').click();
  await panel(page).getByLabel('Type').selectOption({ label: 'Construction: Directional bore' });
  await panel(page).getByRole('button', { name: /Draw directional bore/ }).click();
  await page.getByLabel('Search the map').fill('29.76, -95.3706');
  await page.locator('.gsearch__list button').first().click();
  await page.waitForTimeout(900);
  const box = (await page.locator('.map-canvas').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.click(cx - 40, cy + 4);
  await page.mouse.click(cx + 220, cy + 4); // the map centers just west of TEST-GAS-1, so this bore crosses it
  await panel(page).getByLabel(/^Project/).selectOption({ label: 'Map Test Project' });
  await panel(page).getByLabel('Asset ID (optional)').fill('TEST-BP-1');
  await panel(page).getByRole('button', { name: 'Save proposal' }).click();
  await expect(panel(page).getByRole('heading', { name: 'TEST-BP-1' })).toBeVisible();
  await expect(panel(page).getByText('Planned', { exact: true }).first()).toBeVisible();

  // Conflicts: the bore crosses TEST-GAS-1, labeled as potential with reasons.
  await rail(page, 'Conflicts').click();
  const crossing = panel(page).getByRole('button', { name: /TEST-BP-1 crosses Gas line TEST-GAS-1/ });
  await expect(crossing).toBeVisible();
  await crossing.click();
  await expect(panel(page).getByText('The drawn lines intersect in plan view.')).toBeVisible();
  await expect(panel(page).getByText('Potential conflict only. Requires professional verification.')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/map-conflicts.png` });

  // Thresholds are adjustable.
  await panel(page).getByRole('button', { name: /Adjust distance thresholds/ }).click();
  await expect(panel(page).getByLabel('Low at or under')).toHaveValue('7.6');

  // Field capture (depth at exposure on the gas line), then review and approval.
  await rail(page, 'Capture').click();
  await panel(page).getByLabel('What are you recording?').selectOption('depth');
  await panel(page).getByLabel('About (optional)').selectOption({ label: 'TEST-GAS-1 · Test owner (fictional) gas line' });
  await panel(page).getByLabel('Depth to top *').fill('3.5');
  await panel(page).getByRole('button', { name: 'Save field record' }).click();
  await expect(panel(page).getByText(/waiting in the review queue/)).toBeVisible();
  await expect(rail(page, 'Review').locator('.gisx__badge')).toHaveText('1');
  await rail(page, 'Review').click();
  await expect(panel(page).getByText(/Adds a exposed evidence entry with depth/)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Approve' }).click();
  await expect(panel(page).getByText('Nothing waiting for review.')).toBeVisible();

  // The gas line now has exposed evidence; QL-A still needs a stated accuracy, so it cannot be assigned.
  await page.getByLabel('Search the map').fill('TEST-GAS-1');
  await page.locator('.gsearch__list').getByText('TEST-GAS-1').first().click();
  await expect(panel(page).getByText(/Physically exposed on/)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Quality level' }).click();
  await panel(page).getByRole('button', { name: 'QL-A', exact: true }).click();
  await expect(panel(page).getByText(/Cannot assign QL-A: the record is missing the horizontal accuracy/)).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Assign QL-A' })).toBeDisabled();
  await panel(page).getByRole('button', { name: 'QL-D', exact: true }).click();
  await panel(page).getByLabel('Basis for this level *').fill('Owner record received for the test');
  await panel(page).getByRole('button', { name: 'Assign QL-D' }).click();
  await expect(panel(page).locator('.gql')).toHaveText('QL-D');

  // Filters: only QL-D shows the gas line; clearing restores.
  await rail(page, 'Filters').click();
  await panel(page).getByRole('button', { name: 'QL-D', exact: true }).click();
  await expect(page.locator('.gisx__chip').filter({ hasText: /records/ })).toContainText('1 of');
  await panel(page).getByRole('button', { name: /Clear all/ }).click();

  // Saved view stored with the company.
  await rail(page, 'Views').click();
  await panel(page).getByPlaceholder('e.g. Katy bores, field view').fill('Test view');
  await panel(page).getByRole('button', { name: 'Save' }).click();
  await expect(panel(page).getByRole('button', { name: /Test view/ }).first()).toBeVisible();

  // 3D tilt toggle (no legend: each utility type has its own color).
  await page.evaluate(() => (window as unknown as { __ractifyMap: { jumpTo: (o: object) => void } }).__ractifyMap.jumpTo({ zoom: 17.6 })); // 3D is offered close up only
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(page.getByRole('button', { name: '2D', exact: true })).toBeVisible();
  await expect(page.locator('.glegend')).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/map-3d.png` });
  // Back to 2D (terrain is drawn in software in the test browser, which slows every later step); see map-3d.spec.ts.
  await page.getByRole('button', { name: '2D', exact: true }).evaluate((b: HTMLButtonElement) => b.click());
  await expect(page.getByRole('button', { name: '3D', exact: true })).toBeVisible();

  // Delete asks for confirmation.
  await page.getByLabel('Search the map').fill('TEST-HH-2');
  await page.locator('.gsearch__list').getByText('TEST-HH-2').first().click();
  await panel(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(panel(page).getByText(/This cannot be undone/)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Delete record' }).click();
  await expect(page.getByText('Record deleted.')).toBeVisible();

  expect(errors).toEqual([]);
});

test('map works on a phone: bottom bar, sheet panel and capture @mobile', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/mapping');
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await rail(page, 'Capture').click();
  await expect(panel(page).getByLabel('What are you recording?')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/map-mobile.png` });
  expect(errors).toEqual([]);
});

test('map: right-click menu and coordinate search', async ({ page }) => {
  await page.goto('/mapping');
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  const box = (await page.locator('.map-canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Copy coordinates' })).toBeVisible();
  await page.getByRole('menuitem', { name: /Field record here/ }).click();
  await expect(panel(page).getByLabel('What are you recording?')).toBeVisible();
  await page.getByLabel('Search the map').fill('N29.76 W95.37');
  await expect(page.locator('.gsearch__list')).toContainText('29.760000, -95.370000');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/map-empty.png` });
});

test('a saved field record can be removed after confirming which one, and the map opens with public records automatically', async ({ page }) => {
  test.setTimeout(90_000);
  const tiles: string[] = [];
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { sources: [{ id: 'tc', provider: 'Test City (fictional)', name: 'Test City water (fictional)', homepage: 'https://example.invalid', class: 'official_record', confidence: 'recorded', contents: 'Water mains', coverageLabel: 'Test City', geometry: 'Lines', license: 'Test', attribution: 'Test', updated: '2025', crs: 'WGS 84', accuracy: 'Not stated', limitations: 'Reference only.', access: 'Public', layers: [{ id: 'tc-main', title: 'Water mains', layer: 'water', noun: 'Water main', geometry: 'line', adapter: 'arcgis', url: 'https://example.invalid/0', tileZoom: 16, minZoom: 15.5, coverage: [-96, 29, -95, 30] }] }], unconnected: [] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'tile') { tiles.push(`${b.z}/${b.x}/${b.y}`); return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results: { 'tc-main': { truncated: false, fetchedAt: '2026-12-13T10:00:00Z', records: [] } } } }); }
    return r.fulfill({ status: 400, json: {} });
  });
  await page.goto('/');
  await openMap(page);
  // With no saved view the map opens on the whole United States and downloads no street-level records for it.
  const z = await page.evaluate(() => (window as unknown as { __ractifyMap: { getZoom: () => number } }).__ractifyMap.getZoom());
  expect(z).toBeLessThan(6);
  await page.waitForTimeout(1500);
  expect(tiles).toEqual([]);
  // Going to a street requests the records there by itself.
  await page.evaluate(() => (window as unknown as { __ractifyMap: { jumpTo: (o: object) => void } }).__ractifyMap.jumpTo({ center: [-95.3677, 29.7589], zoom: 16.2 }));
  await expect.poll(() => tiles.length, { timeout: 15_000 }).toBeGreaterThan(0);

  await rail(page, 'Capture').click();
  await panel(page).getByLabel('What are you recording?').selectOption('note');
  await panel(page).getByLabel('Observation *').fill('Test observation A (fictional)');
  await panel(page).getByRole('button', { name: 'Save field record' }).click();
  await panel(page).getByLabel('What are you recording?').selectOption('note');
  await panel(page).getByLabel('Observation *').fill('Test observation B (fictional)');
  await panel(page).getByRole('button', { name: 'Save field record' }).click();
  await expect(rail(page, 'Review').locator('.gisx__badge')).toHaveText('2');

  const recent = panel(page).locator('li', { hasText: 'Test observation A (fictional)' });
  await recent.getByRole('button', { name: /^Remove Written observation/ }).click();
  const dialog = panel(page).getByRole('alertdialog', { name: 'Confirm removal' });
  await expect(dialog).toContainText('Remove this field record?');
  await expect(dialog).toContainText('Test observation A (fictional)');
  await dialog.getByRole('button', { name: 'Keep' }).click(); // nothing removed by accident
  await expect(panel(page).getByText('Test observation A (fictional)')).toBeVisible();
  await recent.getByRole('button', { name: /^Remove Written observation/ }).click();
  await dialog.getByRole('button', { name: 'Remove field record' }).click();
  await expect(page.locator('.gisx__toast')).toHaveText('Field record removed.');
  await expect(panel(page).getByText('Test observation A (fictional)')).toHaveCount(0);
  await expect(panel(page).getByText('Test observation B (fictional)')).toBeVisible(); // only the chosen one
  await expect(rail(page, 'Review').locator('.gisx__badge')).toHaveText('1');
});

test('map: placed pins stay when zooming out (grouped), and come back one by one when zooming in', async ({ page }) => {
  test.setTimeout(120_000);
  await createProject(page, 'Pins Project');
  await openMap(page);
  await rail(page, 'Import').click();
  await panel(page).locator('input[type=file]').setInputFiles(fixture('test-hydrants.geojson'));
  await panel(page).getByRole('button', { name: /from a field/i }).click();
  await panel(page).getByLabel('Type field').selectOption('feature_type');
  await panel(page).getByLabel('Import "hydrant" as').selectOption('water');
  await panel(page).getByLabel('Source description *').fill('E2E test hydrants');
  await panel(page).getByLabel('How the positions were collected *').selectOption('asbuilt');
  await panel(page).getByRole('button', { name: /^Import 3 records/ }).click();
  await expect(panel(page).getByText(/Imported 3 records/)).toBeVisible();

  /** Pins drawn now: single ones plus the number inside each cluster. */
  type Q = { jumpTo: (o: object) => void; queryRenderedFeatures: (o: object) => { properties: { point_count?: number; cluster_id?: number; id?: string } }[] };
  const pins = () => page.evaluate(() => { const m = (window as unknown as { __ractifyMap: Q }).__ractifyMap; const seen = new Set<string>(); let n = 0; for (const f of m.queryRenderedFeatures({ layers: ['pins', 'clusters'] })) { const k = String(f.properties.cluster_id ?? f.properties.id); if (!seen.has(k)) { seen.add(k); n += f.properties.point_count ?? 1; } } return { n, marks: seen.size }; });
  const go = (zoom: number) => page.evaluate((zoom) => (window as unknown as { __ractifyMap: Q }).__ractifyMap.jumpTo({ center: [-95.369, 29.7606], zoom }), zoom);
  await go(18); await expect.poll(pins).toEqual({ n: 3, marks: 3 });
  for (const z of [15, 10, 5]) { await go(z); await expect.poll(async () => (await pins()).n, { message: `zoom ${z}` }).toBe(3); }
  expect((await pins()).marks).toBe(1); // one counted cluster, not three overlapping pins
  await go(18); await expect.poll(pins).toEqual({ n: 3, marks: 3 });
});
