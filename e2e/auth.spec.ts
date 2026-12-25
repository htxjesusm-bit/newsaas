import { expect, test, type Page } from '@playwright/test';

/** Sign-up, sign-in and recovery against a simulated Supabase (second dev server, see playwright.config.ts). */
test.use({ baseURL: 'http://localhost:5175' });

const PW = 'Correct-Horse-42';
const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'pat@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: { first_name: 'Pat', last_name: 'Lee' }, created_at: '2026-01-01T00:00:00Z' };
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = () => { const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp, role: 'authenticated' })}.c2ln`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'httponly-cookie', user }; };

async function fakeSupabase(page: Page, opts: { signup?: 'session' | 'verify' | 'exists' } = {}) {
  const calls: { op: string; body: Record<string, unknown> }[] = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await page.route('https://fake.supabase.test/**', async (r) => {
    const q = r.request(), path = new URL(q.url()).pathname;
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (path.endsWith('/recover')) { calls.push({ op: 'recover', body: q.postDataJSON() }); return r.fulfill({ headers: cors, json: {} }); }
    if (path.endsWith('/user')) { if (q.method() === 'PUT') calls.push({ op: 'update', body: q.postDataJSON() }); return r.fulfill({ headers: cors, json: user }); }
    return r.fulfill({ headers: cors, json: [] });
  });
  await page.route('**/api/**', async (r) => {
    const q = r.request(), u = new URL(q.url());
    if (!u.pathname.startsWith('/api/')) return r.fallback();
    if (u.pathname !== '/api/auth/session') return r.fulfill({ json: {} });
    const op = u.searchParams.get('op') ?? '', body = (q.postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ op, body });
    if (op === 'signup') {
      if (opts.signup === 'exists') return r.fulfill({ status: 422, json: { code: 422, error_code: 'user_already_exists', msg: 'User already registered' } });
      return r.fulfill({ json: opts.signup === 'verify' ? user : session() });
    }
    if (op === 'token' && u.searchParams.get('grant_type') === 'password' && body.password !== PW) return r.fulfill({ status: 400, json: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' } });
    if (op === 'token') return r.fulfill({ json: session() });
    return r.fulfill({ status: 204 });
  });
  return calls;
}

async function fillSignUp(page: Page) {
  await page.getByLabel('First name').fill('Pat'); await page.getByLabel('Last name').fill('Lee');
  await page.getByLabel('Business name').fill('Lee Fiber');
  await page.getByLabel('Company type').selectOption({ index: 1 });
  await page.getByLabel('Work email').fill('pat@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.getByLabel('Confirm password').fill(PW);
  await page.getByRole('checkbox').check();
}
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); } };
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test('sign in: design, links, wrong password, success and staying signed in @mobile', async ({ page }, info) => {
  const calls = await fakeSupabase(page);
  await page.goto('/signin');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Launch Ractify');
  await expect(page.getByRole('link', { name: 'Get Ractify' })).toHaveAttribute('href', '/pricing');
  await expect(page.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '/forgot-password');
  await expect(page.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/home');
  await noSideScroll(page); await shot(page, `signin-${info.project.name}`);
  const pw = page.getByLabel('Password', { exact: true });
  await page.getByLabel('Work email').fill('pat@example.com'); await pw.fill('wrong');
  await page.getByRole('button', { name: 'Show password' }).click(); await expect(pw).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide password' }).click(); await expect(pw).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Launch Ractify', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Incorrect email or password.');
  await shot(page, `signin-error-${info.project.name}`);
  await pw.fill(PW); await page.getByRole('button', { name: 'Launch Ractify', exact: true }).click();
  await expect(page).not.toHaveURL(/signin/);
  expect(calls.filter((c) => c.op === 'token')).toHaveLength(2);
  await page.goto('/signin'); // already signed in: never asked again, even after a reload
  await expect(page).not.toHaveURL(/signin/);
});

test('create account: validation, then straight in @mobile', async ({ page }, info) => {
  const calls = await fakeSupabase(page);
  await page.goto('/signup');
  await noSideScroll(page); await shot(page, `signup-${info.project.name}`);
  const submit = page.getByRole('button', { name: 'Create Ractify account' });
  await submit.click();
  await expect(page.getByText('Enter your first name.')).toBeVisible();
  await expect(page.getByText('You must accept the terms to continue.')).toBeVisible();
  await shot(page, `signup-errors-${info.project.name}`);
  expect(calls.filter((c) => c.op === 'signup')).toHaveLength(0);
  await fillSignUp(page);
  await page.getByLabel('Confirm password').fill('Different-Pass-1'); await submit.click();
  await expect(page.getByText('Passwords do not match.')).toBeVisible();
  await page.getByLabel('Confirm password').fill(PW); await submit.click();
  await expect(page).not.toHaveURL(/signup/);
  expect(calls.find((c) => c.op === 'signup')?.body).toMatchObject({ email: 'pat@example.com', data: { first_name: 'Pat', last_name: 'Lee', business_name: 'Lee Fiber' } });
});

test('create account: existing email is explained; verification screen when it is enabled', async ({ page }) => {
  await fakeSupabase(page, { signup: 'exists' });
  await page.goto('/signup'); await fillSignUp(page); await page.getByRole('button', { name: 'Create Ractify account' }).click();
  await expect(page.getByRole('alert')).toContainText('already exists');
  await page.unrouteAll(); await fakeSupabase(page, { signup: 'verify' });
  await page.getByRole('button', { name: 'Create Ractify account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
});

test('password recovery: request a link, then set a new password', async ({ page }) => {
  const calls = await fakeSupabase(page);
  await page.goto('/forgot-password');
  await page.getByLabel('Work email').fill('pat@example.com');
  await shot(page, 'forgot-desktop');
  await page.locator('form button[type=submit]').click();
  await expect(page.getByRole('status').filter({ hasText: 'If an account exists' })).toBeVisible();
  expect(calls.find((c) => c.op === 'recover')?.body).toMatchObject({ email: 'pat@example.com' });

  await page.goto('/reset-password');
  await expect(page.getByRole('heading', { name: 'Link expired or invalid' })).toBeVisible({ timeout: 10_000 });

  await page.goto('/signin'); // a recovery link opens the page with a session
  await page.evaluate((s) => localStorage.setItem('sb-fake-auth-token', JSON.stringify(s)), session());
  await page.goto('/reset-password');
  await page.getByLabel('New password', { exact: true }).fill('Another-Good-99');
  await page.getByLabel('Confirm new password').fill('Another-Good-99');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page).toHaveURL(/\/signin\?reset=1$/);
  await expect(page.getByText('Password updated.')).toBeVisible();
  expect(calls.find((c) => c.op === 'update')?.body).toMatchObject({ password: 'Another-Good-99' });
});

test('sign-in recovers from storage failure and an upstream timeout', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/signin');
  await page.getByLabel('Work email').fill('pat@example.com');
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  const submit = page.getByRole('button', { name: 'Launch Ractify', exact: true });
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'app.remember') {
        Storage.prototype.setItem = original;
        throw new DOMException('Full', 'QuotaExceededError');
      }
      original.call(this, key, value);
    };
  });
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('could not save the session');
  await page.route('**/api/auth/session?*', (route) => route.fulfill({ status: 504, json: { msg: 'Gateway timeout' } }), { times: 1 });
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('temporarily unavailable');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText('Incorrect email or password.');
});
