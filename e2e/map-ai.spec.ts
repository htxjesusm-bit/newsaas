import { expect, test, type Page } from '@playwright/test';
import { composeReport } from '../api/_lib/addressReport';

/**
 * The map's AI panel for a signed-in company (simulated Supabase, second dev server): an address is answered with its
 * full report, an unclear one with the places it may be. The server's side is tested in api/ai/assistant.test.ts.
 */
test.use({ baseURL: 'http://localhost:5175', actionTimeout: 15_000, viewport: { width: 1440, height: 900 } });

const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = () => { const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp, role: 'authenticated' })}.c2ln`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user }; };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const LABEL = '700 N Broadway, Denver, Colorado, 80203', OTHER = '700 S Broadway, Denver, Colorado, 80209';
const REPORT = composeReport({
  at: [39.7282, -104.9868], today: '2026-12-28', label: LABEL, property: null, place: { city: 'Denver', county: 'Denver County', state: 'Colorado', code: 'CO', crossing: 'N Broadway & E 7th Ave' }, owners: null,
  closest: { closest: {}, silent: [] }, companies: null, homes: null, water: null, soil: [{ label: 'Soil', value: 'Clay to 6.5 ft' }], flood: null, tanks: null,
});

async function signedIn(page: Page, answer: (question: string) => object) {
  await page.addInitScript((s) => localStorage.setItem('sb-fake-auth-token', s), JSON.stringify(session()));
  await page.route('https://fake.supabase.test/**', (r) => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: cors })
    : r.fulfill({ headers: cors, json: r.request().url().includes('/company_members') ? [{ company_id: 'c1', role: 'owner', companies: { id: 'c1', name: 'Lee Fiber', logo_url: null, settings: {} } }] : r.request().url().includes('/user') ? user : [] }));
  await page.route('**/api/**', (r) => {
    const u = new URL(r.request().url());
    if (!u.pathname.startsWith('/api/') || r.request().resourceType() === 'script') return r.fallback(); // the dev server's own modules
    if (u.pathname === '/api/auth/session') return r.fulfill({ json: session() });
    if (u.pathname === '/api/billing/status') return r.fulfill({ json: { role: 'owner', hasAccess: true, access: 'subscription', canManage: true, payments: [], subscription: null } });
    if (u.pathname === '/api/ai/assistant') return r.fulfill({ json: r.request().method() === 'GET' ? { configured: true, enabled: true, canManage: true, research: { configured: true } } : answer(r.request().postDataJSON().question) });
    return r.fulfill({ json: {} });
  });
}

test('an unclear address offers its places; the one clicked is answered with its full report', async ({ page }) => {
  const asked: string[] = [];
  await signedIn(page, (question) => {
    asked.push(question);
    return question.includes(LABEL) ? { answer: 'No gas line is on public record here. Xcel Energy serves the address.', sources: [], report: REPORT }
      : { answer: 'Do you mean north or south Broadway?', sources: [], choices: [OTHER, LABEL].map((label) => ({ label, question: `gas near ${label}` })) };
  });
  await page.goto('/mapping');
  await page.getByRole('button', { name: 'AI', exact: true }).click({ timeout: 30_000 });
  await page.getByLabel('Ask the AI about the map').fill('gas near 700 broadway denver');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  const which = page.getByRole('group', { name: 'Which place do you mean?' });
  await expect(which.getByRole('button')).toHaveCount(2);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/map-ai-choices.png` });
  await which.getByRole('button', { name: LABEL }).click();
  await expect.poll(() => asked[1]).toBe(`gas near ${LABEL}`);
  const log = page.locator('.gai__log');
  await expect(log.getByRole('heading', { name: LABEL })).toBeInViewport(); // the answer is read from its top, not from its last line
  await expect(log.getByText('Xcel Energy serves the address')).toBeVisible();
  for (const part of ['Summary', 'Closest pipes and lines on public record', 'Ground conditions', 'Before you dig in Colorado']) await expect(log.getByRole('heading', { name: part })).toHaveCount(1);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/map-ai-report.png` });
});
