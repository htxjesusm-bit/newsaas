import { expect, test, type Page, type Route } from '@playwright/test';
import { test as operatorTest } from './operator';
import { composeReport } from '../api/_lib/addressReport';
import type { Near } from '../api/_lib/closest';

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

const AT: [number, number] = [29.7604, -95.3692];
/** A report made by the server's own composer from fixed facts. */
const REPORT = composeReport({
  at: AT, today: '2026-12-28', label: '901 Bagby St, Houston, TX 77002', property: null, place: { city: 'Houston', county: 'Harris County', state: 'Texas', code: 'TX', crossing: 'Bagby St & Walker St' },
  owners: [{ kind: 'electric', owners: [{ name: 'Test Electric', phone: '713-207-2222' }], source: 'HIFLD', asOf: '2022' }],
  closest: { closest: { sewer: { kind: 'sewer', distanceM: 30, provider: 'Test city', at: [29.7607, -95.3692], record: { id: 's:1', layer: 'sewer', noun: 'Sewer main', name: 'Sewer main', a: { Diameter: '10 in' }, g: { t: 'l', c: [[-95.37, 29.7607], [-95.368, 29.7607]] } } } as unknown as Near }, silent: [] },
  companies: { asOf: '2026-06-30', companies: [{ name: 'Test Fiber', copper: 0, cable: 0, fiber: 4 }] }, homes: null, water: null, soil: [{ label: 'Soil', value: 'Clay to 6.5 ft (Vamont soil)' }], flood: [{ label: 'Flood risk', value: 'Low risk (FEMA zone X)' }], tanks: [],
});

async function mockServer(page: Page, opts: { report?: boolean; choices?: object[]; aiDown?: boolean; none?: boolean; enabled?: boolean; configured?: boolean; questions?: unknown[]; actions?: unknown[] } = {}) {
  await page.route('**/api/ai/assistant**', async (route: Route) => {
    const req = route.request();
    if (req.method() === 'GET' && req.url().includes('check=openai')) return route.fulfill({ json: { ok: false, model: 'gpt-test', steps: [{ step: 'API key', ok: true, detail: 'Accepted. 3 GPT models available to this account.' }, { step: 'Model', ok: false, detail: 'gpt-test is not in this account\'s model list.' }], models: ['gpt-a', 'gpt-b'] } });
    if (req.method() === 'GET' && req.url().includes('usage=1')) return route.fulfill({ json: { usage: { questions30d: 12, questions24h: 2, failed30d: 1, inputTokens30d: 50000, outputTokens30d: 9000, dailyLimit: 200 } } });
    if (req.method() === 'GET') return route.fulfill({ json: { configured: opts.configured ?? true, enabled: opts.enabled ?? true, canManage: true, research: { configured: opts.configured ?? true } } });
    const body = req.postDataJSON();
    opts.questions?.push(body);
    const lines = [
      ...(opts.report ? [{ type: 'report', report: REPORT }] : []), ...(opts.choices ? [{ type: 'choices', choices: opts.choices }] : []),
      { type: 'status', text: 'Planning the research' },
      { type: 'tool', tool: 'search_utilities', label: 'Searching utility records within 80 m', state: 'start' },
      { type: 'tool', tool: 'search_utilities', label: 'Searching utility records within 80 m', state: 'done', summary: '1 utility record within 80 m' },
      { type: 'web', query: 'Houston water main records' },
      opts.aiDown ? { type: 'error', error: 'Ractify AI is temporarily unavailable. Please try again soon.' } : { type: 'done', ...(opts.report ? { reports: [REPORT] } : {}), ...(opts.choices ? { choices: opts.choices } : {}), answer: opts.none ? 'Which city is 2625 Farm to Market Road in?' : 'One water main is mapped nearby [r1].', results: opts.none ? [] : [RESULT], cited: opts.none ? [] : ['r1'], web: [{ url: 'https://example.com/page', title: 'Example page' }], tools: [], actions: opts.actions ?? [], area: { center: [29.7589, -95.3677], radiusM: 150, label: '901 Bagby St, Houston, Texas, 77002' } },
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
  await expect(page.getByRole('region', { name: 'Records found' })).toBeVisible();
  expect((questions[0] as { mode: string; question: string }).mode).toBe('research');
  // Records only: no summary, and the closest one first.
  await expect(page.getByText('One water main is mapped nearby')).toHaveCount(0);
  const records = page.getByRole('region', { name: 'Records found' });
  await expect(records.getByRole('button', { name: /^Water 1 record/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(records.getByRole('row', { name: /Test main 1/ })).toContainText('69 ft');
  await expect(records.getByRole('button', { name: /69 ft\s*12 in ductile iron water main/ })).toBeVisible();
  // The closest pipe opens its record in the table.
  await records.getByRole('button', { name: /69 ft\s*12 in/ }).click();
  await expect(records.getByText('Published record').last()).toBeVisible();
  await expect(records.locator('.rpt-detail')).toContainText('depth, owner');
  const file = page.waitForEvent('download');
  await records.getByRole('button', { name: 'Spreadsheet' }).click();
  expect((await file).suggestedFilename()).toMatch(/^ractify-research-.*\.csv$/);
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

test('an address is answered with its full report: the AI\'s sentence first, every detail, then all records in tables', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockServer(page, { report: true });
  await page.goto('/ai');
  await page.getByLabel('Research question').fill('901 Bagby St, Houston, TX 77002');
  await page.getByLabel('Research question').press('Enter');
  const report = page.getByRole('region', { name: 'Address report' }), part = (name: string) => report.getByRole('region', { name });
  await expect(report.getByRole('heading', { name: '901 Bagby St, Houston, TX 77002' })).toBeVisible();
  await expect(part('Summary')).toContainText('One water main is mapped nearby');
  await expect(part('Summary')).toContainText('Within 500 ft: sewer main (98 ft)');
  await expect(part('Closest pipes and lines on public record').locator('[data-kind=sewer]')).toContainText('10 in');
  await expect(part('Who serves this address').getByRole('link', { name: '713-207-2222' })).toBeVisible();
  await expect(part('Before you dig in Texas')).toContainText('800-344-8377');
  await expect(report.getByText(/^Data providers: Federal Communications Commission .*FEMA/)).toBeVisible();
  const records = page.getByRole('region', { name: 'Records found' });
  await expect(records.getByRole('row', { name: /Test main 1/ })).toBeVisible();
  if (process.env.SHOTS) { await page.setViewportSize({ width: 1440, height: 2300 }); await page.screenshot({ path: `${process.env.SHOTS}/ask-address.png` }); await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: `${process.env.SHOTS}/ask-address-phone.png`, fullPage: true }); await page.setViewportSize({ width: 1440, height: 900 }); }
  // The report is kept with the conversation, and its records open on the map.
  await page.reload();
  await expect(part('Ground conditions')).toContainText('Clay to 6.5 ft');
  await part('Closest pipes and lines on public record').getByRole('button', { name: 'Sewer main: show on the map' }).click();
  await expect(page).toHaveURL(/\/mapping/);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ractifyMap?: { getCenter: () => { lat: number } } }).__ractifyMap?.getCenter().lat), { timeout: 30_000 }).toBeCloseTo(29.7607, 3);
});

test('the report stays when the AI cannot answer', async ({ page }) => {
  await mockServer(page, { report: true, aiDown: true });
  await page.goto('/ai');
  await page.getByLabel('Research question').fill('901 Bagby St, Houston, TX 77002');
  await page.getByLabel('Research question').press('Enter');
  await expect(page.getByRole('alert')).toContainText('temporarily unavailable');
  await expect(page.getByRole('region', { name: 'Address report' })).toContainText('Clay to 6.5 ft');
});

test('the report is read from its top, and the answer that follows does not move the page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockServer(page);
  // The report comes at once, the AI's answer when the test says so.
  await page.addInitScript((report) => {
    const real = window.fetch;
    window.fetch = (url, init) => {
      if (!String(url).includes('/api/ai/assistant') || init?.method !== 'POST') return real(url, init);
      const line = (o: object) => new TextEncoder().encode(`${JSON.stringify(o)}\n`);
      return Promise.resolve(new Response(new ReadableStream({ start(c) {
        c.enqueue(line({ type: 'report', report }));
        (window as unknown as { answerNow: () => void }).answerNow = () => { c.enqueue(line({ type: 'done', answer: 'Test Electric serves this place.', reports: [report], results: [], cited: [], web: [], tools: [] })); c.close(); };
      } }), { headers: { 'content-type': 'application/x-ndjson' } }));
    };
  }, REPORT);
  await page.goto('/ai');
  await page.getByLabel('Research question').fill('901 Bagby St, Houston, TX 77002');
  await page.getByLabel('Research question').press('Enter');
  const report = page.getByRole('region', { name: 'Address report' }), dig = report.getByRole('heading', { name: 'Before you dig in Texas' });
  await expect(report.getByRole('heading', { name: '901 Bagby St, Houston, TX 77002' })).toBeInViewport();
  await dig.scrollIntoViewIfNeeded();
  await expect(dig).toBeInViewport();
  await page.evaluate(() => (window as unknown as { answerNow: () => void }).answerNow());
  await expect(report.getByRole('region', { name: 'Summary' })).toContainText('Test Electric serves this place.');
  await page.waitForTimeout(300);
  await expect(dig).toBeInViewport();
});

test('an address that fits two places offers both, and one click asks about it', async ({ page }) => {
  const questions: { question: string }[] = [], label = '700 N Broadway, Denver, Colorado, 80203';
  await mockServer(page, { questions, none: true, choices: [{ label: '700 S Broadway, Denver, Colorado, 80209', question: 'gas near 700 S Broadway, Denver, Colorado, 80209' }, { label, question: `gas near ${label}` }] });
  await page.goto('/ai');
  await page.getByLabel('Research question').fill('gas near 700 broadway denver');
  await page.getByLabel('Research question').press('Enter');
  const which = page.getByRole('group', { name: 'Which place do you mean?' });
  await expect(which.getByRole('button')).toHaveCount(2);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ask-choices.png` });
  await which.getByRole('button', { name: label }).click();
  await expect.poll(() => questions[1]?.question).toBe(`gas near ${label}`);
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
  await expect(page.getByRole('region', { name: 'Records found' })).toBeVisible();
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
  await expect(page.getByRole('region', { name: 'Records found' })).toBeVisible();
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
  await expect(drawer.getByRole('region', { name: 'Records found' })).toBeVisible();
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

test('with no records the AI speaks: here it asks which city', async ({ page }) => {
  await mockServer(page, { none: true });
  await page.goto('/ai');
  await page.getByLabel('Research question').fill('Water mains near 2625 Farm to Market Road');
  await page.getByLabel('Research question').press('Enter');
  await expect(page.getByRole('region', { name: 'Answer' })).toContainText('Which city is 2625 Farm to Market Road in?');
  await expect(page.getByRole('region', { name: 'Records found' })).toHaveCount(0);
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
