import { test as base } from '@playwright/test';

/**
 * Tests of the import and data-source panels run as a Ractify platform administrator, the only role that sees them.
 * The answer to "am I an administrator" is added on top of the test's own routes, just before the first page loads.
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    const goto = page.goto.bind(page);
    let done = false;
    page.goto = async (url, opts) => {
      if (!done) { done = true; await page.route('**/api/gis/public', (r) => (r.request().postDataJSON()?.action === 'ops_me' ? r.fulfill({ json: { admin: true } }) : r.fallback())); }
      return goto(url, opts);
    };
    await use(page);
  },
});
