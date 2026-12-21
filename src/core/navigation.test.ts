import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCOUNT_PAGES, SECTION_PAGES, crumbsFor, pageOf, sectionOf } from './navigation';
import { SECTIONS } from './sections';

// Route paths declared in the signed-in route table, joined to their parent paths.
function routePaths(): string[] {
  const src = readFileSync(new URL('../ProtectedApp.tsx', import.meta.url), 'utf8');
  const out: string[] = []; const stack: string[] = [];
  for (const line of src.split('\n')) {
    const m = /<Route (?:path="([^"]*)"|index)/.exec(line);
    if (m) {
      const parent = stack.filter(Boolean).join('/');
      const here = line.includes('<Route index') ? parent : [parent, m[1]].filter(Boolean).join('/');
      out.push(`/${here}`);
      if (line.trim().endsWith('}>')) stack.push(m[1] ?? ''); // opens a parent route (children follow)
    } else if (/<Route element=/.test(line)) stack.push('');
    else if (/<\/Route>/.test(line)) stack.pop();
  }
  return out;
}
const matches = (route: string, path: string) => new RegExp(`^${route.replace(/\/:[a-z]+\?/g, '(/[^/]+)?').replace(/:[a-z]+/g, '[^/]+')}$`).test(path);

describe('navigation registry', () => {
  const routes = routePaths();
  it('reads the route table', () => {
    expect(routes).toContain('/mapping');
    expect(routes).toContain('/ai/setup');
  });
  it('every section, page and account link has a route (no dead links)', () => {
    const links = [...SECTIONS.map((s) => s.path), ...Object.values(SECTION_PAGES).flat().map((p) => p.to), ...ACCOUNT_PAGES.map((p) => p.to)];
    const dead = links.filter((l) => !routes.some((r) => matches(r, l)));
    expect(dead).toEqual([]);
  });
  it('every section has its pages listed, and no page is listed twice', () => {
    for (const s of SECTIONS) expect(SECTION_PAGES[s.id], s.id).toBeDefined();
    const all = Object.values(SECTION_PAGES).flat().map((p) => p.to);
    expect(new Set(all).size).toBe(all.length);
  });
  it('knows which section and page a path is on', () => {
    expect(sectionOf('/mapping')?.id).toBe('mapping');
    expect(sectionOf('/ai/setup')?.id).toBe('ai');
    expect(pageOf('/ai/setup')?.label).toBe('AI setup');
    // Removed modules (2026-12-21: projects, fiber, field operations, materials, dashboard) have no section.
    for (const p of ['/projects', '/fiber', '/operations', '/resources', '/finance']) expect(sectionOf(p)).toBeUndefined();
  });
});

describe('breadcrumbs', () => {
  it('Map › Section › Page (current page not a link)', () => {
    expect(crumbsFor('/ai/setup')).toEqual([{ label: 'Map', to: '/mapping' }, { label: 'Ractify AI', to: '/ai' }, { label: 'AI setup' }]);
    expect(crumbsFor('/ai')).toEqual([{ label: 'Map', to: '/mapping' }, { label: 'Ractify AI' }]);
  });
  it('the map is home, and account pages hang off it', () => {
    expect(crumbsFor('/mapping')).toEqual([]);
    expect(crumbsFor('/billing')).toEqual([{ label: 'Map', to: '/mapping' }, { label: 'Billing' }]);
  });
});
