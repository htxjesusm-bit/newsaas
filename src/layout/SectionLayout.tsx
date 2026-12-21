import type { ReactNode } from 'react';
import { headingCase } from '@/core/text/case';
import { NavLink, Outlet, useLocation } from 'react-router-dom';

export interface SectionTab { to: string; label: string; end?: boolean }

/**
 * Shared frame for the multi-page sections: header, the section's page tabs (kept in view while scrolling), notice.
 * `hideHeaderOn` hides the big title on detail pages so each page has one heading.
 */
export function SectionLayout({ eyebrow, title, lede, notice, tabs, hideHeaderOn, tabsLabel, children }: {
  eyebrow: string; title: string; lede: string; notice?: ReactNode; tabs: SectionTab[]; hideHeaderOn?: RegExp; tabsLabel: string; children?: ReactNode;
}) {
  const { pathname } = useLocation();
  const compact = hideHeaderOn?.test(pathname) ?? false;
  return (
    <div className="stack">
      {!compact && (
        <header className="page-head">
          <p className="eyebrow">{eyebrow}</p>
          <h1>{headingCase(title)}</h1>
          <p className="lede">{lede}</p>
        </header>
      )}
      <nav className="fb-tabs" aria-label={tabsLabel}>
        {tabs.map((t) => <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `fb-tabs__link${isActive ? ' is-active' : ''}`}>{headingCase(t.label)}</NavLink>)}
      </nav>
      {notice && <p className="notice" role="note">{notice}</p>}
      {children}
      <Outlet />
    </div>
  );
}
