import { expect, test, type Page } from '@playwright/test';

/**
 * Water mains and storm drains as plain states: actual records, a utility that serves the area but whose
 * main records are not available, or none found. And the water systems page of the data operations center.
 */
test.use({ actionTimeout: 20_000, viewport: { width: 1440, height: 900 } });
type MapLike = { jumpTo: (o: object) => void; getLayer: (id: string) => unknown; getSource: (id: string) => { getData?: () => Promise<{ features: { properties: Record<string, unknown> }[] }> } | undefined };
const SOURCE = { id: 's', provider: 'Test city', name: 'Test water', homepage: 'https://example.com', class: 'official_record', confidence: 'estimated', contents: '', coverageLabel: '', geometry: 'Lines', license: '', attribution: 'Test city', updated: '2026', crs: '', accuracy: '', limitations: '', access: '', layers: [{ id: 'w', title: 'Water mains', layer: 'water', noun: 'Water main', geometry: 'line', adapter: 'arcgis', url: 'https://example.invalid/w', tileZoom: 16, minZoom: 15.5, coverage: [-96, 29, -95, 30] }] };

async function mapAt(page: Page, at: [number, number], withMain: boolean) {
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { unconnected: [], sources: [SOURCE] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'tile') return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results: { w: { truncated: false, fetchedAt: '2026-12-18T00:00:00Z', records: withMain ? [{ id: 'w:1', layer: 'water', noun: 'Water main', name: 'Water main 1', g: { t: 'l', c: [[at[1] - 0.001, at[0]], [at[1] + 0.001, at[0]]] }, a: { Diameter: '12' } }] : [] } } } });
    if (b.action === 'owners') return r.fulfill({ json: { owners: [{ kind: 'water', owners: [{ name: 'BELLVILLE, CITY OF', id: 'TX0080001' }], source: 'EPA', asOf: '2025' }] } });
    return r.fulfill({ json: {} });
  });
  await page.goto('/mapping');
  await page.waitForFunction(() => !!(window as unknown as { __ractifyMap?: MapLike }).__ractifyMap?.getLayer('poly-fill'), undefined, { timeout: 60_000 });
  await page.evaluate(([c]) => (window as unknown as { __ractifyMap: MapLike }).__ractifyMap.jumpTo({ center: [c[1], c[0]], zoom: 17.2 }), [at] as const);
}

test('mapped mains are drawn as solid pipes and counted; the utility is named', async ({ page }) => {
  test.setTimeout(120_000);
  await mapAt(page, [29.75, -95.36], true);
  await expect(page.getByTestId('water-status')).toHaveAttribute('data-state', 'mapped', { timeout: 60_000 });
  await expect(page.getByTestId('water-status')).toHaveText('Water mains: 1 mapped');
  await expect(page.getByTestId('water-status')).toHaveAttribute('title', /City of Bellville/);
  await expect(page.getByTestId('storm-status')).toHaveAttribute('data-state', 'unknown');
  // An "estimated" public record is still a solid line: patterns are not used for public pipes.
  const line = await page.evaluate(async () => (await (window as unknown as { __ractifyMap: MapLike }).__ractifyMap.getSource('lines')!.getData!()).features.find((f) => f.properties.layer === 'water')?.properties);
  expect(line).toMatchObject({ dash: 'solid', wm: 1.15 });
});

test('a utility whose main records are not available is named, never drawn', async ({ page }) => {
  test.setTimeout(120_000);
  await mapAt(page, [29.75, -95.36], false);
  await expect(page.getByTestId('water-status')).toHaveAttribute('data-state', 'territory', { timeout: 60_000 });
  await expect(page.getByTestId('water-status')).toHaveText('Water mains: records not available from City of Bellville');
  const drawn = await page.evaluate(async () => { const m = (window as unknown as { __ractifyMap: MapLike }).__ractifyMap; return [...(await m.getSource('lines')!.getData!()).features, ...(await m.getSource('polys')!.getData!()).features].length; });
  expect(drawn).toBe(0);
});

test('no status at city scale', async ({ page }) => {
  test.setTimeout(120_000);
  await mapAt(page, [29.75, -95.36], true);
  await page.evaluate(() => (window as unknown as { __ractifyMap: MapLike }).__ractifyMap.jumpTo({ zoom: 12 }));
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('water-status')).toHaveCount(0);
});

test('data operations: water systems by state, the largest without mains, and the search', async ({ page }) => {
  test.setTimeout(90_000);
  const { systemsProgress } = await import('../api/_lib/engine/systems');
  const none = { data: [] };
  const q = { select: () => q, in: () => q, eq: () => q, order: () => q, range: async () => none, then: (go: (v: unknown) => void) => go(none) };
  const report = await systemsProgress({ from: () => q } as never);
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'ops_me') return r.fulfill({ json: { admin: true } });
    if (b.action === 'ops_systems') return r.fulfill({ json: report });
    return r.fulfill({ status: 503, json: { error: 'Not set up in this test.' } });
  });
  await page.goto('/data-ops');
  await page.getByRole('tab', { name: 'Water systems' }).click();
  const t = page.getByTestId('water-systems');
  await expect(t).toContainText('never drawn as a pipe', { timeout: 20_000 });
  await expect(t.getByRole('row', { name: /^TX/ })).toBeVisible();
  await expect(t).toContainText(/Largest systems whose mains are not mapped/i);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/water-systems.png`, fullPage: true });
});
