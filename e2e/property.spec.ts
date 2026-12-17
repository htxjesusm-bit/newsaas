import { expect, test, type Page } from '@playwright/test';
import { cellOf, discoverCell } from '../api/_lib/gisFetch';
import { SOURCES, overviewZoomOf } from '../api/_lib/gisRegistry';
import { propertyAt } from '../api/_lib/property';
import { tileAction } from '../api/_lib/tileAction';
import { ownersAt } from '../api/_lib/utilityOwners';

/**
 * Clicking a house, a building or land: what it is, the nearest record of each utility, and whom to ask where nothing
 * is published. The first test answers from fixed records. The live ones (LIVE=1) read the real publishers.
 */
test.use({ actionTimeout: 20_000, viewport: { width: 1440, height: 900 } });
type MapLike = { jumpTo: (o: object) => void; getLayer: (id: string) => unknown; project: (l: [number, number]) => { x: number; y: number }; getSource: (id: string) => { getData?: () => Promise<{ features: { geometry: { type: string }; properties: Record<string, unknown> }[] }> } | undefined };
const open = async (page: Page, at: [number, number], zoom: number) => {
  await page.goto('/mapping');
  await page.waitForFunction(() => !!(window as unknown as { __ractifyMap?: MapLike }).__ractifyMap?.getLayer('poly-fill'), undefined, { timeout: 60_000 });
  await page.evaluate(([c, z]) => (window as unknown as { __ractifyMap: MapLike }).__ractifyMap.jumpTo({ center: [(c as number[])[1], (c as number[])[0]], zoom: z }), [at, zoom] as const);
  await expect(page.getByRole('button', { name: '3D', exact: true }).first()).toBeVisible({ timeout: 60_000 });
};
const clickAt = async (page: Page, at: [number, number]) => {
  const p = await page.evaluate((c) => { const m = (window as unknown as { __ractifyMap: MapLike }).__ractifyMap.project([c[1], c[0]]); const r = document.querySelector('.map-canvas')!.getBoundingClientRect(); return { x: m.x + r.x, y: m.y + r.y }; }, at);
  await page.mouse.click(p.x, p.y);
};
const drawnTypes = (page: Page) => page.evaluate(async () => (await (window as unknown as { __ractifyMap: MapLike }).__ractifyMap.getSource('prop')!.getData!()).features.map((f) => f.geometry.type));

test('a house shows its nearest utilities, and who to ask where nothing is published', async ({ page }) => {
  test.setTimeout(120_000);
  const at: [number, number] = [29.75, -95.36], d = 0.00006;
  const ring = [[at[0] - d, at[1] - d], [at[0] + d, at[1] - d], [at[0] + d, at[1] + d], [at[0] - d, at[1] + d]];
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { unconnected: [], sources: [{ id: 's', provider: 'Test city', name: 'Test water', homepage: 'https://example.com', class: 'official_record', confidence: 'recorded', contents: '', coverageLabel: '', geometry: 'Lines', license: '', attribution: 'Test city', updated: '2026', crs: '', accuracy: '', limitations: '', access: '', layers: [{ id: 'w', title: 'Water mains', layer: 'water', noun: 'Water main', geometry: 'line', adapter: 'arcgis', url: 'https://example.invalid/w', tileZoom: 16, minZoom: 15.5, coverage: [-96, 29, -95, 30] }] }] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'tile') return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results: { w: { truncated: false, fetchedAt: '2026-12-17T00:00:00Z', records: [{ id: 'w:1', layer: 'water', noun: 'Water main', name: 'Water main 1', g: { t: 'l', c: [[-95.362, 29.7502], [-95.358, 29.7502]] }, a: { Diameter: '8' } }] } } } });
    if (b.action === 'property') return r.fulfill({ json: { property: { at, building: { id: '1', ring, use: 'Residential', areaSqFt: 1500, contains: true }, address: '1 Test St', addressSource: 'USA Structures' }, owners: [{ kind: 'electric', owners: [{ name: 'Test Electric', phone: '555-0100' }], source: 's', asOf: '2023' }] } });
    return r.fulfill({ json: {} });
  });
  await open(page, at, 18);
  await clickAt(page, at);
  const panel = page.getByTestId('property-panel');
  await expect(panel.getByRole('heading', { name: '1 Test St' })).toBeVisible();
  await expect(panel.locator('[data-service=water]')).toHaveAttribute('data-state', 'found');
  await expect(panel.locator('[data-service=water]')).toContainText('ft away');
  await expect(panel.locator('[data-service=electric]')).toHaveAttribute('data-state', 'none');
  await expect(panel.locator('[data-service=electric]')).toContainText('Test Electric');
  await expect(panel.locator('[data-service]')).toHaveCount(13);
  for (const id of ['fiber', 'conduit', 'pole', 'handhole', 'vault', 'cabinet', 'splice']) await expect(panel.locator(`[data-service=${id}]`)).toContainText('No published record');
  await expect(panel).toContainText('811');
  expect((await drawnTypes(page)).sort()).toEqual(['LineString', 'Polygon']);
  await panel.getByRole('button', { name: 'Water main 1' }).click();
  await page.getByRole('button', { name: /Back to the building/ }).click();
  await expect(panel).toBeVisible();
});

const PLACES: [string, [number, number]][] = JSON.parse(process.env.LIVE_AT ?? 'null') ?? [['San Jose, California', [37.3305, -121.8905]], ['Portland, Maine', [43.6605, -70.2605]], ['Wilmington, Delaware', [39.7405, -75.5505]], ['Alexander, Kansas (farmland)', [38.5, -99.5]]];
for (const [name, at] of PLACES) test(`live: ${name}`, async ({ page }) => {
  test.skip(!process.env.LIVE, 'live publishers: set LIVE=1');
  test.setTimeout(420_000);
  await page.route('**/api/gis/public', async (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { sources: SOURCES.map(({ layers, ...s }) => ({ ...s, layers: layers.map(({ describe: _d, fields: _f, derive: _v, ...l }) => ({ ...l, overviewZoom: overviewZoomOf(l) })) })), unconnected: [] } });
    if (b.action === 'discover') { const cell = cellOf(b.at[0], b.at[1]); return r.fulfill({ json: { cell, layers: await discoverCell(cell) } }); }
    if (b.action === 'tile') return r.fulfill({ json: await tileAction(b, null) });
    if (b.action === 'property') { const [property, owners] = await Promise.all([propertyAt(b.at[0], b.at[1], b.near), ownersAt(b.at[0], b.at[1])]); return r.fulfill({ json: { property, owners } }); }
    return r.fulfill({ json: {} });
  });
  await open(page, at, 18);
  await page.waitForTimeout(12_000);
  await page.getByRole('application').click({ button: 'right', position: { x: 500, y: 400 } });
  await page.getByRole('menuitem', { name: 'Utilities at this property' }).click();
  const panel = page.getByTestId('property-panel');
  await expect(panel.getByRole('heading').first()).toBeVisible();
  await expect(panel.locator('[data-state=loading]')).toHaveCount(0, { timeout: 120_000 });
  console.log(name, '|', (await panel.locator('li').allInnerTexts()).map((t) => t.replace(/\n+/g, ' / ')).join('\n   '));
  const shot = `${process.env.SHOTS ?? 'test-results'}/property-${name.split(',')[0].replace(/ /g, '-')}`;
  await page.screenshot({ path: `${shot}-2d.png`, timeout: 60_000 });
  await panel.getByRole('button', { name: 'Show in 3D' }).evaluate((b: HTMLButtonElement) => b.click());
  await page.waitForTimeout(25_000);
  await expect(panel.getByRole('button', { name: 'Show in 2D' })).toBeVisible();
  await page.screenshot({ path: `${shot}-3d.png`, timeout: 90_000 });
});
