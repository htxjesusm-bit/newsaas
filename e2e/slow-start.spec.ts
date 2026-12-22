import { expect, test, type Page } from '@playwright/test';

/** Opening the app while the database is slow or silent (simulated Supabase, second dev server). The loading screen must always end. */
test.use({ baseURL: 'http://localhost:5175' });

const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = (left = 3600) => { const exp = Math.floor(Date.now() / 1000) + left; return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp, role: 'authenticated' })}.c2ln`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'httponly-cookie', user }; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const never = () => new Promise<void>(() => {});
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

/** `answer` decides, per request, how long the backend takes. */
async function backend(page: Page, answer: (what: string) => Promise<void>, left?: number) {
  const seen: string[] = []; const times: { what: string; at: number; company?: string }[] = [];
  await page.addInitScript((s) => { if (!localStorage.getItem('sb-fake-auth-token')) localStorage.setItem('sb-fake-auth-token', s); }, JSON.stringify(session(left)));
  await page.route('https://fake.supabase.test/**', async (r) => {
    const q = r.request(), what = new URL(q.url()).pathname.split('/').pop()!;
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    seen.push(what); times.push({ what, at: Date.now(), company: new URL(q.url()).searchParams.get('company_id')?.slice(3) }); await answer(what);
    if (what === 'user') return r.fulfill({ headers: cors, json: user });
    if (what === 'company_members') return r.fulfill({ headers: cors, json: [{ company_id: 'c1', role: 'owner', companies: { id: 'c1', name: 'Lee Fiber', logo_url: null, settings: {} } }] });
    return r.fulfill({ headers: cors, json: [] });
  });
  await page.route('**/api/**', async (r) => {
    const u = new URL(r.request().url());
    if (!u.pathname.startsWith('/api/')) return r.fallback();
    const what = u.pathname === '/api/auth/session' ? `auth-${u.searchParams.get('op')}` : u.pathname.slice(5);
    seen.push(what); times.push({ what, at: Date.now() }); await answer(what);
    if (what === 'auth-token') return r.fulfill({ json: session() });
    if (what === 'billing/status') return r.fulfill({ json: { hasAccess: false, canManage: true, subscription: null } });
    return r.fulfill({ json: {} });
  });
  return { seen, times };
}

test('a slow backend: calls overlap, so the app opens in a few answers, not eight', async ({ page }) => {
  const { seen, times } = await backend(page, () => wait(2000));
  await page.goto('/mapping');
  await expect(page.getByRole('heading', { name: 'Subscription required' })).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('#splash')).toBeHidden();
  // From the first question to the opened app (the dev server's own start is not counted): two rounds of 2 s. One after another takes 10 s.
  expect(Date.now() - times[0].at, JSON.stringify(times.map((t) => `${t.what} +${t.at - times[0].at}`))).toBeLessThan(6500);
  expect(seen.filter((w) => w === 'billing/status')).toHaveLength(1);
  expect(seen).not.toContain('user'); // the saved session already says who this is
});

test('somebody who comes back waits for the server once, and the map code loads meanwhile', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('app.activeCompanyId', 'c1'));
  const code: number[] = [];
  page.on('request', (r) => { if (/features\/mapping\/MappingPage/.test(r.url())) code.push(Date.now()); });
  const { times } = await backend(page, () => wait(3000));
  await page.goto('/mapping');
  await expect(page.getByRole('heading', { name: 'Subscription required' })).toBeVisible({ timeout: 25_000 });
  const took = Date.now() - times[0].at, log = JSON.stringify(times.map((t) => `${t.what} +${t.at - times[0].at}`));
  // Companies, records and subscription are asked for together: one round of 3 s, where one after another takes 6.
  for (const what of ['company_members', 'company_records', 'billing/status']) expect(times.find((t) => t.what === what)!.at - times[0].at, log).toBeLessThan(1500);
  expect(took, log).toBeLessThan(5500);
  expect(times.filter((t) => t.what === 'billing/status'), log).toHaveLength(1);
  expect(code[0] - times[0].at, log).toBeLessThan(3000); // before the first answer
});

test('the company opened is remembered; one that is no longer theirs is passed over', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('app.activeCompanyId')) localStorage.setItem('app.activeCompanyId', 'gone'); });
  const { times } = await backend(page, () => Promise.resolve());
  await page.goto('/mapping');
  await expect(page.getByText('for Lee Fiber')).toBeVisible({ timeout: 25_000 });
  expect(times.filter((t) => t.what === 'company_records').map((t) => t.company)).toContain('c1'); // its own records, not the other company's
  expect(await page.evaluate(() => localStorage.getItem('app.activeCompanyId'))).toBe('c1');
});

test('a silent database ends in a message with a way to try again', async ({ page }) => {
  test.setTimeout(90_000);
  let silent = true;
  await backend(page, (what) => (silent && what === 'company_members' ? never() : Promise.resolve()));
  await page.goto('/mapping');
  await expect(page.getByRole('alert')).toContainText('taking too long to answer', { timeout: 45_000 });
  await expect(page.locator('#splash')).toBeHidden();
  silent = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Subscription required' })).toBeVisible();
});

test('a silent sign-in service keeps the saved session and says what is wrong', async ({ page }) => {
  test.setTimeout(90_000);
  let silent = true;
  await backend(page, (what) => (silent && what === 'auth-token' ? never() : Promise.resolve()), -60);
  await page.goto('/mapping');
  await expect(page.getByRole('heading', { name: 'Ractify is not answering' })).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('#splash')).toBeHidden();
  await expect(page).toHaveURL(/\/mapping$/); // never thrown out to the sign-in page
  silent = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Subscription required' })).toBeVisible({ timeout: 20_000 });
});

test('a session the server refuses ends on the sign-in page at once, however slow the sign-in service is', async ({ page }) => {
  await backend(page, (what) => (what === 'auth-logout' ? never() : Promise.resolve()));
  await page.route('**/api/billing/status**', (r) => r.fulfill({ status: 401, json: { error: 'Your session is invalid or expired. Sign in again.' } }));
  await page.goto('/mapping');
  await expect(page.getByText('Your session ended. Please sign in again.')).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/signin/);
  await expect(page.locator('#splash')).toBeHidden();
});

test('signing out everywhere without an answer changes nothing and says so', async ({ page }) => {
  await backend(page, () => Promise.resolve());
  let works = false;
  await page.route('**/api/auth/session?*op=logout*', (r) => r.fulfill(works ? { status: 204 } : { status: 504, json: { msg: 'x' } }));
  await page.goto('/account');
  await page.evaluate(() => localStorage.setItem('app.draft.kept', '1'));
  await page.getByRole('button', { name: 'Sign out everywhere' }).click();
  await expect(page.getByText('nobody was signed out')).toBeVisible();
  await expect(page).toHaveURL(/\/account$/);
  expect(await page.evaluate(() => [localStorage.getItem('app.draft.kept'), !!localStorage.getItem('sb-fake-auth-token')])).toEqual(['1', true]); // unsaved work and the session are still there
  works = true;
  await page.getByRole('button', { name: 'Sign out everywhere' }).click();
  await expect(page).toHaveURL(/\/signin/);
  expect(await page.evaluate(() => [localStorage.getItem('app.draft.kept'), localStorage.getItem('sb-fake-auth-token')])).toEqual([null, null]);
});

test('a later check that gets no answer leaves the open app alone', async ({ page }) => {
  await backend(page, () => Promise.resolve());
  let ok = true, asked = 0;
  await page.route('**/api/billing/status**', (r) => { asked++; return ok ? r.fulfill({ json: { hasAccess: true, canManage: true, subscription: { status: 'active' } } }) : r.fulfill({ status: 503, json: { error: 'Unable to verify billing. Please try again.' } }); });
  await page.goto('/ai');
  await expect(page.locator('#splash')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Home' }).first()).toBeVisible();
  ok = false;
  const before = asked;
  // Coming back to the tab checks the subscription again.
  await expect.poll(async () => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); return asked; }, { timeout: 15_000 }).toBeGreaterThan(before);
  await page.waitForTimeout(500);
  await expect(page.getByRole('heading', { name: /verify your subscription/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Home' }).first()).toBeVisible();
});
