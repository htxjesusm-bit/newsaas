import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, Menu as MenuIcon, X } from 'lucide-react';
import { BRAND } from '@/config/brand';
import { SECTIONS, type SectionDef } from '@/core/sections';
import { ACCOUNT_PAGES, MOBILE_TABS, SECTION_PAGES, sectionOf, type NavPage } from '@/core/navigation';
import { useSession } from '@/core/company/SessionProvider';
import { Popover } from '@/components/ui/Popover';
import { headingCase } from '@/core/text/case';

/** Sections and pages this user's role can open (pages that would only say "no access" are left out). */
export function useNavSections() {
  const { can } = useSession();
  const pages = (s: SectionDef): NavPage[] => (SECTION_PAGES[s.id] ?? []).filter((p) => p.to !== '/projects/new' || can('projects.manage'));
  return SECTIONS.map((s) => ({ s, pages: pages(s) }));
}

const SHORT: Record<string, string> = { dashboard: 'Home', projects: 'Projects', mapping: 'Map', operations: 'Field' };

/** Desktop: every section in one row; a section with several pages opens a menu of them. */
export function MainNav() {
  const sections = useNavSections();
  return (
    <nav className="mainnav" aria-label="Main">
      <ul className="mainnav__list">
        {sections.map(({ s, pages }) => (
          <li key={s.id} className="mainnav__item">
            <NavLink to={s.path} end={s.path === '/'} className={({ isActive }) => `mainnav__link${isActive ? ' is-active' : ''}`}>{s.label}</NavLink>
            {pages.length > 1 && (
              <Popover label={`${s.label} pages`} align="left" className="megamenu" trigger={({ toggle, open }) => (
                <button className={`mainnav__more${open ? ' is-open' : ''}`} onClick={toggle} aria-expanded={open} aria-haspopup="menu" aria-label={`${s.label} pages`}><ChevronDown size={14} aria-hidden /></button>
              )}>
                {(close) => (
                  <div className="megamenu__body">
                    <p className="megamenu__title"><s.icon size={16} aria-hidden /> {s.label}</p>
                    <p className="megamenu__summary">{s.summary}</p>
                    <ul className="megamenu__grid">
                      {pages.map((p) => (
                        <li key={p.to}>
                          <NavLink to={p.to} end={p.end} onClick={close} className={({ isActive }) => `megamenu__link${isActive ? ' is-active' : ''}`}>
                            <span className="megamenu__label">{headingCase(p.label)}</span>
                            {p.hint && <span className="megamenu__hint">{p.hint}</span>}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Popover>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Tablet and phone: the full map of the app in a panel, the current section open. */
export function NavDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const sections = useNavSections();
  const { pathname } = useLocation();
  const current = sectionOf(pathname)?.id;
  const [expanded, setExpanded] = useState<string | undefined>(current);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) { setExpanded(current); setTimeout(() => panel.current?.querySelector<HTMLElement>('a, button')?.focus(), 0); } }, [open, current]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="scrim scrim--nav" onClick={onClose} />
      <div className="navdrawer" role="dialog" aria-modal="true" aria-label="Navigation" ref={panel}>
        <div className="navdrawer__head">
          <Link to="/" className="navdrawer__logo" onClick={onClose} aria-label={`${BRAND.name} home`}><img src={BRAND.markUrl} alt="" width="520" height="540" /></Link>
          <button className="icon-btn" onClick={onClose} aria-label="Close navigation"><X size={20} /></button>
        </div>
        <nav aria-label="All sections">
          <ul className="navdrawer__list">
            {sections.map(({ s, pages }) => (
              <li key={s.id} className={current === s.id ? 'is-current' : ''}>
                <div className="navdrawer__row">
                  <NavLink to={s.path} end={s.path === '/'} onClick={onClose} className={({ isActive }) => `navdrawer__link${isActive ? ' is-active' : ''}`}><s.icon size={18} aria-hidden /> {s.label}</NavLink>
                  {pages.length > 1 && (
                    <button className="navdrawer__toggle" aria-expanded={expanded === s.id} aria-label={`${expanded === s.id ? 'Hide' : 'Show'} ${s.label} pages`} onClick={() => setExpanded(expanded === s.id ? undefined : s.id)}>
                      <ChevronDown size={16} aria-hidden />
                    </button>
                  )}
                </div>
                {pages.length > 1 && expanded === s.id && (
                  <ul className="navdrawer__sub">
                    {pages.map((p) => <li key={p.to}><NavLink to={p.to} end={p.end} onClick={onClose} className={({ isActive }) => `navdrawer__sublink${isActive ? ' is-active' : ''}`}>{headingCase(p.label)}</NavLink></li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          <ul className="navdrawer__list navdrawer__list--account">
            {ACCOUNT_PAGES.map((p) => <li key={p.to}><NavLink to={p.to} onClick={onClose} className={({ isActive }) => `navdrawer__link${isActive ? ' is-active' : ''}`}>{p.label}</NavLink></li>)}
          </ul>
        </nav>
      </div>
    </>
  );
}

/** Phone: the places used most, one tap away. Hidden on the map, which has its own bottom bar. */
export function BottomNav({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation();
  if (pathname.startsWith('/mapping')) return null;
  const tabs = MOBILE_TABS.map((id) => SECTIONS.find((s) => s.id === id)!).filter(Boolean);
  return (
    <nav className="bottomnav" aria-label="Quick">
      {tabs.map((s) => (
        <NavLink key={s.id} to={s.path} end={s.path === '/'} className={({ isActive }) => `bottomnav__tab${isActive ? ' is-active' : ''}`}>
          <s.icon size={20} aria-hidden /><span>{SHORT[s.id] ?? s.label}</span>
        </NavLink>
      ))}
      <button className="bottomnav__tab" onClick={onMenu} aria-label="All sections"><MenuIcon size={20} aria-hidden /><span>More</span></button>
    </nav>
  );
}

