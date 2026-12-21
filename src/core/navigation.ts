import { SECTIONS, type SectionDef } from './sections';

/**
 * Where everything in the signed-in app lives: each section's pages, in the order shown. The top navigation
 * menus, the section tab bars, breadcrumbs and search all read this list, so a page is added in one place.
 * Every path here has a route in ProtectedApp.tsx (checked by navigation.test.ts).
 */
export interface NavPage { to: string; label: string; end?: boolean; hint?: string }

export const SECTION_PAGES: Record<string, NavPage[]> = {
  mapping: [],
  ai: [
    { to: '/ai', label: 'Research agent', end: true, hint: 'AI search: underground and aerial infrastructure, GIS records' },
    { to: '/ai/setup', label: 'AI setup', hint: 'The assistant and its rules' },
  ],
};

/** Pages outside the sections: the account menu's pages. */
export const ACCOUNT_PAGES: NavPage[] = [
  { to: '/account', label: 'Account settings', hint: 'Profile, password and company' },
  { to: '/billing', label: 'Billing', hint: 'Plan, invoices and payment' },
];

/** The section a path belongs to. */
export function sectionOf(pathname: string): SectionDef | undefined {
  const first = pathname.split('/')[1] ?? '';
  return SECTIONS.find((s) => (s.path === '/' ? first === '' : s.path.split('/')[1] === first));
}

/** The registered page a path is on: the longest page path it starts with. */
export function pageOf(pathname: string): NavPage | undefined {
  const s = sectionOf(pathname);
  const pages = [...(s ? SECTION_PAGES[s.id] ?? [] : []), ...ACCOUNT_PAGES];
  return pages.filter((p) => pathname === p.to || pathname.startsWith(`${p.to}/`)).sort((a, b) => b.to.length - a.to.length)[0];
}

export interface Crumb { label: string; to?: string }

/**
 * Breadcrumbs for a path: Map › Section › Page. The last crumb is the current page (no link).
 * `title` names the record on a detail page (e.g. the project name), when the page has provided it.
 */
export function crumbsFor(pathname: string, _title?: string): Crumb[] {
  const s = sectionOf(pathname);
  if (s?.id === 'mapping') return [];
  const out: Crumb[] = [{ label: 'Map', to: '/mapping' }];
  if (!s) {
    const acct = ACCOUNT_PAGES.find((p) => pathname === p.to || pathname.startsWith(`${p.to}/`));
    if (acct) out.push({ label: acct.label });
    return out.length > 1 ? out : [];
  }
  out.push({ label: s.label, to: s.path });
  const page = pageOf(pathname);
  if (page && page.to !== s.path) out.push({ label: page.label });
  const last = out[out.length - 1];
  if (last.to === pathname || (last.to && pathname === s.path)) delete last.to;
  return out;
}

/** The phone tab bar: the map and Ractify AI, plus the full menu. */
export const MOBILE_TABS = ['mapping', 'ai'] as const;
