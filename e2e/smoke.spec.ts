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
  '/resources', '/resources/people', '/resources/crews', '/resources/schedule', '/resources/equipment', '/resources/materials',
  '/ai', '/ai/automations', '/ai/notifications', '/finance', '/finance/budgets', '/finance/costs', '/finance/change-orders', '/finance/revenue', '/finance/library', '/finance/data',
  '/quality', '/quality/deficiencies', '/quality/incidents', '/quality/closeout', '/account', '/billing'];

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

test('quality: failed inspection item becomes a deficiency that can be corrected and verified', async ({ page }) => {
  await createProject(page, 'QA Project');
  await nav(page, 'Quality & Safety');
  await page.getByLabel('Project *').selectOption({ label: 'QA Project' });
  await page.getByRole('button', { name: 'Start inspection' }).click();
  const fails = page.getByRole('button', { name: 'Fail' });
  const passes = page.getByRole('button', { name: 'Pass' });
  const n = await passes.count();
  await fails.first().click();
  for (let i = 1; i < n; i++) await passes.nth(i).click();
  await page.getByRole('button', { name: 'Complete inspection' }).click();
  await expect(page.getByText('Completed', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Deficiencies' }).click();
  await page.getByPlaceholder('What was done to correct it').fill('Re-dug and re-set to spec');
  await page.getByRole('button', { name: 'Mark corrected' }).click();
  await page.getByRole('button', { name: 'Verify correction' }).click();
  await expect(page.getByText('No deficiencies to show.')).toBeVisible();
  await page.getByRole('link', { name: 'Closeout' }).click();
  await expect(page.getByRole('heading', { name: 'Project closeout' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Project', exact: true }).selectOption({ label: 'QA Project' });
  await page.getByRole('button', { name: 'Start closeout checklist' }).click();
  await page.getByLabel('As-built drawings submitted').check();
  await page.getByLabel('Customer representative *').fill('Pat Customer');
  await page.getByRole('button', { name: 'Record acceptance' }).click();
  await expect(page.getByText(/Accepted by/)).toBeVisible();
});

test('unknown routes show a page instead of a blank screen', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
});

test('pricing: toggle, annual math and every plan button @mobile', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/pricing');
  const card = (name: string) => page.locator('article', { has: page.getByRole('heading', { name, exact: true }) });

  // Annual is the default: list price x10 per year, shown per month.
  await expect(card('Starter')).toContainText('$133.33');
  await expect(card('Starter')).toContainText('Billed $1,600 yearly');
  await expect(card('Starter')).toContainText('save $320');
  await expect(card('Professional')).toContainText('Billed $2,990 yearly');
  await expect(card('Business')).toContainText('Billed $6,000 yearly');
  for (const [name, plan] of [['Starter', 'starter'], ['Professional', 'professional'], ['Business', 'business']]) {
    await expect(card(name).getByRole('link', { name: `Choose ${name}` })).toHaveAttribute('href', new RegExp(`plan%3D${plan}%26interval%3Dyear|plan=${plan}&interval=year`));
  }

  await page.getByRole('radio', { name: 'Monthly' }).click();
  await expect(card('Starter')).toContainText('$160');
  await expect(card('Professional')).toContainText('$299');
  await expect(card('Business')).toContainText('$600');
  await expect(card('Professional').getByRole('link', { name: 'Choose Professional' })).toHaveAttribute('href', /plan(=|%3D)professional(&|%26)interval(=|%3D)month/);

  // Choosing a plan leads into registration (or straight to billing when already signed in).
  await card('Business').getByRole('link', { name: 'Choose Business' }).click();
  await expect(page).toHaveURL(/\/(signup|billing)/);
  await page.goBack();

  await expect(card('Enterprise').getByRole('link', { name: /Contact sales/ })).toHaveAttribute('href', /mailto:|\/contact/);
  await expect(page.getByRole('table')).toContainText('Team members');
  await expect(page.getByText(/most popular|testimonial/i)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('smart capitalization: on blur, on save, names as typed, never on emails @mobile', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/resources/people');
  await page.getByRole('button', { name: /add employee/i }).first().click();
  const name = page.getByLabel('Full name');
  await name.pressSequentially('patrick mcdonald jr');
  await expect(name).toHaveValue('Patrick Mcdonald Jr'); // names: only first letters while typing, nothing rewritten
  const title = page.getByLabel('Job title');
  await title.pressSequentially('lead fiber splicer');
  await expect(title).toHaveValue('lead fiber splicer'); // other fields: untouched while typing
  const email = page.getByLabel('Email');
  await email.fill('patrick.mcd@example.com');
  await expect(name).toHaveValue('Patrick McDonald Jr'); // tidied once the field is left
  await page.getByLabel('Emergency contact').fill('mary o\'neil');
  await page.getByLabel('Job title').press('Enter'); // saved without leaving the field: the save path formats it
  await expect(email).toHaveCount(0);
  await expect(page.getByText('Patrick McDonald Jr').first()).toBeVisible();
  await expect(page.getByText('Lead Fiber Splicer').first()).toBeVisible();
  await page.getByRole('button', { name: 'Patrick McDonald Jr' }).first().click();
  await expect(page.getByRole('dialog').getByText('patrick.mcd@example.com')).toBeVisible(); // emails never change
  await expect(page.getByRole('dialog').getByText("Mary O'Neil")).toBeVisible();
  await page.keyboard.press('Escape');

  // Headings and navigation labels use title case.
  await page.goto('/finance');
  await expect(page.getByRole('link', { name: 'Job Costs', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Billing & Retainage', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('landing page: hero, sections, mobile menu, demo form validation, 404 and legal draft notice @mobile', async ({ page, isMobile }) => {
  const errors = watchErrors(page);
  await page.goto('/home');
  await expect(page.locator('h1')).toContainText("See what's beneath");
  await expect(page).toHaveTitle("Ractify | See what's beneath before you dig");
  for (const id of ['platform', 'solutions', 'how-it-works', 'pricing', 'faq', 'about', 'demo']) await expect(page.locator(`#${id}`)).toHaveCount(1);
  // No placeholder testimonials or invented numbers on the live page.
  await expect(page.getByText(/TODO|lorem|\[placeholder/i)).toHaveCount(0);
  await expect(page.getByText('Always call 811', { exact: false }).first()).toBeAttached();
  if (isMobile) {
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.locator('#lp-menu')).toBeVisible();
    await page.locator('#lp-menu').getByRole('link', { name: 'Pricing' }).click();
    await expect(page.locator('#lp-menu')).toBeHidden();
    await expect(page.locator('#pricing h2')).toBeInViewport();
  }
  // Demo form: everything required, focus goes to the first problem.
  await page.locator('#demo').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /^Request a Demo/ }).last().click();
  await expect(page.locator('.lp-err')).toHaveCount(5);
  await expect(page.locator('#demo-name')).toBeFocused();
  await page.fill('#demo-name', 'Jo Field');
  await page.fill('#demo-company', 'Acme Boring');
  await page.fill('#demo-email', 'not-an-email');
  await page.selectOption('#demo-industry', 'Fiber optic');
  await page.selectOption('#demo-crew', '6–15 people');
  await page.getByRole('button', { name: /^Request a Demo/ }).last().click();
  await expect(page.locator('.lp-err')).toHaveText(['Enter a valid work email.']);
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
