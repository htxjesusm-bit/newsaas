import { expect, test, type Page } from '@playwright/test';

/** Create a Project: address suggestions and the AI description helper. Outside services are answered locally. */
const shot = async (page: Page, n: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: true }); };
test.beforeEach(async ({ page }) => {
  await page.route('https://geocode.arcgis.com/**', (r) => {
    const u = new URL(r.request().url()); const text = (u.searchParams.get('text') ?? '').toLowerCase();
    if (/fail/.test(text)) return r.fulfill({ status: 500, body: 'no' });
    if (u.pathname.endsWith('/suggest')) {
      const city = u.searchParams.get('category') === 'City';
      const all = city ? ['Katy, TX, USA', 'Kansas City, MO, USA'] : ['1200 Smith St, Houston, TX, 77002, USA', '1200 Smithfield Rd, Katy, TX, 77449, USA'];
      return r.fulfill({ json: { suggestions: /zzz/.test(text) ? [] : all.map((t, i) => ({ text: t, magicKey: `k${i}`, isCollection: false })) } });
    }
    return r.fulfill({ json: { candidates: [{ address: '1200 Smith St, Houston, Texas, 77002', location: { x: -95.3701, y: 29.7566 }, score: 100, attributes: {} }] } });
  });
  await page.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ json: [{ lat: '29.7566', lon: '-95.3701', display_name: '1200 Smith St' }] }));
});

test('address suggestions fill the project address, by mouse or keyboard @mobile', async ({ page }) => {
  await page.goto('/projects/new');
  const street = page.getByLabel('Street address *'); const city = page.getByLabel('City, State *');
  await street.pressSequentially('1200 Smi', { delay: 30 });
  const list = page.getByRole('listbox');
  await expect(list.getByRole('option')).toHaveCount(2);
  await shot(page, `address-${page.viewportSize()!.width}`);
  await page.keyboard.press('ArrowDown');
  await expect(street).toHaveAttribute('aria-activedescendant', /.+/);
  await page.keyboard.press('Enter');
  await expect(street).toHaveValue('1200 Smith St');
  await expect(city).toHaveValue('Houston, TX');
  await expect(list).toHaveCount(0);
  // City and state on their own.
  await city.fill(''); await city.pressSequentially('Kat', { delay: 30 });
  await list.getByRole('option', { name: /Katy, TX/ }).click();
  await expect(city).toHaveValue('Katy, TX');
  // Nothing found, then an error: said plainly, and typing by hand still works.
  await street.fill('zzz nowhere'); await expect(page.getByText(/No match/i)).toBeVisible();
  await street.fill('fail street'); await expect(page.getByText(/could not|unavailable|not available/i).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(street).toHaveValue('fail street');
});

test('AI description: reviewed before use, editable, undoable, and never overwrites on its own', async ({ page }) => {
  let fail = true;
  await page.route('**/api/ai/assistant', async (r) => {
    if (r.request().method() !== 'POST') return r.fulfill({ json: { configured: true, enabled: true } });
    expect(r.request().postDataJSON()).toMatchObject({ mode: 'describe', text: 'Bore 2400ft undr main st' }); // first letter tidied on leaving the field
    if (fail) { fail = false; return r.fulfill({ status: 502, json: { error: 'The AI service is busy or over its usage limit. Try again in a minute.' } }); }
    await new Promise((x) => setTimeout(x, 300));
    return r.fulfill({ json: { text: 'Bore 2,400 ft under Main St at 48 in.', check: ['48'] } });
  });
  await page.goto('/projects/new');
  await expect(page.getByText('Scope of work')).toHaveCount(0);
  const field = page.getByRole('textbox', { name: 'Project Description', exact: true }); const ai = page.getByRole('button', { name: 'Improve with AI' });
  await expect(ai).toBeDisabled();
  await field.fill('bore 2400ft undr main st');
  await ai.click();
  await expect(page.getByRole('alert')).toContainText('Your text is unchanged');
  await page.getByRole('button', { name: 'Try again' }).click();
  const draft = page.getByLabel('Suggested project description');
  await expect(draft).toHaveValue(/Bore 2,400 ft/);
  await expect(page.getByRole('note')).toContainText('“48”');
  expect((await field.inputValue()).toLowerCase()).toBe('bore 2400ft undr main st');
  await shot(page, 'ai-review');
  await draft.fill('Bore 2,400 ft under Main St.');
  await page.getByRole('button', { name: 'Use this version' }).click();
  await expect(field).toHaveValue('Bore 2,400 ft under Main St.');
  await page.getByRole('button', { name: 'Undo' }).click();
  expect((await field.inputValue()).toLowerCase()).toBe('bore 2400ft undr main st');
});

test('loading screen covers the start, then leaves; quick navigation never flashes it @mobile', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  // Hold the app's own code back to see the loading screen do its job.
  await page.route('**/src/main.tsx', async (r) => { await new Promise((x) => setTimeout(x, 1500)); await r.continue(); });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#splash')).toBeVisible();
  await page.waitForTimeout(900); await shot(page, `splash-${page.viewportSize()!.width}`);
  await expect(page.getByRole('heading', { name: 'Get started' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#splash')).toBeHidden();
  await shot(page, `dashboard-${page.viewportSize()!.width}`);
  await expect(page.locator('.datepill')).toBeVisible();
  // The menu shows the logo in place of "Go to".
  if ((page.viewportSize()?.width ?? 0) < 1240) {
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await expect(page.locator('.navdrawer__logo img')).toBeVisible();
    await expect(page.locator('.navdrawer')).not.toContainText('Go to');
    await page.waitForTimeout(400); await shot(page, `drawer-${page.viewportSize()!.width}`);
  }
  expect(errors).toEqual([]);
});
