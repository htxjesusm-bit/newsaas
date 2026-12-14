import { SECTIONS, type SectionDef } from './sections';

/**
 * Where everything in the signed-in app lives: each section's pages, in the order shown. The top navigation
 * menus, the section tab bars, breadcrumbs and search all read this list, so a page is added in one place.
 * Every path here has a route in ProtectedApp.tsx (checked by navigation.test.ts).
 */
export interface NavPage { to: string; label: string; end?: boolean; hint?: string }

export const SECTION_PAGES: Record<string, NavPage[]> = {
  dashboard: [],
  projects: [
    { to: '/projects', label: 'All projects', end: true, hint: 'Every project, its stage and health' },
    { to: '/projects/new', label: 'New project', hint: 'Start a project record' },
  ],
  mapping: [],
  fiber: [
    { to: '/fiber', label: 'Inventory', end: true, hint: 'Cables and strands' }, { to: '/fiber/closures', label: 'Closures & nodes', hint: 'Splice closures, cabinets, handholes' },
    { to: '/fiber/trace', label: 'Route tracing', hint: 'Follow a fiber end to end' }, { to: '/fiber/capacity', label: 'Capacity', hint: 'Used and spare strands' },
    { to: '/fiber/testing', label: 'Testing', hint: 'OTDR and power-meter results' }, { to: '/fiber/docs', label: 'Documentation', hint: 'Cable and splice record history' },
  ],
  operations: [
    { to: '/operations', label: 'Overview', end: true, hint: 'What needs attention in the field' }, { to: '/operations/work-orders', label: 'Work orders', hint: 'Assigned field work' },
    { to: '/operations/reports', label: 'Daily reports', hint: 'Crew reports and approvals' }, { to: '/operations/production', label: 'Production', hint: 'Quantities installed' },
    { to: '/operations/issues', label: 'Issues', hint: 'Field problems and delays' }, { to: '/operations/progress', label: 'Progress', hint: 'Planned versus installed' },
    { to: '/operations/documentation', label: 'Field documentation', hint: 'Notes, measurements, GPS and photos' }, { to: '/operations/field', label: 'Field worker', hint: 'The crew member view' },
    { to: '/operations/foreman', label: 'Foreman', hint: 'The crew lead view' },
  ],
  resources: [
    { to: '/resources', label: 'Inventory', end: true, hint: 'Materials on hand and low stock' }, { to: '/resources/requests', label: 'Requests', hint: 'Material requests' },
    { to: '/resources/allocation', label: 'Allocation', hint: 'Materials by project' },
  ],
  ai: [
    { to: '/ai', label: 'Smart checks', end: true, hint: 'Rule-based checks on your records' }, { to: '/ai/automations', label: 'Automations', hint: 'Rules that watch your records' },
    { to: '/ai/notifications', label: 'Notifications', hint: 'Open checks to review' }, { to: '/ai/activity', label: 'Activity', hint: 'Who reviewed and changed what' },
    { to: '/ai/setup', label: 'AI assistant setup', hint: 'The assistant and its rules' },
  ],
};

/** Pages outside the sections: the research agent (top bar) and the account menu's pages. */
export const ACCOUNT_PAGES: NavPage[] = [
  { to: '/research', label: 'Research agent', hint: 'AI search: underground and aerial infrastructure, GIS records' },
  { to: '/account', label: 'Account settings', hint: 'Profile, password and company' },
  { to: '/billing', label: 'Billing', hint: 'Plan, invoices and payment' },
];

/** The section a path belongs to ('/' is the dashboard). */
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

/** Detail pages: their parent page and what one record is called (the page names the record itself). */
const DETAILS: { re: RegExp; parent: string; noun: string }[] = [
  { re: /^\/projects\/(?!new$)[^/]+/, parent: '/projects', noun: 'Project' },
  { re: /^\/fiber\/cables\/[^/]+/, parent: '/fiber', noun: 'Cable' },
  { re: /^\/fiber\/closures\/[^/]+/, parent: '/fiber/closures', noun: 'Closure' },
  { re: /^\/fiber\/search/, parent: '/fiber', noun: 'Search results' },
  { re: /^\/operations\/work-orders\/[^/]+/, parent: '/operations/work-orders', noun: 'Work order' },
  { re: /^\/operations\/reports\/new$/, parent: '/operations/reports', noun: 'New daily report' },
  { re: /^\/operations\/reports\/[^/]+\/edit$/, parent: '/operations/reports', noun: 'Edit daily report' },
  { re: /^\/operations\/reports\/[^/]+/, parent: '/operations/reports', noun: 'Daily report' },
];

export interface Crumb { label: string; to?: string }

/**
 * Breadcrumbs for a path: Dashboard › Section › Page › Record. The last crumb is the current page (no link).
 * `title` names the record on a detail page (e.g. the project name), when the page has provided it.
 */
export function crumbsFor(pathname: string, title?: string): Crumb[] {
  const s = sectionOf(pathname);
  const out: Crumb[] = [{ label: 'Dashboard', to: '/' }];
  if (!s || s.id === 'dashboard') {
    const acct = ACCOUNT_PAGES.find((p) => pathname === p.to || pathname.startsWith(`${p.to}/`));
    if (acct) out.push({ label: acct.label });
    return out.length > 1 ? out : [];
  }
  out.push({ label: s.label, to: s.path });
  const detail = DETAILS.find((d) => d.re.test(pathname));
  if (detail) {
    const parent = SECTION_PAGES[s.id]?.find((p) => p.to === detail.parent);
    if (parent && parent.to !== s.path) out.push({ label: parent.label, to: parent.to });
    out.push({ label: title || detail.noun });
  } else {
    const page = pageOf(pathname);
    if (page && page.to !== s.path) out.push({ label: page.label });
  }
  const last = out[out.length - 1];
  if (last.to === pathname || (last.to && pathname === s.path)) delete last.to;
  return out;
}

/** The phone tab bar: the four places crews and managers go most, plus the full menu. */
export const MOBILE_TABS = ['dashboard', 'projects', 'mapping', 'operations'] as const;
