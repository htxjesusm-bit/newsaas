import { expect, test, type Page } from '@playwright/test';

/**
 * Every utility category the data engine can deliver, one by one: in 2D, in 3D, under the real terrain model, following
 * it, selectable, with its source and attributes, and with a missing depth said to be missing.
 *
 * The records are made up (one per category, side by side on a real hillside in Seattle) because no single place
 * publishes every category; the ground is the real terrain, fetched live. Real publishers' records: live-us.spec.ts.
 */
test.use({ actionTimeout: 15_000, viewport: { width: 1440, height: 900 } });

type Cat = { id: string; layer: string; noun: string; g: 'line' | 'point'; a?: Record<string, string>; basis: string };
const CATS: Cat[] = [
  { id: 'water-dist', layer: 'water', noun: 'Water distribution main', g: 'line', a: { Diameter: '8 in', 'Depth of cover (ft)': '5' }, basis: 'record_depth' },
  { id: 'water-trans', layer: 'water', noun: 'Water transmission main', g: 'line', a: { Diameter: '36 in' }, basis: 'estimated' },
  { id: 'water-serv', layer: 'water', noun: 'Water service line (lateral)', g: 'line', basis: 'estimated' },
  { id: 'storm-main', layer: 'storm', noun: 'Storm sewer', g: 'line', a: { Diameter: '24 in' }, basis: 'estimated' },
  { id: 'storm-lat', layer: 'storm', noun: 'Storm lateral', g: 'line', basis: 'estimated' },
  { id: 'culvert', layer: 'storm', noun: 'Culvert', g: 'line', basis: 'estimated' },
  { id: 'sewer-main', layer: 'sewer', noun: 'Sewer main', g: 'line', a: { 'Depth (ft)': '11' }, basis: 'record_depth' },
  { id: 'sewer-lat', layer: 'sewer', noun: 'Sewer service lateral', g: 'line', basis: 'estimated' },
  { id: 'gas-dist', layer: 'gas', noun: 'Gas main', g: 'line', basis: 'estimated' },
  { id: 'gas-trans', layer: 'pipeline', noun: 'Gas transmission pipeline', g: 'line', basis: 'estimated' },
  { id: 'elec-conduit', layer: 'electric', noun: 'Electric conduit', g: 'line', basis: 'estimated' },
  { id: 'elec-ug', layer: 'electric', noun: 'Underground electric line', g: 'line', basis: 'estimated' },
  { id: 'elec-unknown', layer: 'electric', noun: 'Electric line', g: 'line', basis: 'unplaced' },
  { id: 'elec-oh', layer: 'electric', noun: 'Overhead electric line', g: 'line', basis: 'overhead' },
  { id: 'tel-conduit', layer: 'telecom', noun: 'Telecom conduit', g: 'line', basis: 'estimated' },
  { id: 'fiber', layer: 'telecom', noun: 'Fiber route', g: 'line', a: { Placement: 'Underground' }, basis: 'estimated' },
  { id: 'phone', layer: 'telecom', noun: 'Telephone line', g: 'line', basis: 'unplaced' },
  { id: 'catv', layer: 'telecom', noun: 'Cable television line', g: 'line', basis: 'unplaced' },
  { id: 'duct', layer: 'duct_bank', noun: 'Duct bank', g: 'line', basis: 'estimated' },
  { id: 'other', layer: 'utility', noun: 'Steam line', g: 'line', basis: 'unplaced' },
  { id: 'mh-sewer', layer: 'sewer', noun: 'Sewer manhole', g: 'point', a: { 'Depth (ft)': '10' }, basis: 'record_depth' },
  { id: 'mh-storm', layer: 'storm', noun: 'Storm manhole', g: 'point', basis: 'estimated' },
  { id: 'inlet', layer: 'storm', noun: 'Storm inlet', g: 'point', basis: 'estimated' },
  { id: 'junction', layer: 'storm', noun: 'Storm structure', g: 'point', basis: 'estimated' },
  { id: 'vault', layer: 'vault', noun: 'Vault', g: 'point', basis: 'estimated' },
  { id: 'handhole', layer: 'handhole', noun: 'Handhole', g: 'point', basis: 'estimated' },
  { id: 'valve', layer: 'water', noun: 'Water valve', g: 'point', basis: 'estimated' },
  { id: 'hydrant', layer: 'water', noun: 'Fire hydrant', g: 'point', basis: 'estimated' },
  { id: 'cabinet', layer: 'cabinet', noun: 'Cabinet', g: 'point', basis: 'estimated' },
  { id: 'pole', layer: 'pole', noun: 'Utility pole', g: 'point', basis: 'estimated' },
];
const ABOVE = new Set(['hydrant', 'cabinet', 'pole']);
const AT: [number, number] = [47.6262, -122.3565]; // Queen Anne hill: the ground falls across the block
const M = 1 / 111_320, K = Math.cos((AT[0] * Math.PI) / 180);
const path = (i: number) => [-30, 0, 30].map((x) => [AT[1] + (x * M) / K, AT[0] + (i - 10) * 3.2 * M]);
const spot = (i: number) => [AT[1] + ((-42 + (i % 2) * 84) * M) / K, AT[0] + (i - 25) * 6 * M];

type P = { id: string; basis: string; ground: number[]; center: number[]; radius: number; diameterM: number };
type S = { id: string; ground: number; top: number; bottom: number; basis: string };
type Ug = { snapshot: () => { pipes: P[]; structures: S[] }; pickAll: (p: { x: number; y: number }, t?: number) => { id: string; text: string }[]; screenOf: (id: string, i: number) => { x: number; y: number } | null };
type MapLike = { jumpTo: (o: object) => void; getLayer: (id: string) => { implementation?: Ug } | undefined; getSource: (id: string) => { getData?: () => Promise<{ features: { properties: Record<string, unknown> }[] }> } | undefined };
type W = { __ractifyMap?: MapLike };
const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first().evaluate((b: HTMLButtonElement) => b.click(), undefined, { timeout: 60_000 });
const flat = (page: Page) => page.evaluate(async () => { const m = (window as unknown as W).__ractifyMap!; const ids: string[] = []; for (const s of ['lines', 'points', 'structs']) ids.push(...(await m.getSource(s)!.getData!()).features.map((f) => String(f.properties.id))); return ids; });
const snap = (page: Page) => page.evaluate(() => (window as unknown as W).__ractifyMap!.getLayer('underground-3d')?.implementation?.snapshot() ?? { pipes: [], structures: [] });
const ref = (c: Cat) => `ref:t-${c.id}:1`;

test('every utility category: 2D, 3D under the terrain, selectable, source shown, unknown depth said so', async ({ page }) => {
  test.setTimeout(300_000);
  const layers = CATS.map((c) => ({ id: `t-${c.id}`, title: c.noun, layer: c.layer, noun: c.noun, geometry: c.g, adapter: 'arcgis', url: `https://example.invalid/${c.id}`, tileZoom: 16, minZoom: 15.5, coverage: [-123, 47, -122, 48] }));
  const source = { id: 'test-city', provider: 'Test City Utilities', name: 'Test utilities', homepage: 'https://example.invalid', class: 'official_record', confidence: 'recorded', contents: 'One record per category', coverageLabel: 'Test', geometry: 'Lines and points', license: 'Public data', attribution: 'Test City', updated: '2026', crs: 'WGS 84', accuracy: 'Not stated', limitations: 'Test', access: 'Public', layers };
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { sources: [source], unconnected: [] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action !== 'tile') return r.fulfill({ json: {} });
    const results: Record<string, unknown> = {};
    CATS.forEach((c, i) => { if ((b.layers as string[]).includes(`t-${c.id}`)) results[`t-${c.id}`] = { truncated: false, fetchedAt: '2026-12-18T12:00:00Z', records: [{ id: `t-${c.id}:1`, layer: c.layer, noun: c.noun, name: `${c.noun} T-${i}`, label: c.noun, g: c.g === 'line' ? { t: 'l', c: path(i) } : { t: 'p', c: spot(i) }, a: { 'Asset number': `A-${i}`, ...c.a } }] }; });
    return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results } });
  });
  await page.goto('/mapping');
  await page.waitForFunction(() => !!(window as unknown as W).__ractifyMap?.getLayer('poly-fill'), undefined, { timeout: 60_000 });
  await page.evaluate(([lat, lng]) => (window as unknown as W).__ractifyMap!.jumpTo({ center: [lng, lat], zoom: 18 }), AT);

  // 2D: each category is on the map.
  for (const c of CATS) await expect.poll(async () => (await flat(page)).includes(ref(c)), { timeout: 60_000, message: `${c.noun} in 2D` }).toBe(true);

  // A published structure is a small dot, and still opens on a click, in 2D and (below) in 3D.
  const clickSpot = (id: string) => page.evaluate((c) => { const m = (window as unknown as { __ractifyMap: { project: (c: number[]) => { x: number; y: number } } }).__ractifyMap, p = m.project(c), cv = document.querySelector('.map-canvas canvas') as HTMLCanvasElement, r = cv.getBoundingClientRect(); for (const t of ['mousedown', 'mouseup', 'click']) cv.dispatchEvent(new MouseEvent(t, { clientX: r.left + p.x, clientY: r.top + p.y, bubbles: true, cancelable: true, button: 0, view: window })); }, spot(CATS.findIndex((c) => c.id === id)));
  await expect(async () => { await clickSpot('valve'); await expect(page.locator('.gisx__panel')).toContainText('Water valve', { timeout: 3_000 }); }).toPass({ timeout: 30_000 });

  // 3D: each category is there, where its record allows.
  await press(page, '3D');
  const lines = CATS.filter((c) => c.g === 'line'), points = CATS.filter((c) => c.g === 'point');
  await expect.poll(async () => { const s = await snap(page); return [new Set(s.pipes.map((p) => p.id)).size, s.structures.length]; }, { timeout: 150_000 }).toEqual([lines.length, points.length]);
  const s = await snap(page);
  for (const c of lines) {
    const p = s.pipes.filter((x) => x.id === ref(c));
    expect(p.length, `${c.noun} in 3D`).toBeGreaterThan(0);
    expect(p[0].basis, `${c.noun}: depth basis`).toBe(c.basis);
    for (const x of p) x.center.forEach((z, i) => {
      if (c.basis === 'overhead') expect(z, `${c.noun} overhead`).toBeGreaterThan(x.ground[i] + 5);
      else expect(z + x.radius, `${c.noun} below ground`).toBeLessThan(x.ground[i]);
    });
    // Follows the terrain: the same distance from the ground all the way along.
    const gaps = p.flatMap((x) => x.center.map((z, i) => x.ground[i] - z));
    expect(Math.max(...gaps) - Math.min(...gaps), `${c.noun} follows the ground`).toBeLessThan(0.05);
  }
  expect(Math.max(...s.pipes.flatMap((p) => p.ground)) - Math.min(...s.pipes.flatMap((p) => p.ground))).toBeGreaterThan(1); // the block does slope
  const depthFt = (id: string) => { const p = s.pipes.find((x) => x.id === `ref:t-${id}:1`)!; return (p.ground[0] - p.center[0] - p.diameterM / 2) * 3.28084; };
  expect(depthFt('water-dist')).toBeCloseTo(5, 1);
  expect(depthFt('sewer-main')).toBeCloseTo(11, 1);
  for (const c of points) {
    const b = s.structures.find((x) => x.id === ref(c))!;
    expect(b, `${c.noun} in 3D`).toBeTruthy();
    expect(b.basis, c.noun).toBe(c.basis);
    if (ABOVE.has(c.id)) expect(b.bottom, `${c.noun} stands on the ground`).toBeCloseTo(b.ground, 1);
    else expect(b.top, `${c.noun} does not rise above the ground`).toBeLessThanOrEqual(b.ground + 0.01);
  }

  // Selectable: each line answers at its own place, and says whether its depth is known.
  for (const c of lines) {
    const hit = await page.evaluate((id) => { const L = (window as unknown as W).__ractifyMap!.getLayer('underground-3d')!.implementation!; const at = L.screenOf(id, 2); return at ? L.pickAll(at, 4).find((h) => h.id === id)?.text ?? null : null; }, ref(c));
    expect(hit, `${c.noun} can be picked`).not.toBeNull();
    expect(hit, c.noun).toMatch(c.basis === 'record_depth' ? /ft deep/ : c.basis === 'estimated' ? /Depth not on record/ : c.basis === 'overhead' ? /Overhead on record/ : /Placement and depth not on record/);
  }
  await clickSpot('inlet');
  await expect(page.locator('.gisx__panel')).toContainText('Storm inlet', { timeout: 30_000 });
  // Its source and attributes, from a click in 3D.
  for (const id of ['water-trans', 'phone']) {
    const c = CATS.find((x) => x.id === id)!;
    const pt = await page.evaluate((i) => (window as unknown as W).__ractifyMap!.getLayer('underground-3d')!.implementation!.screenOf(i, 2), ref(c));
    await page.evaluate(({ x, y }) => { const cv = document.querySelector('.map-canvas canvas') as HTMLCanvasElement, r = cv.getBoundingClientRect(); for (const t of ['mousedown', 'mouseup', 'click']) cv.dispatchEvent(new MouseEvent(t, { clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true, button: 0, view: window })); }, pt!);
    const panel = page.locator('.gisx__panel');
    await expect(panel).toContainText(c.noun, { timeout: 30_000 });
    await expect(panel).toContainText('Test City Utilities');
    await expect(panel).toContainText(`A-${CATS.indexOf(c)}`);
    await expect(panel).toContainText(id === 'phone' ? /Depth unknown/ : /the source states no depth/);
  }
  if (process.env.SHOTS) { await page.waitForTimeout(4000); await page.screenshot({ path: `${process.env.SHOTS}/all-utilities-3d.png`, timeout: 60_000 }).catch(() => undefined); }

  // A category turned off is off in both views, and can be turned on again from 2D.
  await press(page, 'Water mains');
  const water = (ids: string[]) => ids.filter((i) => /t-(water|valve|hydrant)/.test(i)).length;
  await expect.poll(async () => { const x = await snap(page); return water([...x.pipes, ...x.structures].map((y) => y.id)); }, { timeout: 60_000 }).toBe(0);
  await press(page, '2D');
  await expect.poll(async () => { const ids = await flat(page); return [water(ids), ids.includes('ref:t-sewer-main:1')]; }, { timeout: 60_000 }).toEqual([0, true]);
  await press(page, 'Water mains');
  await expect.poll(async () => water(await flat(page)), { timeout: 60_000 }).toBe(5);

  // Same rule in both modes: 3D again, then out past the 100 ft scale. The map is flat and holds no utilities at all.
  await press(page, '3D');
  await expect.poll(async () => (await snap(page)).pipes.length, { timeout: 90_000 }).toBeGreaterThan(0);
  await page.evaluate(() => (window as unknown as W).__ractifyMap!.jumpTo({ zoom: 16 }));
  await expect.poll(async () => { const x = await snap(page); return x.pipes.length + x.structures.length + (await flat(page)).length; }, { timeout: 60_000 }).toBe(0);
});
