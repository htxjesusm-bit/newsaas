import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Topbar } from './Topbar';
import { GlobalSearch } from './GlobalSearch';
import { AssistantPanel } from './AssistantPanel';
import { BottomNav, NavDrawer } from './GlobalNav';
import { Breadcrumbs, CrumbProvider } from './Crumbs';
import { useSession } from '@/core/company/SessionProvider';

/**
 * The signed-in frame: one top bar (logo, company, sections with a menu of their pages, search, assistant,
 * notifications, account), breadcrumbs above the page, and on phones a bottom tab bar. No left sidebar: pages carry
 * their own tabs and actions where the work is.
 */
export function AppShell() {
  const [navOpen, setNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const { pathname } = useLocation();
  const { syncError, dismissSyncError } = useSession();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(true); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => { setNavOpen(false); window.scrollTo?.(0, 0); }, [pathname]);
  const map = pathname.startsWith('/mapping');

  return (
    <CrumbProvider>
      <div className={`shell${map ? ' shell--map' : ''}`}>
        <a className="skip-link" href="#main">Skip to content</a>
        <header className="appbar">
          <Topbar onMenu={() => setNavOpen(true)} onSearch={() => setSearchOpen(true)} onAssistant={() => setAssistantOpen(true)} />
        </header>
        <NavDrawer open={navOpen} onClose={() => setNavOpen(false)} onSearch={() => { setNavOpen(false); setSearchOpen(true); }} onAssistant={() => { setNavOpen(false); setAssistantOpen(true); }} />
        <main id="main" className="page">
          {!map && <Breadcrumbs />}
          {syncError && <p className="notice notice--warn" role="alert">A change was not saved and has been undone: {syncError} <button className="link-btn" onClick={dismissSyncError}>Dismiss</button></p>}
          <Outlet />
        </main>
        <BottomNav onMenu={() => setNavOpen(true)} />
        <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
        <AssistantPanel open={assistantOpen} onClose={() => setAssistantOpen(false)} />
      </div>
    </CrumbProvider>
  );
}
