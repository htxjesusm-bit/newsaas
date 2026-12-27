import { expect, test, type Page, type Route } from '@playwright/test';
import { test as operatorTest } from './operator';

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
  verification: 'Records-based', trust: 'source_reported', confidence: 'As published by the source.', missing: ['depth', 'owner'], attributes: { 'Utility type': 'water', Diameter: '12 in', Material: 'DI' },
};

async function mockServer(page: Page, opts: { enabled?: boolean; configured?: boolean; questions?: unknown[]; actions?: unknown[] } = {}) {
  await page.route('**/api/ai/assistant**', async (route: Route) => {
    const req = route.request();
    if (req.method() === 'GET' && req.url().includes('check=openai')) return route.fulfill({ json: { ok: false, model: 'gpt-test', steps: [{ step: 'API key', ok: true, detail: 'Accepted. 3 GPT models available to this account.' }, { step: 'Model', ok: false, detail: 'gpt-test is not in this account\'s model list.' }], models: ['gpt-a', 'gpt-b'] } });
    if (req.method() === 'GET' && req.url().includes('usage=1')) return route.fulfill({ json: { usage: { questions30d: 12, questions24h: 2, failed30d: 1, inputTokens30d: 50000, outputTokens30d: 9000, dailyLimit: 200 } } });
    if (req.method() === 'GET') return route.fulfill({ json: { configured: opts.configured ?? true, enabled: opts.enabled ?? true, canManage: true, research: { configured: opts.configured ?? true } } });
    const body = req.postDataJSON();
    opts.questions?.push(body);
    const lines = [
      { type: 'status', text: 'Planning the research' },
      { type: 'tool', tool: 'search_utilities', label: 'Searching utility records within 80 m', state: 'start' },
      { type: 'tool', tool: 'search_utilities', label: 'Searching utility records within 80 m', state: 'done', summary: '1 utility record within 80 m' },
      { type: 'web', query: 'Houston water main records' },
      { type: 'done', answer: 'One water main is mapped nearby [r1].\n- It is 70 ft away [r1]\n- Depth is not on record.', results: [RESULT], cited: ['r1'], web: [{ url: 'https://example.com/page', title: 'Example page' }], tools: [], actions: opts.actions ?? [], area: { center: [29.7589, -95.3677], radiusM: 150, label: '901 Bagby St, Houston, Texas, 77002' } },
    ];
    return route.fulfill({ status: 200, headers: { 'content-type': 'application/x-ndjson' }, body: lines.map((l) => JSON.stringify(l)).join('\n') + '\n' });
  });
}

test('research page: ask, progress, cited answer, result card with source and trust, history, then show on map', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const questions: unknown[] = [];
  await mockServer(page, { questions });
  await page.goto('/');
  await page.getByRole('link', { name: 'Ractify AI' }).first().click();
  await expect(page).toHaveURL(/\/ai$/);
  await expect(page.getByRole('heading', { name: 'Ask what lies beneath', exact: true })).toBeVisible();

  await page.getByRole('button', { name: /Find underground fiber near 901 Bagby/ }).click();
  await expect(page.getByText('One water main is mapped nearby')).toBeVisible();
  expect((questions[0] as { mode: string; question: string }).mode).toBe('research');
  // The answer is a report: summary, records by utility in a table, what is missing, sources.
  await expect(page.getByRole('region', { name: 'Summary' })).toContainText('It is 70 ft away');
  const records = page.getByRole('region', { name: 'Records found' });
  await expect(records.getByRole('button', { name: /^Water 1 record/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(records.getByRole('row', { name: /Test main 1/ })).toContainText('69 ft');
  await expect(records.getByRole('button', { name: /69 ft\s*12 in ductile iron water main/ })).toBeVisible();
  // A number in the summary opens the record behind it.
  await page.getByRole('region', { name: 'Summary' }).getByRole('button', { name: 'Show result 1' }).first().click();
  await expect(records.getByText('Published record').last()).toBeVisible();
  await expect(records.locator('.rpt-detail')).toContainText('depth, owner');
  await expect(page.getByRole('region', { name: 'Before you dig' })).toContainText('Depth is unknown for this record');
  await expect(page.getByRole('region', { name: 'Sources' })).toContainText('Test Utility');
  const file = page.waitForEvent('download');
  await records.getByRole('button', { name: 'Spreadsheet' }).click();
  expect((await file).suggestedFilename()).toMatch(/^ractify-research-.*\.csv$/);
  await expect(page.getByText('Research steps (2)')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Example page' })).toBeVisible();

  // Follow-up sends the earlier question and answer, and the area searched, so "only aerial" needs no address.
  await page.getByLabel('Research question').fill('Show me only aerial fiber');
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await expect(page.locator('.rsx-q')).toHaveCount(2);
  const second = questions[1] as { history: { role: string; content: string }[] };
  expect(second.history.map((h) => h.role)).toEqual(['user', 'assistant']);
  expect((questions[1] as { area: unknown }).area).toEqual({ center: [29.7589, -95.3677], radiusM: 150, label: '901 Bagby St, Houston, Texas, 77002' });
  expect((questions[0] as { area?: unknown }).area).toBeUndefined();

  // History survives a reload (this browser, this company and user).
  await page.reload();
  await expect(page.locator('.rsx-q')).toHaveCount(2);
  await page.getByRole('button', { name: /History \(1\)/ }).click();
  await expect(page.getByRole('list', { name: 'Research history' })).toContainText('Find underground fiber near 901 Bagby');

  // Show on map: the map opens with the result drawn and the Research panel open.
  await page.getByRole('button', { name: 'Water main: Test main 1: details' }).first().click();
  await page.getByRole('button', { name: 'Show on map' }).first().click();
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
  await expect(page.getByText('Ractify AI is temporarily unavailable. Please try again soon.')).toBeVisible();
});

test('agent actions: the map moves at once in the map panel, page buttons navigate, the chosen focus is sent', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const questions: unknown[] = [];
  await mockServer(page, { questions, actions: [{ type: 'map_view', center: [29.7604, -95.3698], zoom: 18, label: 'Map: City Hall' }, { type: 'navigate', to: '/ai/setup', label: 'Open AI setup' }] });
  await page.goto('/mapping');
  await page.waitForFunction(() => !!(window as unknown as { __ractifyMap?: { getLayer: (id: string) => unknown } }).__ractifyMap?.getLayer('rs-line'), undefined, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Research', exact: true }).first().click();
  await page.getByRole('radio', { name: 'Bore planning' }).click();
  await page.getByLabel('Research question').fill('Check this route');
  await page.getByLabel('Research question').press('Enter');
  await expect(page.getByText('One water main is mapped nearby')).toBeVisible();
  expect((questions[0] as { focus: string }).focus).toBe('bore');
  await expect.poll(() => page.evaluate(() => { const m = (window as unknown as { __ractifyMap: { getCenter: () => { lat: number; lng: number }; getZoom: () => number } }).__ractifyMap; const c = m.getCenter(); return [+c.lat.toFixed(4), +c.lng.toFixed(4), Math.round(m.getZoom())]; }), { timeout: 15_000 }).toEqual([29.7604, -95.3698, 18]);
  await page.getByRole('group', { name: 'Suggested actions' }).or(page.getByLabel('Suggested actions')).getByRole('button', { name: 'Open AI setup' }).click();
  await expect(page).toHaveURL(/\/ai\/setup$/);
});

test('Ask Ractify uses the research agent: a drawer on other pages, the Research panel on the map', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const questions: unknown[] = [];
  await mockServer(page, { questions });
  await page.goto('/account');
  await page.getByRole('button', { name: 'Ask Ractify AI' }).click();
  const drawer = page.getByRole('dialog', { name: 'Ractify AI' });
  await drawer.getByLabel('Research question').fill('Water mains near 901 Bagby St, Houston?');
  await drawer.getByLabel('Research question').press('Enter');
  await expect(drawer.getByText('One water main is mapped nearby')).toBeVisible();
  expect((questions[0] as { mode: string }).mode).toBe('research');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ask-drawer.png` });
  await drawer.getByRole('button', { name: 'Water main: Test main 1: details' }).click();
  await drawer.getByRole('button', { name: 'Show on map' }).first().click();
  await expect(page).toHaveURL(/\/mapping/);
  await expect(drawer).toHaveCount(0);
  await expect(page.getByRole('button', { name: /1 research result on map/ })).toBeVisible({ timeout: 20_000 });

  await page.goto('/mapping');
  await page.getByRole('button', { name: 'Ask Ractify AI' }).click();
  await expect(page.getByRole('dialog', { name: 'Ractify AI' })).toHaveCount(0);
  await expect(page.getByLabel('Research question')).toBeVisible();
  await expect(page).not.toHaveURL(/ask=/);
});

test('AI setup for a customer: on, nothing to set up, and nothing about the provider account', async ({ page }) => {
  await mockServer(page);
  await page.goto('/ai/setup');
  await expect(page.getByText('There is nothing to set up.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn off for my company' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Test OpenAI connection' })).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/API key|token/i);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ai-setup.png` });
});

operatorTest('AI setup: OpenAI connection test and usage for Ractify administrators', async ({ page }) => {
  await mockServer(page);
  await page.goto('/ai/setup');
  await expect(page.getByText(/Last 30 days: 12 research questions \(1 failed\)/)).toBeVisible();
  await page.getByRole('button', { name: 'Test OpenAI connection' }).click();
  await expect(page.getByText('Accepted. 3 GPT models available to this account.')).toBeVisible();
  await expect(page.getByText(/Models on this account: gpt-a, gpt-b/)).toBeVisible();
});
