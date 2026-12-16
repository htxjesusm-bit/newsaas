import { expect, test, type Page } from '@playwright/test';
import { deflateSync } from 'node:zlib';

/**
 * 3D map: the 3D button turns on real elevation under the imagery (terrain + hill shading) and 3D buildings, and 2D
 * takes them away again. Elevation and building tiles are served locally (no network in tests): a flat terrarium tile
 * at a known height and an empty building tile.
 */
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });

type MapLike = {
  getTerrain: () => { source: string; exaggeration?: number } | null; getLayer: (id: string) => unknown; getSource: (id: string) => unknown;
  getPitch: () => number; jumpTo: (o: object) => void; once: (e: string, f: () => void) => void;
  queryTerrainElevation: (ll: [number, number]) => number | null;
};
declare global { interface Window { __ractifyMap?: MapLike } }

/** A 256×256 terrarium PNG whose every pixel encodes `meters` (height = R*256 + G + B/256 - 32768). */
function terrariumTile(meters: number): Buffer {
  const v = meters + 32768, r = Math.floor(v / 256), g = Math.floor(v % 256), b = Math.round((v % 1) * 256);
  const row = Buffer.alloc(1 + 256 * 3);
  for (let i = 0; i < 256; i++) row.set([r, g, b], 1 + i * 3);
  const raw = Buffer.concat(Array.from({ length: 256 }, () => row));
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(256, 0); ihdr.writeUInt32BE(256, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function mockTiles(page: Page) {
  const dem = terrariumTile(100);
  const hits = { dem: 0, buildings: 0 };
  await page.route('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/**', (r) => { hits.dem++; return r.fulfill({ body: dem, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }); });
  await page.route('https://tiles.openfreemap.org/planet', (r) => { hits.buildings++; return r.fulfill({ json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/test/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14, vector_layers: [{ id: 'building', fields: {} }] }, headers: { 'access-control-allow-origin': '*' } }); });
  await page.route('https://tiles.openfreemap.org/test/**', (r) => r.fulfill({ body: Buffer.alloc(0), contentType: 'application/x-protobuf', headers: { 'access-control-allow-origin': '*' } }));
  return hits;
}

test('3D shows the imagery on real terrain with buildings, and 2D flattens it again', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/tile|openstreetmap|arcgis|Failed to load resource|WebGL/i.test(m.text())) errors.push(m.text()); });
  const hits = await mockTiles(page);
  await page.goto('/mapping');
  // The map's own layers exist once it has loaded (the 3D button acts on a loaded map).
  await page.waitForFunction(() => !!window.__ractifyMap?.getLayer('poly-fill'), undefined, { timeout: 30_000 });
  const mapState = () => page.evaluate(() => {
    const m = window.__ractifyMap!;
    return { terrain: m.getTerrain(), hill: !!m.getLayer('dem-hill'), bld: !!m.getLayer('bld-3d'), dem: !!m.getSource('dem'), pitch: m.getPitch() };
  });
  expect(await mapState()).toMatchObject({ terrain: null, hill: false, bld: false, dem: false });

  await page.evaluate(() => window.__ractifyMap!.jumpTo({ center: [-95.37, 29.76], zoom: 17.6 })); // offered close up only
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(page.getByRole('button', { name: '2D', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(mapState).toMatchObject({ terrain: { source: 'dem' }, hill: true, bld: true, dem: true });
  await expect.poll(async () => (await mapState()).pitch).toBeGreaterThan(50);
  // Ground height comes from the elevation tiles (100 m, true scale).
  await page.evaluate(() => window.__ractifyMap!.jumpTo({ center: [-95.37, 29.76], zoom: 17.8 }));
  await expect.poll(() => page.evaluate(() => window.__ractifyMap!.queryTerrainElevation([-95.37, 29.76])), { timeout: 60_000 }).toBeCloseTo(100, 0);
  expect(hits.dem).toBeGreaterThan(0);
  expect(hits.buildings).toBeGreaterThan(0);

  // The basemap can change while 3D is on: the hill shading stays above the new imagery.
  await page.getByRole('button', { name: 'Expand panel' }).evaluate((b: HTMLButtonElement) => b.click());
  await page.locator('.gisx__panel').getByRole('button', { name: /^Streets/ }).evaluate((b: HTMLButtonElement) => b.click(), undefined, { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => (window.__ractifyMap as unknown as { getSource: (id: string) => { tiles?: string[] } }).getSource('base')?.tiles?.[0] ?? '')).not.toMatch(/World_Imagery|satellite/);
  const order = await page.evaluate(() => (window.__ractifyMap as unknown as { getStyle: () => { layers: { id: string }[] } }).getStyle().layers.map((l) => l.id));
  expect(order.indexOf('base')).toBeLessThan(order.indexOf('dem-hill'));
  expect(order.indexOf('dem-hill')).toBeLessThan(order.indexOf('poly-fill'));

  // Clicked directly: the test browser renders 3D in software and stays busy, which stalls Playwright's click wait.
  await page.getByRole('button', { name: '2D', exact: true }).evaluate((b: HTMLButtonElement) => b.click());
  await expect.poll(mapState).toMatchObject({ terrain: null, hill: false, bld: false, dem: false });
  await expect.poll(async () => (await mapState()).pitch).toBeLessThan(1);
  expect(errors).toEqual([]);
});
