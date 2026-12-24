import { ESTIMATE_VERSION } from '../src/core/gis/serviceLines';
import { expect, test, type Page } from '@playwright/test';
import { deflateSync } from 'node:zlib';

/**
 * Estimated pipes: every street and home without a published record gets a dotted line that says it is an estimate, in
 * 2D and 3D; real records replace them; they are never counted as records. Streets, homes and records are made up.
 */
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });
const AT: [number, number] = [29.76, -95.37], SHOTS = process.env.SHOTS;
const box = (z: number, x: number, y: number) => { const lng = (v: number) => (v / 2 ** z) * 360 - 180, lat = (v: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / 2 ** z))) * 180) / Math.PI; return [lng(x), lat(y + 1), lng(x + 1), lat(y)]; };
const layers = ['water', 'sewer'].map((layer) => ({ id: `tc-${layer}`, title: `${layer} lines`, layer, noun: `${layer} main`, geometry: 'line', adapter: 'arcgis', url: `https://example.invalid/${layer}`, tileZoom: 16, minZoom: 15.5, coverage: [-96, 29, -95, 30] }));
const source = { id: 'tc', provider: 'Test City (fictional)', name: 'Test City utilities (fictional)', homepage: 'https://example.invalid', class: 'official_record', confidence: 'recorded', contents: '', coverageLabel: '', geometry: 'Lines', license: 'Test', attribution: 'Test', updated: '', crs: '', accuracy: '', limitations: '', access: '', layers };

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

async function setup(page: Page, water: boolean, slowEast = false) {
  // Level ground at 100 m, so 3D does not wait for a real elevation service.
  const dem = terrariumTile(100);
  await page.route('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/**', (r) => r.fulfill({ body: dem, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }));
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { unconnected: [], sources: [source] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'cloud_status') return r.fulfill({ json: { connected: false, canManage: false, layers: [] } });
    if (b.action === 'owners') return r.fulfill({ json: { owners: [] } });
    if (b.action === 'property') return r.fulfill({ json: { property: { at: b.at, building: null, address: '1 Test St', addressSource: 'USA Structures' }, owners: [] } });
    const [w, s, e, n] = b.z ? box(b.z, b.x, b.y) : [0, 0, 0, 0], y = 29.76;
    if (b.action === 'estimate') {
      const here = s < y && n > y, homes = here ? [0.2, 0.4, 0.6, 0.8].map((k, i) => ({ c: [w + (e - w) * k, y + 0.0002], b: i, w: i !== 3, u: i !== 3 })) : [], a = 0.00005; // each house has its outline: without one it gets no line
      const blocks = homes.map(({ c: [x, v] }) => ({ home: true, r: [[x - a, v - a], [x - a, v + a], [x + a, v + a], [x + a, v - a], [x - a, v - a]] }));
      return r.fulfill({ json: { tile: { v: ESTIMATE_VERSION, reach: 150, blocks, key: `${b.z}/${b.x}/${b.y}`, bbox: [w, s, e, n], streets: here ? [{ id: 1, c: [[w - 0.001, y], [e + 0.001, y]], w: true, u: true }] : [], homes } } });
    }
    if (b.action === 'tile' && slowEast && w > AT[1] + 0.002) return; // never answers
    if (b.action === 'tile') return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results: Object.fromEntries((b.layers as string[]).map((id) => [id, { truncated: false, fetchedAt: '2026-12-23T10:00:00Z', records: water && id === 'tc-water' && s < y && n > y ? [{ id: `${id}:${b.x}`, layer: 'water', noun: 'Water main', name: 'WM-1', g: { t: 'l', c: [[w, y], [e, y]] }, a: {} }] : [] }])) } });
    return r.fulfill({ status: 400, json: {} });
  });
  await page.goto('/mapping');
  await page.waitForFunction(() => !!(window as never as { __ractifyMap?: { getLayer(i: string): unknown } }).__ractifyMap?.getLayer('poly-fill'), undefined, { timeout: 60_000 });
  await page.evaluate(([la, ln]) => (window as never as { __ractifyMap: { jumpTo(o: object): void } }).__ractifyMap.jumpTo({ center: [ln, la], zoom: 17.6 }), AT);
}
const lines = (page: Page) => page.evaluate(async () => { const m = (window as never as { __ractifyMap: { getSource(i: string): { getData(): Promise<{ features: { properties: Record<string, unknown> }[] }> } } }).__ractifyMap; const c: Record<string, number> = {}; for (const f of (await m.getSource('lines').getData()).features) { const k = `${String(f.properties.id).startsWith('est:') ? 'est' : 'real'} ${f.properties.layer} ${f.properties.dash}`; c[k] = (c[k] ?? 0) + 1; } return c; });

test('a street without records gets dotted, labelled estimates, with a switch', async ({ page }) => {
  test.setTimeout(200_000);
  await setup(page, false);
  await expect.poll(async () => Object.keys(await lines(page)).sort(), { timeout: 25_000 }).toEqual(['est sewer dot', 'est storm dot', 'est water dot']);
  await expect(page.getByTestId('estimate-chip')).toHaveText('Dotted pipes are estimated, not records');
  await expect(page.getByTestId('own-systems')).toContainText('may use a well or septic system');
  // Not a record: the status still says none is mapped, and none is counted.
  await expect(page.getByTestId('water-status')).not.toHaveAttribute('data-state', 'mapped');
  await expect(page.locator('.gisx__chip', { hasText: /utilit(y|ies) in view/ })).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/est-2d.png` });
  const hit = await page.evaluate(([la, ln]) => { const m = (window as never as { __ractifyMap: { project(c: number[]): { x: number; y: number }; getCanvas(): HTMLCanvasElement } }).__ractifyMap, p = m.project([ln + 0.0001, la]), b = m.getCanvas().getBoundingClientRect(); return [p.x + b.left, p.y + b.top]; }, AT);
  await page.mouse.click(hit[0], hit[1]);
  await expect(page.getByTestId('estimate-detail')).toContainText('Not a utility record. Call 811 before digging.');
  await page.getByTestId('estimate-chip').click();
  await page.getByLabel('Show estimated pipes').uncheck();
  await expect(page.getByTestId('estimate-chip')).toHaveCount(0);
  await expect.poll(() => lines(page)).toEqual({});
});

test('estimates are drawn in 3D as pipes with no depth on record', async ({ page }) => {
  test.setTimeout(200_000);
  await setup(page, false);
  await expect(page.getByTestId('estimate-chip')).toBeVisible({ timeout: 25_000 });
  await page.getByRole('button', { name: '3D', exact: true }).click({ timeout: 45_000 });
  await expect(page.locator('.gisx__chip', { hasText: /[1-9]\d* utility lines? in 3D: 0 at depths on record/ })).toBeVisible({ timeout: 45_000 });
  if (SHOTS) { await page.waitForTimeout(2500); await page.screenshot({ path: `${SHOTS}/est-3d.png`, timeout: 60_000 }); }
});

test('a published main takes the place of its estimate; homes join the published main', async ({ page }) => {
  test.setTimeout(90_000);
  await setup(page, true);
  await expect.poll(async () => { const c = await lines(page); return [c['real water solid'] > 0, c['est water dot'] > 0, c['est sewer dot'] > 0]; }, { timeout: 25_000 }).toEqual([true, true, true]);
  const names = await page.evaluate(async () => { const m = (window as never as { __ractifyMap: { getSource(i: string): { getData(): Promise<{ features: { properties: { id: string; layer: string; tip?: string } }[] }> } } }).__ractifyMap; return [...new Set((await m.getSource('lines').getData()).features.filter((f) => f.properties.id.startsWith('est:water')).map((f) => /<b>(.*?)<\/b>/.exec(f.properties.tip ?? '')?.[1]))]; });
  expect(names).toEqual(['Estimated water service line']);
  await expect(page.getByTestId('water-status')).toHaveAttribute('data-state', 'mapped');
});

test('estimates stay on the map while records for the next streets are loading', async ({ page }) => {
  test.setTimeout(90_000);
  await setup(page, false, true);
  await expect.poll(async () => (await lines(page))['est water dot'] ?? 0, { timeout: 25_000 }).toBeGreaterThan(0);
  await page.evaluate(([la, ln]) => (window as never as { __ractifyMap: { jumpTo(o: object): void } }).__ractifyMap.jumpTo({ center: [ln + 0.002, la], zoom: 17.6 }), AT);
  await expect(page.locator('.gisx__loading')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator('.gisx__loading')).toBeVisible();
  expect((await lines(page))['est water dot']).toBeGreaterThan(0);
});

test('a click on a home opens the home, not the pipe beside it', async ({ page }) => {
  test.setTimeout(90_000);
  await setup(page, false);
  await expect.poll(async () => (await lines(page))['est water dot'] ?? 0, { timeout: 25_000 }).toBeGreaterThan(1);
  const [w, , e] = box(16, 15406, 0), home = [w + (e - w) * 0.4, AT[0] + 0.0002];
  const hit = await page.evaluate((c) => { const m = (window as never as { __ractifyMap: { project(c: number[]): { x: number; y: number }; getCanvas(): HTMLCanvasElement } }).__ractifyMap, p = m.project(c), b = m.getCanvas().getBoundingClientRect(); return [p.x + b.left, p.y + b.top]; }, home);
  await page.mouse.click(hit[0], hit[1]);
  await expect(page.getByTestId('property-panel')).toBeVisible({ timeout: 10_000 });
});
