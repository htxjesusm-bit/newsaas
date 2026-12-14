import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * AI research agent UI: the Research page and the map's Research panel. The server is mocked here (the stream format
 * of api/_lib/research/serve.ts); the agent itself is tested in api/_lib/research/research.test.ts.
 * The record below is a fictional test sample, not a real utility.
 */
test.use({ actionTimeout: 10_000 });

const RESULT = {
  id: 'r1', kind: 'utility', title: 'Water main: Test main 1', subtitle: '12" DI water main', location: '29.75890, -95.36770',
  geometry: { kind: 'line', path: [[29.7589, -95.3690], [29.7589, -95.3660]] }, distanceM: 21, dates: [{ label: 'In service', value: '1998-06-01' }],
  organization: 'Test Utility', sourceName: 'Test source: Water mains', sourceUrl: 'https://example.com/water', lastUpdated: '2026-12-01', retrievedAt: new Date().toISOString(),
  verification: 'Records-based', trust: 'source_reported', confidence: 'As published by the source.', missing: ['depth', 'owner'], attributes: { Diameter: '12 in', Material: 'DI' },
};

async function mockServer(page: Page, opts: { enabled?: boolean; configured?: boolean; questions?: unknown[] } = {}) {
  await page.route('**/api/ai/assistant**', async (route: Route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fulfill({ json: { configured: false, enabled: opts.enabled ?? true, canManage: true, research: { configured: opts.configured ?? true, sam: false } } });
    const body = req.postDataJSON();
    opts.questions?.push(body);
    const lines = [
      { type: 'status', text: 'Planning the research' },
      { type: 'tool', tool: 'search_utilities', label: 'Searching utility records within 80 m', state: 'start' },
      { type: 'tool', tool: 'search_utilities', label: 'Searching utility records within 80 m', state: 'done', summary: '1 utility record within 80 m' },
      { type: 'web', query: 'Houston water main records' },
      { type: 'done', answer: 'One water main is mapped nearby [r1].\n- It is 70 ft away [r1]\n- Depth is not on record.', results: [RESULT], cited: ['r1'], web: [{ url: 'https://example.com/page', title: 'Example page' }], tools: [] },
    ];
    return route.fulfill({ status: 200, headers: { 'content-type': 'application/x-ndjson' }, body: lines.map((l) => JSON.stringify(l)).join('\n') + '\n' });
  });
}

test('research page: ask, progress, cited answer, result card with source and trust, history, then show on map', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const questions: unknown[] = [];
  await mockServer(page, { questions });
  await page.goto('/');
  await page.getByRole('link', { name: 'Research agent' }).click();
  await expect(page).toHaveURL(/\/research$/);
  await expect(page.getByRole('heading', { name: 'Research', exact: true })).toBeVisible();

  await page.getByRole('button', { name: /utility records are near 901 Bagby/ }).click();
  await expect(page.getByText('One water main is mapped nearby')).toBeVisible();
  expect((questions[0] as { mode: string; question: string }).mode).toBe('research');
  const card = page.getByRole('article', { name: 'Water main: Test main 1' });
  await expect(card).toContainText('Source-reported');
  await expect(card).toContainText('Missing');
  await expect(card).toContainText('depth, owner');
  await expect(card.getByRole('link', { name: /Test source: Water mains/ })).toHaveAttribute('href', 'https://example.com/water');
  await expect(page.getByText('Research steps (2)')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Example page' })).toBeVisible();

  // Follow-up sends the earlier question and answer as context.
  await page.getByLabel('Research question').fill('Who owns it?');
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await expect(page.locator('.rsx-q')).toHaveCount(2);
  const second = questions[1] as { history: { role: string; content: string }[] };
  expect(second.history.map((h) => h.role)).toEqual(['user', 'assistant']);

  // History survives a reload (this browser, this company and user).
  await page.reload();
  await expect(page.locator('.rsx-q')).toHaveCount(2);
  await page.getByRole('button', { name: /History \(1\)/ }).click();
  await expect(page.getByRole('list', { name: 'Research history' })).toContainText('What utility records are near 901 Bagby');

  // Show on map: the map opens with the result drawn and the Research panel open.
  await page.getByRole('article', { name: 'Water main: Test main 1' }).first().getByRole('button', { name: 'Show on map' }).click();
  await expect(page).toHaveURL(/\/mapping/);
  await expect(page.getByRole('button', { name: /1 research result on map/ })).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ractifyMap?: { getSource: (id: string) => { serialize: () => { data: { features: unknown[] } } } | undefined } }).__ractifyMap?.getSource('research')?.serialize().data.features.length ?? -1), { timeout: 60_000 }).toBe(1);
});

test('map research panel: sends the map view, draws results on the map, clears them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const questions: unknown[] = [];
  await mockServer(page, { questions });
  await page.goto('/mapping');
  await page.waitForFunction(() => !!(window as unknown as { __ractifyMap?: { getLayer: (id: string) => unknown } }).__ractifyMap?.getLayer('rs-line'), undefined, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Research', exact: true }).first().click();
  await page.getByLabel('Research question').fill('What utilities are mapped in this area?');
  await page.getByLabel('Research question').press('Enter');
  await expect(page.getByText('One water main is mapped nearby')).toBeVisible();
  const view = (questions[0] as { view: { center: number[]; bounds: number[]; zoom: number } }).view;
  expect(view.center).toHaveLength(2);
  expect(view.bounds).toHaveLength(4);
  expect(view.zoom).toBeGreaterThan(0);
  await expect(page.getByRole('button', { name: /1 research result on map/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ractifyMap: { getSource: (id: string) => { serialize: () => { data: { features: unknown[] } } } } }).__ractifyMap.getSource('research').serialize().data.features.length)).toBe(1);
  await page.getByRole('button', { name: /1 research result on map/ }).click();
  await expect(page.getByRole('button', { name: /research result/ })).toHaveCount(0);
});

test('research is unavailable, with the reason, when AI is off or not configured', async ({ page }) => {
  await mockServer(page, { enabled: false });
  await page.goto('/research');
  await expect(page.getByText('AI is turned off for this company.')).toBeVisible();
  await expect(page.getByLabel('Research question')).toBeDisabled();
  await page.unrouteAll();
  await mockServer(page, { configured: false });
  await page.reload();
  await expect(page.getByText(/not set up on this server yet/)).toBeVisible();
});
