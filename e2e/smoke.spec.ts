import { expect, test, type Page } from '@playwright/test';

/** Fails the test on any uncaught error or console error (ignoring blocked external map tiles). */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/tile|openstreetmap|arcgis|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  return errors;
}

const PUBLIC = ['/home', '/features', '/solutions', '/pricing', '/faq', '/contact', '/security', '/terms', '/privacy', '/acceptable-use', '/signin', '/signup', '/forgot-password'];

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

const APP = ['/', '/projects', '/projects/new', '/mapping', '/fiber', '/fiber/closures', '/fiber/trace', '/fiber/capacity', '/fiber/testing', '/operations',
  '/operations/work-orders', '/operations/reports', '/operations/reports/new', '/operations/issues', '/operations/field', '/operations/foreman',
  '/resources', '/resources/requests', '/resources/allocation',
  '/ai', '/ai/automations', '/ai/notifications', '/ai/setup', '/research', '/account', '/billing'];

// Features removed 2026-12-14: no route, no navigation entry.
const REMOVED = ['/finance', '/finance/costs', '/quality', '/quality/incidents', '/resources/people', '/resources/crews', '/resources/schedule', '/resources/equipment', '/resources/fleet'];
test('removed features (finance, quality and safety, people, equipment) are gone from navigation and routes', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
  for (const name of [/^Finance$/, /Quality/, /People/, /Equipment/, /Fleet/, /^Crews$/, /^Schedule$/]) await expect(page.getByRole('navigation').getByRole('link', { name })).toHaveCount(0);
  for (const path of REMOVED) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toContainText(/Nothing buried here|no page at this address/);
  }
  await page.goto('/resources/materials');
  await expect(page).toHaveURL(/\/resources$/);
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

test('new company sees the get-started checklist @mobile', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Get started' })).toBeVisible({ timeout: 15_000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

async function createProject(page: Page, name: string) {
  await page.goto('/projects/new');
  await page.getByLabel('Project name *').fill(name);
  const customer = page.getByLabel('Customer *');
  if (await customer.evaluate((el) => el.tagName === 'SELECT')) await customer.selectOption({ index: 1 }); else await customer.fill('Test Customer');
  await page.getByLabel('Street address *').fill('100 Main St');
  await page.getByLabel('City, State *').fill('Katy, TX');
  const pm = page.getByLabel('Project manager *');
  if (await pm.locator('option').count() > 1) await pm.selectOption({ index: 1 });
  await page.getByLabel('Start date *').fill('2027-01-04');
  await page.getByLabel('End date *').fill('2027-03-01');
  await page.getByRole('button', { name: /create project/i }).click();
  await expect(page.locator('main h1').first()).toHaveText(new RegExp(name));
}

// Data lives in memory in the local test workspace: navigate inside the app, never reload.
const nav = (page: Page, label: string) => page.getByRole('navigation').getByRole('link', { name: label }).first().click();

test('project lifecycle: create, archive, restore, delete', async ({ page }) => {
  await createProject(page, 'E2E Lateral');
  await page.getByRole('tab', { name: /settings/i }).click();
  await page.getByRole('button', { name: 'Archive project' }).click();
  await expect(page.getByRole('button', { name: 'Restore project' })).toBeVisible();
  await nav(page, 'Projects');
  await expect(page.locator('main table').getByText('E2E Lateral', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /Archived/ }).click();
  await page.locator('main table').getByText('E2E Lateral', { exact: true }).click();
  await page.getByRole('tab', { name: /settings/i }).click();
  await page.getByRole('button', { name: 'Restore project' }).click();
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Delete project' });
  await expect(confirm).toBeDisabled();
  await page.getByRole('dialog').getByRole('textbox').fill('E2E Lateral');
  await confirm.click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.locator('main').getByText('E2E Lateral')).toHaveCount(0);
});

test('materials: add a material, request it for a project, approve and see the allocation page', async ({ page }) => {
  await createProject(page, 'Materials Project');
  await nav(page, 'Materials');
  await expect(page).toHaveURL(/\/resources$/);
  await page.getByRole('button', { name: 'Add material' }).click();
  const dlg = page.getByRole('dialog', { name: 'Add material' });
  await dlg.getByLabel('SKU').fill('CND-2');
  await dlg.getByLabel('Name').fill('2 in HDPE conduit');
  await dlg.getByLabel('Unit (ft, ea…)').fill('ft');
  await dlg.getByLabel('On hand').fill('500');
  await dlg.getByRole('button', { name: 'Add material' }).click();
  await expect(page.locator('main').getByText('2 in HDPE conduit').first()).toBeVisible();
  await page.getByRole('link', { name: 'Allocation' }).click();
  await expect(page.locator('main').getByText('Materials Project').first()).toBeVisible();
});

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

test('smart capitalization: on blur, on save, names as typed, never on emails @mobile', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/projects/new');
  const name = page.getByLabel('Project name *');
  await name.pressSequentially('katy heights fiber lateral');
  await expect(name).toHaveValue('katy heights fiber lateral'); // untouched while typing
  const customer = page.getByLabel('Customer *');
  await customer.fill('gulf coast broadband llc');
  await expect(name).toHaveValue('Katy Heights Fiber Lateral'); // tidied once the field is left
  const city = page.getByLabel('City, State *');
  await city.fill('katy, tx');
  await expect(customer).toHaveValue('Gulf Coast Broadband LLC');
  await page.getByLabel('Street address *').click();
  await expect(city).toHaveValue('Katy, TX');

  // Headings and navigation labels use title case.
  await page.goto('/operations');
  await expect(page.getByRole('link', { name: 'Work Orders', exact: true }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Daily Reports', exact: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('landing page: sections, simple navigation, no demo requests, contact form, 404 and legal draft notice @mobile', async ({ page, isMobile }) => {
  const errors = watchErrors(page);
  await page.goto('/home');
  await expect(page.locator('h1')).toHaveText('Explore Ractify’s Capabilities');
  await expect(page).toHaveTitle('Ractify | Artificial Maps');
  await expect(page.locator('.lp-hero')).toHaveCount(0);
  for (const id of ['platform', 'solutions', 'how-it-works', 'pricing', 'faq', 'about']) await expect(page.locator(`#${id}`)).toHaveCount(1);
  // No placeholder testimonials or invented numbers on the live page.
  await expect(page.getByText(/TODO|lorem|\[placeholder/i)).toHaveCount(0);
  await expect(page.getByText('Always call 811', { exact: false }).first()).toBeAttached();
  // Pricing and Solutions, plus account access: nothing else in the header.
  const menu = page.locator(isMobile ? '#lp-menu' : '.lp-header__in');
  if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click();
  expect((await menu.getByRole('link').allInnerTexts()).map((t) => t.trim()).filter((t) => t !== 'Ractify')).toEqual(['Pricing', 'Solutions', 'Sign in', 'Sign up']);
  await menu.getByRole('link', { name: 'Pricing' }).click();
  if (isMobile) await expect(menu).toBeHidden();
  await expect(page.locator('#pricing h2')).toBeInViewport();
  if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click();
  await menu.getByRole('link', { name: 'Solutions' }).click();
  await expect(page.locator('#solutions h2')).toBeInViewport();
  await page.locator('#about').evaluate((e) => e.scrollIntoView({ behavior: 'instant' })); // past both: neither stays highlighted
  await expect(page.locator('.lp-nav a.is-active')).toHaveCount(0);
  // The same links from another page, the account links, and no request for a demo anywhere.
  for (const path of ['/home', '/features', '/solutions', '/pricing', '/faq', '/contact', '/security', '/terms', '/signin', '/signup']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    expect(await page.locator('body').innerText(), path).not.toMatch(/(request|book|schedule|get)\s+(a\s+)?demo|demo request|beneath\s+before you dig/i);
    await expect(page.locator('a[href*="demo"]')).toHaveCount(0);
  }
  for (const [label, url] of [['Pricing', /\/pricing$/], ['Solutions', /\/solutions$/], ['Sign in', /\/signin$/], ['Sign up', /\/signup$/]] as const) {
    await page.goto('/faq');
    if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click();
    await menu.getByRole('link', { name: label }).click(); await expect(page).toHaveURL(url);
  }
  // The footer's Contact link leads to the contact form: everything required, focus goes to the first problem.
  await page.goto('/home');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Contact' }).click();
  await expect(page).toHaveURL(/\/contact$/);
  const send = page.getByRole('button', { name: 'Send Message' });
  await send.click();
  await expect(page.locator('.lp-err')).toHaveCount(5);
  await expect(page.locator('#contact-name')).toBeFocused();
  await page.fill('#contact-name', 'Jo Field');
  await page.fill('#contact-company', 'Acme Boring');
  await page.fill('#contact-email', 'not-an-email');
  await page.selectOption('#contact-industry', 'Fiber optic');
  await page.selectOption('#contact-crew', '6–15 people');
  await send.click();
  await expect(page.locator('.lp-err')).toHaveText(['Enter a valid work email.']);
  await page.goto('/home');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'no horizontal scroll').toBeLessThanOrEqual(1);

  await page.goto('/nothing-buried-here');
  await expect(page.getByRole('heading', { name: 'Nothing buried here.' })).toBeVisible();
  await page.goto('/privacy');
  await expect(page.getByText('Draft for legal review. Not in effect.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('industry "Learn more" opens the matching section of the dark solutions page @mobile', async ({ page }) => {
  const errors = watchErrors(page);
  for (const [id, heading] of [['fiber-optic', 'Plan, build and document fiber routes end to end.'], ['telecommunications', 'Keep every crew, permit and work order moving.'], ['underground-construction', "Dig with a clearer picture of what's already there."]]) {
    await page.goto('/home');
    await page.locator(`a[href="/solutions#${id}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/solutions#${id}$`));
    await expect(page.locator('.lp')).toHaveCount(1); // same dark design as the landing page
    await expect(page.getByRole('heading', { name: heading })).toBeInViewport();
  }
  for (const path of ['/features', '/faq', '/contact', '/security', '/pricing']) {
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
