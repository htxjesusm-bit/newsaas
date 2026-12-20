import { expect, test, type Page } from '@playwright/test';
import { cellOf, discoverCell } from '../api/_lib/gisFetch';
import { SOURCES, overviewZoomOf } from '../api/_lib/gisRegistry';
import { tileAction } from '../api/_lib/tileAction';

/**
 * The map against the real publishers, in cities of different size and region (no recorded answers, no sample records).
 * The browser's requests are answered by the same server code that runs in production. Needs the internet, so it runs
 * only when asked: LIVE=1 npx playwright test e2e/live-us.spec.ts
 */
test.skip(!process.env.LIVE, 'live publishers: set LIVE=1');
test.use({ actionTimeout: 20_000, viewport: { width: 1440, height: 900 } });

interface Ug { snapshot: () => { pipes: { id: string; layer?: string; basis: string; ground: number[]; center: number[]; radius: number }[]; structures: { id: string; top: number; bottom: number; depthM: number; basis: string }[] } }
type MapLike = { jumpTo: (o: object) => void; getCenter: () => { lng: number; lat: number }; getZoom: () => number; getLayer: (id: string) => { implementation?: Ug } | undefined; getSource: (id: string) => { getData?: () => Promise<{ features: { properties: Record<string, unknown> }[] }> } | undefined };
const win = (page: Page) => page.evaluateHandle(() => (window as unknown as { __ractifyMap: MapLike }).__ractifyMap);
const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first().evaluate((b: HTMLButtonElement) => b.click(), undefined, { timeout: 60_000 });

async function live(page: Page) {
  await page.route('**/api/gis/public', async (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { sources: SOURCES.map(({ layers, ...s }) => ({ ...s, layers: layers.map(({ describe: _d, fields: _f, ...l }) => ({ ...l, overviewZoom: overviewZoomOf(l) })) })), unconnected: [] } });
    if (b.action === 'discover') { const cell = cellOf(b.at[0], b.at[1]); return r.fulfill({ json: { cell, layers: await discoverCell(cell) } }); }
    if (b.action === 'tile') return r.fulfill({ json: await tileAction(b, null) });
    return r.fulfill({ json: {} });
  });
}

const CITIES: [name: string, at: [number, number], layers: string[]][] = JSON.parse(process.env.LIVE_AT ?? 'null') ?? [
  ['Seattle, Washington', [47.6205, -122.3493], ['water', 'sewer', 'storm']],
  ['Tampa, Florida', [27.9506, -82.4572], ['water', 'sewer', 'storm']],
  ['Los Angeles, California', [34.0407, -118.2468], ['sewer', 'storm']],
  ['Wichita, Kansas', [37.6872, -97.3301], ['water', 'sewer', 'storm']],
  ['Meadows Place, Texas', [29.6513, -95.5882], ['storm']],
  ['Everett, Washington', [47.979, -122.2021], ['water', 'sewer', 'storm']],
];

for (const [name, at, want] of CITIES) test(`${name}: real records in 2D and 3D`, async ({ page }) => {
  test.setTimeout(540_000);
  await live(page);
  await page.goto('/mapping');
  await page.waitForFunction(() => !!(window as unknown as { __ractifyMap?: MapLike }).__ractifyMap?.getLayer('poly-fill'), undefined, { timeout: 60_000 });
  const m = await win(page);
  const lines = () => m.evaluate(async (x) => (await x.getSource('lines')!.getData!()).features.map((f) => ({ id: String(f.properties.id), layer: String(f.properties.layer) })));
  // Neighborhood: the mains, without the street-level structures.
  await m.evaluate((x, c) => x.jumpTo({ center: [c[1], c[0]], zoom: 17.2 }), at);
  for (const l of want) await expect.poll(async () => (await lines()).some((x) => x.layer === l), { timeout: 90_000, message: `${l} lines in ${name}` }).toBe(true);
  await page.screenshot({ path: `${process.env.SHOTS ?? 'test-results'}/live-${name.split(',')[0].replace(/ /g, '-')}-2d.png`, timeout: 60_000 }).catch(() => console.log(name, 'no 2D picture: software rendering was too slow'));
  // Whole state: no utility lines are loaded into the browser.
  await m.evaluate((x, c) => x.jumpTo({ center: [c[1], c[0]], zoom: 7 }), at);
  await expect.poll(async () => (await lines()).filter((x) => want.includes(x.layer)).length, { timeout: 30_000 }).toBe(0);
  // Street, 3D: every pipe is under the real ground.
  await m.evaluate((x, c) => x.jumpTo({ center: [c[1], c[0]], zoom: 18 }), at);
  await expect(page.getByRole('button', { name: '3D', exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await press(page, '3D');
  const snap = () => m.evaluate((x) => x.getLayer('underground-3d')?.implementation?.snapshot() ?? null);
  await expect.poll(async () => (await snap())?.pipes.length ?? 0, { timeout: 240_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(15_000);
  const s = (await snap())!;
  // Lines their record calls overhead stand above the ground; lines recorded at the surface lie on it; all others are below.
  for (const p of s.pipes) p.center.forEach((z, i) => {
    if (p.basis === 'overhead') expect(z, `${p.id} overhead`).toBeGreaterThan(p.ground[i] + 5);
    else if (p.basis !== 'surface') expect(z + p.radius, `${p.id} below ground`).toBeLessThan(p.ground[i]);
  });
  for (const b of s.structures) expect(b.bottom).toBeLessThan(b.top + 0.01);
  const basis: Record<string, number> = {}; for (const p of s.pipes) basis[p.basis] = (basis[p.basis] ?? 0) + 1;
  console.log(name, 'pipes', s.pipes.length, JSON.stringify(basis), 'structures', s.structures.length, 'deepest shaft m', Math.max(0, ...s.structures.map((b) => b.depthM)).toFixed(1));
  await page.screenshot({ path: `${process.env.SHOTS ?? 'test-results'}/live-${name.split(',')[0].replace(/ /g, '-')}-3d.png`, timeout: 60_000 }).catch(() => console.log(name, 'no 3D picture: software rendering was too slow'));
});
