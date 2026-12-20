import { expect, type Page } from '@playwright/test';
import { test } from './operator';
import { fileURLToPath } from 'node:url';

/**
 * Infrastructure data: a real mixed-type GIS file is imported with per-record asset types, appears on the map,
 * is selected and inspected, belongs to the chosen project, is listed under Data sources, can be reshaped and
 * removed. Local test workspace only; e2e/fixtures files are fictional.
 */
const fixture = (n: string) => fileURLToPath(new URL(`./fixtures/${n}`, import.meta.url));
test.use({ actionTimeout: 10_000, viewport: { width: 1440, height: 900 } });

type MapLike = {
  jumpTo: (o: object) => void; once: (e: string, f: () => void) => void; loaded: () => boolean; areTilesLoaded: () => boolean;
  queryRenderedFeatures: (o: object) => { properties: Record<string, unknown>; layer: { id: string }; geometry: { coordinates: unknown } }[];
  project: (ll: [number, number]) => { x: number; y: number };
};
declare global { interface Window { __ractifyMap?: MapLike } }

const panel = (page: Page) => page.locator('.gisx__panel');
const railBtn = (page: Page, name: string) => page.getByRole('navigation', { name: 'Map panels' }).getByRole('button', { name }).first();
async function openPanel(page: Page, name: string) { const b = railBtn(page, name); if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click(); }
async function view(page: Page, lat: number, lng: number, zoom: number) {
  await page.evaluate(([lat, lng, zoom]) => new Promise<void>((done) => {
    const m = window.__ractifyMap!;
    m.jumpTo({ center: [lng, lat], zoom, bearing: 0, pitch: 0 });
    const check = () => (m.loaded() && m.areTilesLoaded() ? done() : setTimeout(check, 100));
    m.once('idle', check);
  }), [lat, lng, zoom] as const);
}
const drawnNames = (page: Page) => page.evaluate(() => [...new Set(window.__ractifyMap!.queryRenderedFeatures({ layers: ['line-solid', 'line-dash', 'line-dot', 'line-dashdot', 'pins'] }).map((f) => /<b>([^<]+)<\/b>/.exec(String(f.properties.tip ?? ''))?.[1] ?? String(f.properties.id ?? '')))]);
// Public records carry no stored tooltip (it is built on hover), so they are listed by record id (ref:<layer>:<key>).
/** Screen position (page coordinates) of a longitude/latitude on the map canvas. */
async function screenOf(page: Page, lng: number, lat: number) {
  const box = (await page.locator('.map-canvas canvas').boundingBox())!;
  const p = await page.evaluate(([lng, lat]) => window.__ractifyMap!.project([lng, lat]), [lng, lat] as const);
  return { x: box.x + p.x, y: box.y + p.y };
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

test('a mixed GIS file imports with per-record asset types, renders, is inspected, reshaped, listed and removed', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await createProject(page, 'Network Import Project');
  await page.getByRole('navigation').getByRole('link', { name: 'Mapping & GIS' }).first().click();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });

  // Every layer explains why it is empty before anything is imported.
  await openPanel(page, 'Layers');
  await expect(panel(page).getByText('Nothing drawn here yet.').first()).toBeVisible();

  await openPanel(page, 'Import');
  await panel(page).locator('input[type=file]').setInputFiles(fixture('test-network.geojson'));
  // The file names its asset types in "feature_type": per-record mapping is chosen and suggested automatically.
  await expect(panel(page).getByRole('button', { name: 'From a field in the file' })).toHaveAttribute('aria-pressed', 'true');
  await expect(panel(page).getByLabel('Type field')).toHaveValue('feature_type');
  const as = (v: string) => panel(page).getByLabel(`Import "${v}" as`);
  await expect(as('Handhole')).toHaveValue('handhole');
  await expect(as('HDD Bore')).toHaveValue('bore_path');
  await expect(as('Conduit')).toHaveValue('conduit');
  await expect(as('Splice Closure')).toHaveValue('splice_closure');
  await expect(as('Gas Main')).toHaveValue('gas');
  await expect(as('Survey note')).toHaveValue('skip'); // unknown values are never guessed into a utility
  await expect(panel(page).getByLabel('Depth field')).toHaveValue('depth_ft');
  await expect(panel(page).getByLabel('Owner / operator field')).toHaveValue('owner');
  // Nothing can be imported until the source and collection method are stated.
  await expect(panel(page).getByRole('button', { name: /^Import 9 records/ })).toBeDisabled();
  await panel(page).getByLabel('Source description *').fill('Test owner as-built package (fictional)');
  await panel(page).getByLabel('How the positions were collected *').selectOption('owner_record');
  await panel(page).getByLabel('Data date').fill('2026-11-30');
  await panel(page).getByLabel(/^Project/).selectOption({ label: 'Network Import Project' });
  await expect(panel(page).getByText(/Not importable 1/)).toBeVisible(); // the record without geometry
  await panel(page).getByRole('button', { name: /^Import 9 records/ }).click();
  await expect(panel(page).getByRole('status')).toContainText('Imported 9 records');

  // Rendered on the map immediately.
  await view(page, 29.7520, -95.3600, 17.05);
  await expect.poll(() => drawnNames(page)).toEqual(expect.arrayContaining(['NET-FIBER-1', 'NET-CONDUIT-1', 'NET-BORE-1', 'NET-GAS-1', 'NET-HH-1', 'NET-TRENCH-1']));
  await view(page, 29.7520, -95.3586, 19); // nearby structures cluster at lower zoom
  await expect.poll(() => drawnNames(page)).toEqual(expect.arrayContaining(['NET-VAULT-1', 'NET-SPLICE-1']));

  // Select a handhole on the map and inspect it.
  await view(page, 29.7521, -95.3615, 19);
  const hh = await screenOf(page, -95.3615, 29.7521);
  await page.mouse.click(hh.x, hh.y);
  await expect(panel(page).getByRole('heading', { name: 'NET-HH-1' })).toBeVisible();
  const facts = panel(page).locator('.gfacts').first();
  await expect(facts).toContainText('Utility owner records');
  await expect(facts).toContainText('Network Import Project');
  await expect(facts).toContainText('0.91 m (3.0 ft), record');
  await expect(facts).toContainText('test-network.geojson');
  await expect(facts).toContainText('Never'); // not field verified
  await expect(panel(page).getByRole('region', { name: 'Verification' })).toContainText('Records-based'); // owner records, no field evidence

  // Move it: click the new spot, save, and it is drawn there.
  await panel(page).getByRole('button', { name: 'Move' }).click();
  await expect(page.getByRole('region', { name: 'Edit shape' })).toBeVisible();
  const to = await screenOf(page, -95.3613, 29.7521);
  await page.mouse.click(to.x, to.y);
  await page.getByRole('button', { name: 'Save shape' }).click();
  await expect(page.locator('.gisx__toast')).toContainText('Shape saved');
  await view(page, 29.7521, -95.3614, 19);
  const moved = await page.evaluate(() => window.__ractifyMap!.queryRenderedFeatures({ layers: ['pins'] }).find((f) => /NET-HH-1/.test(String(f.properties.tip)))?.geometry.coordinates as [number, number] | undefined);
  expect(moved).toBeTruthy();
  expect(Math.abs(moved![0] + 95.3613)).toBeLessThan(0.00003);

  // A GPX track from a handheld GPS imports too.
  await openPanel(page, 'Import');
  await panel(page).locator('input[type=file]').setInputFiles(fixture('test-walk.gpx'));
  await expect(panel(page).getByText(/GPX · 2 records/)).toBeVisible();
  await panel(page).getByLabel('Source description *').fill('Field walk (fictional)');
  await panel(page).getByLabel('How the positions were collected *').selectOption('gps_mapping');
  await panel(page).getByRole('button', { name: /^Import 2 records/ }).click();
  await expect(panel(page).getByRole('status')).toContainText('Imported 2 records');

  // Data sources lists both imports with counts, problems and provenance.
  await openPanel(page, 'Data sources');
  const first = panel(page).locator('.gsrc').filter({ hasText: 'test-network.geojson' });
  await expect(first).toContainText('Imported with issues');
  await expect(first).toContainText('Utility owner records');
  await expect(first).toContainText('data date 2026-11-30');
  await expect(first).toContainText('Network Import Project');
  await expect(first.locator('.gsev')).toContainText('Imported 9');
  await expect(first.locator('.gsev')).toContainText('Not importable 1');
  await expect(first.locator('.gsev')).toContainText('Not imported by type 1');
  await first.getByRole('button', { name: /rows with problems or notes/ }).click();
  await expect(first).toContainText('NET-NOTE-1');
  await expect(first).toContainText('NET-BAD-1');
  await expect(panel(page).locator('.gsrc').filter({ hasText: 'test-walk.gpx' })).toContainText('Mapping-grade GPS');

  // Remove the first import: its records leave the map; the entry stays, marked removed.
  await first.getByRole('button', { name: 'Remove imported records' }).click();
  await first.getByRole('button', { name: /^Remove 9 records/ }).click();
  await expect(first).toContainText('Removed');
  await view(page, 29.7520, -95.3600, 17.05);
  await expect.poll(() => drawnNames(page)).not.toContain('NET-FIBER-1');
  await openPanel(page, 'Layers');
  await expect(panel(page).getByText(/no connected source has them. That does not mean there are none underground/).first()).toBeVisible();

  expect(errors).toEqual([]);
});

test('public reference data comes in for review as estimated, unverified, attributed records', async ({ page }) => {
  test.setTimeout(90_000);
  // The server proxy is mocked here (no network in tests); its own tests cover the real request rules.
  await page.route('**/api/gis/public', (r) => (r.request().postDataJSON()?.action === 'catalog' ? r.fulfill({ json: { sources: [], unconnected: [] } }) : r.fulfill({ json: {
    name: 'EIA natural gas pipelines', truncated: false, url: 'https://geo.dot.gov/server/rest/services/hosted/Natural_Gas_Pipelines_US_EIA/FeatureServer/0',
    attribution: 'U.S. Energy Information Administration (EIA)', license: 'U.S. government public data', note: 'Regional-scale map. Never use it to locate a pipe.',
    features: [{ type: 'Feature', properties: { typepipe: 'Interstate', operator: 'Test Pipeline Co (fictional)', status: 'Operating' }, geometry: { type: 'LineString', coordinates: [[-95.40, 29.75], [-95.35, 29.76]] } }],
  } })));
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Mapping & GIS' }).first().click();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await railBtn(page, 'Data sources').click();
  await panel(page).locator('.gcard').filter({ hasText: 'Natural gas transmission pipelines' }).getByRole('button', { name: 'Load for the visible area' }).click();

  // Lands in the import review with honest defaults, nothing saved yet.
  await expect(panel(page).locator('.badge', { hasText: 'Public dataset' })).toBeVisible();
  await expect(panel(page).getByText('Regional-scale map. Never use it to locate a pipe.')).toBeVisible();
  await expect(panel(page).getByLabel('Import as')).toHaveValue('gas');
  await expect(panel(page).getByLabel('How the positions were collected *')).toHaveValue('public_dataset');
  await expect(panel(page).getByLabel('Position status')).toHaveValue('estimated');
  await expect(panel(page).getByLabel('Attribution / license')).toHaveValue('U.S. Energy Information Administration (EIA)');
  await expect(panel(page).getByLabel('Position status').locator('option[value="field_verified"]')).toHaveCount(0);
  await panel(page).getByRole('button', { name: /^Import 1 record/ }).click();

  await view(page, 29.755, -95.375, 17.2);
  const hit = await screenOf(page, -95.375, 29.755);
  await page.mouse.click(hit.x, hit.y);
  const facts = panel(page).locator('.gfacts').first();
  await expect(facts).toContainText('Public dataset');
  await expect(facts).toContainText('U.S. Energy Information Administration (EIA) · U.S. government public data');
  await expect(facts).toContainText('Never');
  await expect(panel(page).getByRole('region', { name: 'Verification' })).toContainText('Estimated'); // imported as estimated
  await expect(panel(page)).toContainText('Test Pipeline Co (fictional) gas');
});

test('public records load automatically for the area on screen, with their source, and a failing source does not stop the others', async ({ page }) => {
  test.setTimeout(90_000);
  // Mocked public data service (no network in tests). The source and records are fictional.
  const tileBox = (z: number, x: number, y: number) => {
    const n = 2 ** z; const lat = (j: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / n))) * 180) / Math.PI;
    return [(x / n) * 360 - 180, lat(y + 1), ((x + 1) / n) * 360 - 180, lat(y)];
  };
  const layer = (id: string, title: string, l: string, geometry: string) => ({ id, title, layer: l, noun: title, geometry, adapter: 'arcgis', url: `https://example.invalid/${id}`, tileZoom: 16, minZoom: 15.5, coverage: [-96, 29, -95, 30] });
  const source = {
    id: 'test-city', provider: 'Test City Public Works (fictional)', name: 'Test City water system (fictional)', homepage: 'https://example.invalid', class: 'official_record', confidence: 'recorded',
    contents: 'Water mains and hydrants', coverageLabel: 'Test City', geometry: 'Lines and points', license: 'Test license', attribution: 'Test City (fictional)', updated: '2025-02',
    crs: 'WGS 84', accuracy: 'Not stated by the publisher', limitations: 'General reference only; verify before digging.', access: 'Public REST',
    layers: [layer('t-main', 'Water mains', 'water', 'line'), layer('t-broken', 'Valves', 'water', 'point')],
  };
  const tileCalls: string[] = [];
  await page.route('**/api/gis/public', (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'catalog') return r.fulfill({ json: { sources: [source], unconnected: [{ id: 'npms', provider: 'PHMSA', name: 'NPMS', homepage: 'https://example.invalid', status: 'restricted', contents: 'Pipelines', reason: 'Released only to officials and operators.' }] } });
    if (b.action === 'discover') return r.fulfill({ json: { cell: [0, 0, 0, 0], layers: [] } });
    if (b.action === 'tile') {
      tileCalls.push(`${b.z}/${b.x}/${b.y}`);
      const [w, s2, e, n] = tileBox(b.z, b.x, b.y); const cy = (s2 + n) / 2;
      const results: Record<string, unknown> = {};
      if (b.layers.includes('t-main')) results['t-main'] = { truncated: false, fetchedAt: '2026-12-13T10:00:00Z', records: [{ id: `t-main:${b.x}-${b.y}`, layer: 'water', noun: 'Water main', name: `Main ${b.x}-${b.y}`, label: '8" water main', g: { t: 'l', c: [[w + (e - w) * 0.1, cy], [w + (e - w) * 0.9, cy]] }, a: { Diameter: '8 in' } }] };
      if (b.layers.includes('t-broken')) results['t-broken'] = { records: [], truncated: false, fetchedAt: '2026-12-13T10:00:00Z', error: 'The service did not answer.' };
      return r.fulfill({ json: { z: b.z, x: b.x, y: b.y, results } });
    }
    return r.fulfill({ status: 400, json: { error: 'unexpected' } });
  });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Mapping & GIS' }).first().click();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await openPanel(page, 'Layers');

  // Neighborhood zoom: the source covers the area but needs street level. Nothing more is requested here.
  await view(page, 29.76, -95.37, 13);
  await expect(panel(page).locator('.grefsrc', { hasText: 'Test City water system (fictional)' })).toContainText('Zoom in to load');
  // (The opening street-level view may already have asked for tiles; nothing more is requested at this zoom.)
  const atNeighborhood = tileCalls.length;
  await page.waitForTimeout(800);
  expect(tileCalls).toHaveLength(atNeighborhood);

  // Street level: records arrive with no button, the failing layer is reported, the other still draws.
  await view(page, 29.76199, -95.36957, 17.2); // centered on a test line; utilities are drawn from the 100 ft scale
  await expect(page.locator('.gisx__chip', { hasText: /utilit(y|ies) in view/ })).toBeVisible({ timeout: 10_000 });
  const src = panel(page).locator('.grefsrc', { hasText: 'Test City water system (fictional)' });
  await expect(src).toContainText('in view');
  await expect(src).toContainText('Valves: The service did not answer. Other sources are unaffected.');
  await expect.poll(() => drawnNames(page)).toEqual(expect.arrayContaining([expect.stringMatching(/^ref:t-main:/)]));

  // Moving a little re-uses retrieved tiles instead of asking again for them.
  const before = tileCalls.length;
  await view(page, 29.76209, -95.36967, 17.2);
  await page.waitForTimeout(700);
  expect(tileCalls.length).toBe(before);

  // Selecting a public record shows its source, status and limits, read-only.
  const name = (await drawnNames(page)).find((x) => x.startsWith('ref:t-main:'))!;
  const [x, y] = name.slice('ref:t-main:'.length).split('-').map(Number);
  const [w, s2, e, n] = tileBox(16, x, y);
  await view(page, (s2 + n) / 2, (w + e) / 2, 17);
  const hit = await screenOf(page, (w + e) / 2, (s2 + n) / 2);
  await page.mouse.click(hit.x, hit.y);
  await expect(page.locator('.gisx__phead h2')).toHaveText('Utility details');
  const facts = panel(page).locator('.gfacts').first();
  await expect(facts).toContainText('Water main');
  await expect(facts).toContainText('Test City Public Works (fictional)');
  await expect(facts).toContainText('Records-based');
  await expect(facts).toContainText('Retrieved');
  // Only stated fields: no "Unknown", "Not reviewed" or "not stated" rows.
  await expect(facts).not.toContainText(/Unknown|Not reviewed|Not stated/);
  // Source class, limits and validation checks stay available, collapsed.
  await panel(page).getByText('About this source and its accuracy').click();
  await expect(panel(page)).toContainText('Published by the owning agency');
  const verify = panel(page).getByRole('region', { name: 'Verification' });
  await expect(verify).toContainText('Records-based');
  await expect(verify).toContainText('No documented field verification.');
  await verify.getByText(/Validation checks/).click();
  await expect(verify).toContainText('Within source coverage');
  await expect(verify).toContainText('Missing: material, install date, depth.');
  await expect(panel(page)).toContainText('General reference only; verify before digging.');
  await expect(panel(page).getByRole('button', { name: /Delete|Move|Edit shape/ })).toHaveCount(0);

  // The catalog lists connected sources and why others are not connected.
  await openPanel(page, 'Data sources');
  await expect(panel(page)).toContainText('Connected public sources (1)');
  await expect(panel(page)).toContainText('Released only to officials and operators.');
});

test('a GeoPackage in Texas State Plane feet imports per table and lands at the right place', async ({ page }) => {
  test.setTimeout(90_000);
  await page.route('**/api/gis/public', (r) => r.fulfill({ json: { sources: [], unconnected: [] } }));
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Mapping & GIS' }).first().click();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await openPanel(page, 'Import');
  await panel(page).locator('input[type=file]').setInputFiles(fixture('test-network.gpkg'));
  await expect(panel(page)).toContainText('GeoPackage');
  await expect(panel(page)).toContainText('Read 2 tables: water_mains (300), hydrants (4)');
  await expect(panel(page)).toContainText('Not imported: survey_tiles (tiles');
  // Asset types per table, like a ZIP of several shapefiles.
  await expect(panel(page).getByLabel('Type field')).toHaveValue('source_layer');
  await expect(panel(page).getByLabel('Import "water_mains" as')).toHaveValue('water');
  await panel(page).getByLabel('Import "hydrants" as').selectOption('water');
  await panel(page).getByLabel('Source description *').fill('Test GeoPackage (fictional)');
  await panel(page).getByLabel('How the positions were collected *').selectOption('owner_record');
  await panel(page).getByRole('button', { name: /^Import 303 records/ }).click();
  await expect(panel(page).getByRole('status')).toContainText('Imported 303 records');
  await view(page, 29.75, -95.3695, 18);
  await expect.poll(() => drawnNames(page)).toEqual(expect.arrayContaining(['TEST-WM-1']));
});

test('Analyze finds records within a distance of a picked point, draws the buffer, and exports with source metadata', async ({ page }) => {
  test.setTimeout(120_000);
  await page.route('**/api/gis/public', (r) => r.fulfill({ json: { sources: [], unconnected: [] } }));
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Mapping & GIS' }).first().click();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  // Fictional GeoPackage: east-west mains every 0.0001° of latitude (about 11 m apart) from 29.75 N.
  await openPanel(page, 'Import');
  await panel(page).locator('input[type=file]').setInputFiles(fixture('test-network.gpkg'));
  await panel(page).getByLabel('Import "hydrants" as').selectOption('water');
  await panel(page).getByLabel('Source description *').fill('Test GeoPackage (fictional)');
  await panel(page).getByLabel('How the positions were collected *').selectOption('owner_record');
  await panel(page).getByRole('button', { name: /^Import 303 records/ }).click();
  await expect(panel(page).getByRole('status')).toContainText('Imported 303 records');
  await view(page, 29.75004, -95.3695, 19);

  await openPanel(page, 'Analyze');
  await panel(page).getByLabel('Search distance').fill('5');
  await panel(page).getByRole('button', { name: 'm', exact: true }).click();
  await panel(page).getByRole('button', { name: 'Pick a point' }).click();
  // 0.00003° north of main 1 (≈3.3 m) and 0.00007° south of main 2 (≈7.8 m).
  const at = await screenOf(page, -95.3695, 29.75003);
  await page.mouse.click(at.x, at.y);
  await panel(page).getByRole('button', { name: 'Find records' }).click();
  const results = panel(page).getByRole('region', { name: 'Analysis results' });
  await expect(results).toContainText('1 record within 16 ft (5 m) of a point on the map');
  await expect(results.getByRole('button', { name: /TEST-WM-1\b/ })).toContainText('11 ft (3 m)');
  await expect(results.getByRole('button', { name: /TEST-WM-1\b/ })).toContainText('Owner provided');
  // The buffer is on the map and the found record is highlighted.
  const onMap = () => page.evaluate(() => ({
    buffer: window.__ractifyMap!.queryRenderedFeatures({ layers: ['qshape-pt'] }).length,
    hl: window.__ractifyMap!.queryRenderedFeatures({ layers: ['line-hl'] }).map((f) => String(f.properties.tip)).filter((t) => /TEST-WM-1</.test(t)).length,
  }));
  await expect.poll(onMap).toEqual({ buffer: 1, hl: expect.any(Number) });
  expect((await onMap()).hl).toBeGreaterThan(0);

  await panel(page).getByLabel('Search distance').fill('10');
  await panel(page).getByRole('button', { name: 'Pick a point' }).click();
  await page.mouse.click(at.x, at.y);
  await panel(page).getByRole('button', { name: 'Find records' }).click();
  await expect(results).toContainText('2 records within 33 ft (10 m)');
  const dl = page.waitForEvent('download');
  await results.getByRole('button', { name: 'GeoJSON' }).click();
  const file = JSON.parse(await (await (await dl).createReadStream()).toArray().then((c) => Buffer.concat(c).toString()));
  expect(file.features.map((f: { properties: { name: string } }) => f.properties.name)).toEqual(['TEST-WM-1', 'TEST-WM-2']);
  const p = file.features[0].properties;
  expect(p.distance_m).toBeGreaterThan(3.2); expect(p.distance_m).toBeLessThan(3.45);
  expect(p).toMatchObject({ classification: 'Customer / owner provided', source: 'Test GeoPackage (fictional)', crs: 'EPSG:4326 (WGS 84)', asce_38_quality_level: null, verification: 'Not field verified' });
  expect(p.attributes).toMatchObject({ diameter_in: '8' });
});

test('map service layers: a tile service is drawn, reordered and removed; keys in addresses are refused; coordinates switch systems', async ({ page }) => {
  test.setTimeout(90_000);
  await page.route('**/api/gis/public', (r) => r.fulfill({ json: { sources: [], unconnected: [] } }));
  let tiles = 0;
  // A transparent 1x1 PNG stands in for the provider's tiles (no network in tests).
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  await page.route('https://tiles.test-provider.example/**', (r) => { tiles++; return r.fulfill({ body: png, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } }); });
  await page.route('https://wms.no-cors.example/**', (r) => r.abort());
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Mapping & GIS' }).first().click();
  await expect(page.locator('.map-canvas canvas')).toBeVisible({ timeout: 15_000 });
  await openPanel(page, 'Layers');
  const sec = panel(page).getByRole('region', { name: 'Map service layers' });
  await sec.getByRole('button', { name: 'Add' }).click();
  await sec.getByRole('button', { name: 'WMTS / XYZ tiles' }).click();
  await sec.getByLabel('Service address').fill('https://tiles.test-provider.example/tile/{z}/{y}/{x}?api_key=secret');
  await sec.getByRole('button', { name: 'Add layer' }).click();
  await expect(sec.getByRole('alert')).toContainText('key, token or password');
  await sec.getByLabel('Service address').fill('https://tiles.test-provider.example/tile/{z}/{y}/{x}');
  await sec.getByLabel('Name on the map').fill('Test flood zones');
  await sec.getByRole('button', { name: 'Add layer' }).click();
  await expect(sec.getByRole('button', { name: 'Hide Test flood zones' })).toBeVisible();
  await view(page, 29.76, -95.37, 14);
  await expect.poll(() => tiles).toBeGreaterThan(0);
  const order = () => page.evaluate(() => (window.__ractifyMap as unknown as { getStyle: () => { layers: { id: string }[] } }).getStyle().layers.map((l) => l.id).filter((id) => id === 'base' || id.startsWith('ov-') || id === 'poly-fill'));
  expect((await order()).map((id) => id.replace(/^ov-.*/, 'ov'))).toEqual(['base', 'ov', 'poly-fill']); // over the basemap, under the records

  // A WMS that refuses browser access is explained, not silently broken.
  await sec.getByRole('button', { name: 'Add' }).click();
  await sec.getByRole('button', { name: 'WMS', exact: true }).click();
  await sec.getByLabel('Service address').fill('https://wms.no-cors.example/wms');
  await sec.getByRole('button', { name: 'Read layer list' }).click();
  await expect(sec.getByRole('alert')).toContainText('does not allow other websites to use it (CORS)');
  await sec.getByRole('button', { name: 'Cancel' }).click();

  await sec.getByRole('button', { name: 'Hide Test flood zones' }).click();
  await expect.poll(async () => (await order()).some((id) => id.startsWith('ov-'))).toBe(false);
  await sec.getByRole('button', { name: 'Remove Test flood zones' }).click();
  await expect(sec.getByRole('button', { name: 'Hide Test flood zones' })).toHaveCount(0);

  // Coordinate readout: WGS 84 → DMS → Texas South Central State Plane.
  const coords = page.locator('.map-coords');
  const c = await screenOf(page, -95.37, 29.76);
  await page.mouse.move(c.x - 40, c.y - 40); await page.mouse.move(c.x, c.y, { steps: 4 });
  await expect(coords).toContainText(/29\.76\d{4}, -95\.37\d{4}/);
  await coords.click(); await page.mouse.move(c.x - 40, c.y - 40); await page.mouse.move(c.x, c.y, { steps: 4 });
  await expect(coords).toContainText(/29°45′\d\d\.\d\d″N 95°22′\d\d\.\d\d″W/);
  await coords.click(); await page.mouse.move(c.x - 40, c.y - 40); await page.mouse.move(c.x, c.y, { steps: 4 });
  await expect(coords).toContainText('Web Mercator');
  await coords.click(); await page.mouse.move(c.x - 40, c.y - 40); await page.mouse.move(c.x, c.y, { steps: 4 });
  await expect(coords).toContainText(/NAD83 Texas South Central.*E 31\d{5}\.\d\d N 138\d{5}\.\d\d ftUS/);
});
