import { expect, test, type Page } from '@playwright/test';

/** Fails the test on any uncaught error or console error (ignoring blocked external map tiles). */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/tile|openstreetmap|arcgis|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  return errors;
}

const PUBLIC = ['/home', '/features', '/solutions', '/pricing', '/faq', '/contact', '/terms', '/privacy', '/acceptable-use', '/refund-policy', '/cookie-policy', '/data-deletion', '/signin', '/signup', '/forgot-password'];

for (const path of PUBLIC) {
  test(`public page ${path} renders @mobile`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.getByText(/FiberOps|Lone Star|demo data/i)).toHaveCount(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'no horizontal scroll').toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}

const APP = ['/', '/mapping', '/ai', '/ai/setup', '/account', '/billing'];

// Features removed 2026-12-14: no route, no navigation entry.
const REMOVED = ['/finance', '/finance/costs', '/quality', '/quality/incidents'];
// Modules removed 2026-12-21 (Ractify is map-focused): old links land on the map.
const TO_MAP = ['/projects', '/fiber', '/fiber/closures', '/operations', '/operations/work-orders', '/resources', '/resources/materials', '/ai/automations'];
test('removed features are gone from navigation, and removed modules send old links to the map', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/mapping$/);
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
  for (const name of [/^Finance$/, /Quality/, /People/, /Equipment/, /Fleet/, /^Crews$/, /^Schedule$/, /^Projects$/, /Fiber Networks/, /Field Operations/, /^Materials$/, /^Dashboard$/, /AI & Automation/]) await expect(page.getByRole('navigation').getByRole('link', { name })).toHaveCount(0);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Ractify AI' }).first()).toBeVisible();
  for (const path of REMOVED) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toContainText(/Nothing buried here|no page at this address/);
  }
  for (const path of TO_MAP) {
    await page.goto(path);
    await expect(page, path).toHaveURL(path.startsWith('/ai') ? /\/ai$/ : /\/mapping$/);
  }
  expect(errors).toEqual([]);
});

for (const path of APP) {
  test(`app route ${path} renders with an empty company`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(path);
    await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Test workspace · not saved')).toBeVisible();
    await expect(page.getByText(/sample data|Lone Star|demonstration/i)).toHaveCount(0);
    await expect(page.locator('.nav__soon')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('unknown routes show a page instead of a blank screen', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
});

test('pricing: toggle, annual math and every plan button @mobile', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/pricing');
  const card = (name: string) => page.locator('article', { has: page.getByRole('heading', { name, exact: true }) });

  // Monthly is the default.
  await expect(card('Starter')).toContainText('$150');
  await expect(card('Professional')).toContainText('$300');
  await expect(card('Enterprise')).toContainText('$600');

  await page.getByRole('radio', { name: 'Annual' }).click();
  // Annual: list price x10 per year, shown per month.
  await expect(card('Starter')).toContainText('$125');
  await expect(card('Starter')).toContainText('Billed $1,500 yearly');
  await expect(card('Starter')).toContainText('save $300');
  await expect(card('Professional')).toContainText('Billed $3,000 yearly');
  await expect(card('Enterprise')).toContainText('Billed $6,000 yearly');
  for (const [name, plan] of [['Starter', 'starter'], ['Professional', 'professional'], ['Enterprise', 'business']]) {
    await expect(card(name).getByRole('link', { name: `Choose ${name}` })).toHaveAttribute('href', new RegExp(`plan%3D${plan}%26interval%3Dyear|plan=${plan}&interval=year`));
  }

  await page.getByRole('radio', { name: 'Monthly' }).click();
  await expect(card('Professional').getByRole('link', { name: 'Choose Professional' })).toHaveAttribute('href', /plan(=|%3D)professional(&|%26)interval(=|%3D)month/);

  // Choosing a plan leads into registration (or straight to billing when already signed in).
  await card('Enterprise').getByRole('link', { name: 'Choose Enterprise' }).click();
  await expect(page).toHaveURL(/\/(signup|billing)/);
  await page.goBack();

  await expect(page.getByRole('table')).toContainText('Team members');
  await expect(page.getByText(/most popular|testimonial/i)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('landing page: sections, simple navigation, no demo requests, contact form, 404 and legal draft notice @mobile', async ({ page, isMobile }) => {
  const errors = watchErrors(page);
  await page.goto('/home');
  await expect(page.locator('h1')).toHaveText('The ground keeps records. Ractify AI reads them.');
  await expect(page).toHaveTitle('Ractify | Artificial Maps');
  await expect(page.locator('.lp-hero')).toHaveCount(0);
  for (const id of ['platform', 'solutions', 'how-it-works', 'pricing', 'faq', 'about']) await expect(page.locator(`#${id}`)).toHaveCount(1);
  // No placeholder testimonials or invented numbers on the live page.
  await expect(page.getByText(/TODO|lorem|\[placeholder/i)).toHaveCount(0);
  await expect(page.getByText('Always call 811', { exact: false }).first()).toBeAttached();
  // Three sections, sign-in and one main button: nothing else in the header. A phone shows the logo and the menu icon only.
  const menu = page.locator(isMobile ? '#lp-menu' : '.lp-header__in');
  if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click();
  expect((await menu.getByRole('link').allInnerTexts()).map((t) => t.trim()).filter(Boolean)).toEqual(['Product', 'How it works', 'Pricing', 'Sign in', 'Get Ractify']);
  if (isMobile) expect(await page.locator('.lp-header__in').locator('a, button').locator('visible=true').count()).toBe(2);
  await menu.getByRole('link', { name: 'How it works' }).click();
  if (isMobile) await expect(menu).toBeHidden();
  await expect(page.locator('#how-it-works h2')).toBeInViewport();
  await expect(page.locator('.lp-nav a.is-active')).toHaveCount(0); // a section of this page is not "the current page"
  // The same links from another page, the account links, and no request for a demo anywhere.
  for (const path of ['/home', '/features', '/solutions', '/pricing', '/faq', '/contact', '/terms', '/signin', '/signup']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    expect(await page.locator('body').innerText(), path).not.toMatch(/(request|book|schedule|get)\s+(a\s+)?demo|demo request|beneath\s+before you dig/i);
    await expect(page.locator('a[href*="demo"]')).toHaveCount(0);
  }
  for (const [label, url] of [['Product', /\/features$/], ['How it works', /\/home#how-it-works$/], ['Pricing', /\/pricing$/], ['Sign in', /\/signin$/], ['Get Ractify', /\/pricing$/]] as const) {
    await page.goto('/faq');
    if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click();
    await menu.getByRole('link', { name: label }).click(); await expect(page).toHaveURL(url);
  }
  // The Security page was removed (2026-12-25): its old address opens the home page, and nothing links to it.
  await page.goto('/security');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.locator('a[href="/security"]')).toHaveCount(0);
  await expect(page.getByText('Records are held by their publishers')).toHaveCount(0);
  // The footer's Contact link leads to the contact form: everything required, focus goes to the first problem.
  await page.goto('/home');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Contact' }).click();
  await expect(page).toHaveURL(/\/contact$/);
  const send = page.getByRole('button', { name: 'Send message' });
  await send.click();
  await expect(page.locator('.lp-err')).toHaveCount(6); // five fields and the privacy consent
  await expect(page.locator('#contact-name')).toBeFocused();
  await page.fill('#contact-name', 'Jo Field');
  await page.fill('#contact-company', 'Acme Boring');
  await page.fill('#contact-email', 'not-an-email');
  await page.selectOption('#contact-industry', 'Fiber optic');
  await page.selectOption('#contact-crew', '6–15 people');
  await page.check('#contact-consent');
  await send.click();
  await expect(page.locator('.lp-err')).toHaveText(['Enter a work email like name@company.com.']);
  await page.goto('/home');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'no horizontal scroll').toBeLessThanOrEqual(1);

  await page.goto('/nothing-buried-here');
  await expect(page.getByRole('heading', { name: 'Nothing buried here.' })).toBeVisible();
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy Policy', level: 1 })).toBeVisible();
  await expect(page.getByText(/Draft|Not in effect|\[Attorney|\[Your Company/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('industry "Learn more" opens the matching section of the solutions page @mobile', async ({ page }) => {
  const errors = watchErrors(page);
  for (const [id, heading] of [['fiber-optic', 'Plan, build and document fiber routes end to end.'], ['telecommunications', 'Review recorded utilities before construction.'], ['underground-construction', "Dig with a clearer picture of what's already there."]]) {
    await page.goto('/home');
    await page.locator(`a[href="/solutions#${id}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/solutions#${id}$`));
    await expect(page.locator('.lp')).toHaveCount(1); // same design as the landing page
    await expect(page.getByRole('heading', { name: heading })).toBeInViewport();
  }
  for (const path of ['/features', '/faq', '/contact', '/pricing']) {
    await page.goto(path);
    await expect(page.locator('.lp')).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});

test('the browser tab title is the same on public, account and application pages', async ({ page }) => {
  for (const path of ['/home', '/pricing', '/signin', '/signup', '/terms', '/', '/projects', '/mapping', '/billing', '/no-such-page']) {
    await page.goto(path); await expect(page.locator('#splash')).toBeHidden({ timeout: 20_000 });
    await expect(page, path).toHaveTitle('Ractify | Artificial Maps');
  }
});
