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
    expect(routes).toContain('/operations/work-orders');
    expect(routes).toContain('/projects/:id/:tab?');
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
    expect(sectionOf('/')?.id).toBe('dashboard');
    expect(sectionOf('/operations/work-orders/wo1')?.id).toBe('operations');
    expect(pageOf('/operations/work-orders/wo1')?.to).toBe('/operations/work-orders');
    expect(pageOf('/resources')?.label).toBe('Inventory');
    // Removed features (2026-12-14) have no section and no page.
    for (const p of ['/finance', '/quality', '/resources/people', '/resources/crews', '/resources/schedule', '/resources/equipment', '/resources/fleet']) expect(pageOf(p)?.to === p).toBe(false);
    expect(sectionOf('/finance')).toBeUndefined();
    expect(sectionOf('/quality')).toBeUndefined();
  });
});

describe('breadcrumbs', () => {
  it('section page: Dashboard › Section › Page (current page not a link)', () => {
    expect(crumbsFor('/operations/work-orders')).toEqual([{ label: 'Dashboard', to: '/' }, { label: 'Field Operations', to: '/operations' }, { label: 'Work orders' }]);
  });
  it('section home: Dashboard › Section', () => {
    expect(crumbsFor('/operations')).toEqual([{ label: 'Dashboard', to: '/' }, { label: 'Field Operations' }]);
    expect(crumbsFor('/mapping')).toEqual([{ label: 'Dashboard', to: '/' }, { label: 'Mapping & GIS' }]);
  });
  it('record page: names the record when the page provides it', () => {
    expect(crumbsFor('/operations/work-orders/wo1', 'WO-12 Bore under Main')).toEqual([{ label: 'Dashboard', to: '/' }, { label: 'Field Operations', to: '/operations' }, { label: 'Work orders', to: '/operations/work-orders' }, { label: 'WO-12 Bore under Main' }]);
    expect(crumbsFor('/projects/p1/tasks', 'Katy Ring')).toEqual([{ label: 'Dashboard', to: '/' }, { label: 'Projects', to: '/projects' }, { label: 'Katy Ring' }]);
    expect(crumbsFor('/fiber/cables/c1').at(-1)).toEqual({ label: 'Cable' });
    expect(crumbsFor('/operations/reports/r1/edit').at(-1)).toEqual({ label: 'Edit daily report' });
  });
  it('new project and account pages', () => {
    expect(crumbsFor('/projects/new')).toEqual([{ label: 'Dashboard', to: '/' }, { label: 'Projects', to: '/projects' }, { label: 'New project' }]);
    expect(crumbsFor('/billing')).toEqual([{ label: 'Dashboard', to: '/' }, { label: 'Billing' }]);
    expect(crumbsFor('/')).toEqual([]);
  });
});
