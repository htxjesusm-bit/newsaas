import { expect, test, type Page } from '@playwright/test';
import { cellOf, discoverCell } from '../api/_lib/gisFetch';
import { SOURCES, overviewZoomOf } from '../api/_lib/gisRegistry';
import { addressReport, composeReport } from '../api/_lib/addressReport';
import type { Near } from '../api/_lib/closest';
import { propertyAt } from '../api/_lib/property';
import { tileAction } from '../api/_lib/tileAction';
import { ownersAt } from '../api/_lib/utilityOwners';

/**
 * Clicking a house, a building or land opens its full report. The first tests answer from fixed records. The live ones
 * (LIVE=1) read the real publishers.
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

const AT: [number, number] = [29.75, -95.36], D = 0.00006;
const RING: [number, number][] = [[AT[0] - D, AT[1] - D], [AT[0] + D, AT[1] - D], [AT[0] + D, AT[1] + D], [AT[0] - D, AT[1] + D]];
const BUILDING = { id: '1', ring: RING, use: 'Residential', areaSqFt: 1500, contains: true };
const OWNERS = [{ kind: 'electric' as const, owners: [{ name: 'Test Electric', phone: '713-207-2222', website: 'https://example.com/electric' }], source: 'HIFLD', asOf: '2022' }, { kind: 'water' as const, owners: [], source: 'EPA', asOf: '2026' }];
/** A gas line four kilometers north: too far for the map's own list, so only the report knows it. */
const GAS: [number, number] = [AT[0] + 0.0365, AT[1]];
const near = (kind: 'water' | 'gas', noun: string, distanceM: number, spot: [number, number], a: Record<string, string> = {}) => ({ kind, distanceM, provider: 'Test city', at: spot, record: { id: kind === 'water' ? 'w:1' : 'g:1', layer: kind, noun, name: noun, a, g: { t: 'l', c: [[spot[1] - 0.002, spot[0]], [spot[1] + 0.002, spot[0]]] } } }) as unknown as Near;
const REPORT = composeReport({
  at: AT, today: '2026-12-28', property: { at: AT, building: BUILDING, address: '1 Test St, Houston, TX 77002' }, owners: OWNERS, place: { city: 'Houston', county: 'Harris County', state: 'Texas', code: 'TX', crossing: 'Test St & Main St' },
  closest: { closest: { water: near('water', 'Water main', 16, [AT[0] + 0.0002, AT[1]], { Diameter: '8 in', Material: 'DI' }), gas: near('gas', 'Gas main', 4035, GAS) }, silent: [] },
  companies: { asOf: '2026-06-30', companies: [{ name: 'Test Fiber', copper: 0, cable: 0, fiber: 4 }] }, homes: null, water: null, soil: [{ label: 'Soil', value: 'Clay to 6.5 ft (Vamont soil)' }], flood: [{ label: 'Flood risk', value: 'Low risk (FEMA zone X)' }], tanks: [],
});
async function serve(page: Page, report: (n: number) => object | number) {
  let asked = 0;
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { unconnected: [], sources: [{ id: 's', provider: 'Test city', name: 'Test water', homepage: 'https://example.com', class: 'official_record', confidence: 'recorded', contents: '', coverageLabel: '', geometry: 'Lines', license: '', attribution: 'Test city', updated: '2026', crs: '', accuracy: '', limitations: '', access: '', layers: [{ id: 'w', title: 'Water mains', layer: 'water', noun: 'Water main', geometry: 'line', adapter: 'arcgis', url: 'https://example.invalid/w', tileZoom: 16, minZoom: 15.5, coverage: [-96, 29, -95, 30] }] }] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'tile') return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results: { w: { truncated: false, fetchedAt: '2026-12-17T00:00:00Z', records: [{ id: 'w:1', layer: 'water', noun: 'Water main', name: 'Water main 1', g: { t: 'l', c: [[-95.362, 29.7502], [-95.358, 29.7502]] }, a: { Diameter: '8' } }] } } } });
    if (b.action === 'property') return r.fulfill({ json: { property: { at: AT, building: BUILDING, address: '1 Test St, Houston, TX 77002', addressSource: 'USA Structures' }, owners: OWNERS } });
    if (b.action === 'report') { const a = report(++asked); return typeof a === 'number' ? r.fulfill({ status: a, json: { error: 'The report service is busy.' } }) : r.fulfill({ json: { report: a } }); }
    return r.fulfill({ json: {} });
  });
}

test('a house opens its full report: summary, closest records, who serves it, the ground and the 811 rules', async ({ page }) => {
  test.setTimeout(120_000);
  await serve(page, () => REPORT);
  await open(page, AT, 18);
  await clickAt(page, AT);
  const panel = page.getByTestId('property-panel'), part = (name: string) => panel.getByRole('region', { name });
  await expect(panel.getByRole('heading', { name: '1 Test St, Houston, TX 77002' })).toBeVisible();
  await expect(part('Summary')).toContainText('Within 500 ft: water main');
  await expect(part('Summary')).toContainText('Test Electric (electric)');
  const records = part('Closest pipes and lines on public record');
  await expect(records.locator('[data-kind=water]')).toContainText('8 in, ductile iron');
  await expect(records.locator('[data-kind=gas]')).toContainText('2.5 miles');
  await expect(records).toContainText('That does not mean nothing is there');
  await expect(part('Who serves this address').getByRole('link', { name: '713-207-2222' })).toHaveAttribute('href', 'tel:+17132072222');
  await expect(part('Who serves this address')).toContainText('Test Fiber (fiber)');
  await expect(part('Ground conditions')).toContainText('Clay to 6.5 ft');
  await expect(part('Before you dig in Texas')).toContainText('closest intersection Test St & Main St');
  await expect(panel.getByText('No published record within 500 ft')).toHaveCount(0); // never a list of nothings
  expect((await drawnTypes(page)).sort()).toEqual(['LineString', 'Polygon']);
  if (process.env.SHOTS) { await page.setViewportSize({ width: 1440, height: 2400 }); await page.screenshot({ path: `${process.env.SHOTS}/address-report.png` }); await page.setViewportSize({ width: 1440, height: 900 }); }
  // The main on the map opens its record. The gas line is out of view, so the map goes there.
  await records.getByRole('button', { name: 'Water main: open the record' }).click();
  await page.getByRole('button', { name: /Back to the building/ }).click();
  await records.getByRole('button', { name: 'Gas main: show on the map' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ractifyMap: { getCenter: () => { lat: number } } }).__ractifyMap.getCenter().lat), { timeout: 20_000 }).toBeCloseTo(GAS[0], 3);
  await expect(panel).toBeVisible();
});

test('without the report the panel still shows what the map holds and who serves the address, and asks again', async ({ page }) => {
  test.setTimeout(120_000);
  await serve(page, (n) => (n === 1 ? 503 : REPORT));
  await open(page, AT, 18);
  await clickAt(page, AT);
  const panel = page.getByTestId('property-panel');
  await expect(panel.locator('[data-kind=water]')).toContainText('Water main');
  await expect(panel.getByRole('region', { name: 'Who serves this address' })).toContainText('Test Electric');
  await expect(panel).toContainText('The full report did not load.');
  await expect(panel).toContainText('811');
  await panel.getByRole('button', { name: 'Try again' }).click();
  await expect(panel.getByRole('region', { name: 'Summary' })).toContainText('Within 500 ft');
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
    if (b.action === 'report') return r.fulfill({ json: { report: await addressReport(b.at, { near: b.near, label: b.label }) } });
    return r.fulfill({ json: {} });
  });
  await open(page, at, 18);
  await page.waitForTimeout(12_000);
  await page.getByRole('application').click({ button: 'right', position: { x: 500, y: 400 } });
  await page.getByRole('menuitem', { name: 'Utilities at this property' }).click();
  const panel = page.getByTestId('property-panel');
  await expect(panel.getByRole('heading').first()).toBeVisible();
  await expect(panel.getByRole('region', { name: 'Summary' })).toBeVisible({ timeout: 60_000 });
  console.log(name, '|', (await panel.innerText()).replace(/\n+/g, '\n   '));
  const shot = `${process.env.SHOTS ?? 'test-results'}/property-${name.split(',')[0].replace(/ /g, '-')}`;
  await page.screenshot({ path: `${shot}-2d.png`, timeout: 60_000 });
  await panel.getByRole('button', { name: 'Show in 3D' }).evaluate((b: HTMLButtonElement) => b.click());
  await page.waitForTimeout(25_000);
  await expect(panel.getByRole('button', { name: 'Show in 2D' })).toBeVisible();
  await page.screenshot({ path: `${shot}-3d.png`, timeout: 90_000 });
});
