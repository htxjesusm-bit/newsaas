import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { fill } from '../../scripts/static-pages';
import { FORM_PAGES, formPage, render } from '../prerender';
import { GUIDES } from '@/features/guides/content';
import { PITCH, TAB_TITLE } from './brand';
import { DIG_811 } from './dig811';
import { PUBLIC_PAGES, SITE } from './pages';
import { PLANS } from './plans';

const read = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const text = (html: string) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('Ractify describes itself in the exact words the owner chose, everywhere a search engine looks', () => {
  expect(PITCH).toBe('Ractify delivers AI utility mapping and infrastructure intelligence for commercial and residential underground construction.');
  const start = read('index.html');
  expect(start).toContain(`<meta name="description" content="${PITCH}" />`);
  expect(start).toContain(`<meta property="og:description" content="${PITCH}" />`);
  expect(start).toContain(`<title>${TAB_TITLE}</title>`);
  expect(read('public/llms.txt')).toContain(`> ${PITCH}`);
  expect(JSON.parse(read('public/site.webmanifest')).description).toBe(PITCH);
  const home = render('/');
  expect(home.description).toBe(PITCH);
  expect(home.tab).toBe(TAB_TITLE);
  expect(home.html).toContain(PITCH);
});

test('every public page can be read without running a script', () => {
  const start = read('index.html'), seen = new Set<string>();
  for (const path of PUBLIC_PAGES) {
    const page = render(path), html = fill(start, page);
    expect(html.match(/<h1[ >]/g), path).toHaveLength(1);
    expect(html, path).toContain(`<link rel="canonical" href="${SITE}${path}" />`);
    expect(html, path).toContain('content="index, follow');
    expect(text(page.html).length, path).toBeGreaterThan(400);
    expect(page.html, path).not.toMatch(/undefined|\[object Object\]|not configured/i);
    expect(seen.has(page.description), `${path} repeats a description`).toBe(false);
    seen.add(page.description);
    const facts = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1])['@graph'];
    expect(facts.find((f: { '@type': string }) => f['@type'] === 'Organization').description, path).toBe(PITCH);
  }
  for (const path of Object.keys(FORM_PAGES)) expect(fill(start, formPage(path)), path).toContain(`<link rel="canonical" href="${SITE}${path}" />`);
});

test('guides have their own tab title, a short description, sources and questions that are also on the page', () => {
  expect(new Set(GUIDES.map((g) => g.tab)).size).toBe(GUIDES.length);
  for (const g of GUIDES) {
    expect(g.tab.length, g.path).toBeLessThanOrEqual(65);
    expect(g.description.length, g.path).toBeLessThanOrEqual(170);
    expect(g.sources.length, g.path).toBeGreaterThan(0);
    for (const s of g.sources) expect(s.url).toMatch(/^https:\/\//);
    const page = render(g.path);
    expect(page.tab).toBe(g.tab);
    for (const f of g.faq) expect(page.facts).toContain(JSON.stringify(f.q).slice(1, -1));
    // Only the landing page says how much Ractify holds (owner's decision).
    expect(text(page.html), g.path).not.toMatch(/\d[\d,.]*\s*(million|\+)\s*(records|utility)/i);
  }
});

test('the site map, the AI summary and the crawler rules match the pages', () => {
  expect([...read('public/sitemap.xml').matchAll(/<loc>https:\/\/ractify\.com([^<]*)<\/loc>/g)].map((m) => m[1])).toEqual(PUBLIC_PAGES);
  const llms = read('public/llms.txt');
  for (const g of GUIDES) expect(llms, g.path).toContain(`${SITE}${g.path})`);
  for (const p of PLANS) expect(llms, p.name).toContain(`${p.name} $${p.listMonthly} a month (up to ${p.seats}`);
  const blocked = [...read('public/robots.txt').matchAll(/^Disallow: (\S+)/gm)].map((m) => m[1]);
  for (const path of PUBLIC_PAGES) expect(blocked.some((b) => path.startsWith(b)), path).toBe(false);
  // The key file that lets Bing and others trust our "this page changed" notices.
  const key = readdirSync(new URL('../../public/', import.meta.url)).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f));
  expect(key).toHaveLength(1);
  expect(read(`public/${key[0]}`)).toBe(key[0].slice(0, 32));
});

test('every state and Washington, DC has an 811 center, a notice time and a tolerance zone', () => {
  expect(Object.keys(DIG_811)).toHaveLength(51);
  for (const [code, s] of Object.entries(DIG_811)) {
    expect(code).toMatch(/^[A-Z]{2}$/);
    expect(s.notice, code).toMatch(/\d/);
    expect(s.zone, code).toMatch(/^\d+ (in|ft) on each side of the marks/);
    expect(s.marks, code).not.toBe('');
    for (const c of s.centers) { expect(c.phone, code).toMatch(/^811 or .*\d{3}-\d{3}-\d{4}/); expect(c.url, code).toMatch(/^https:\/\//); }
  }
});
