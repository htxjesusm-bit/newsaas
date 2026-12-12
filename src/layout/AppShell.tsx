import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { GlobalSearch } from './GlobalSearch';
import { AssistantPanel } from './AssistantPanel';
import { useSession } from '@/core/company/SessionProvider';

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

  useEffect(() => setNavOpen(false), [pathname]);

  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <Sidebar open={navOpen} onNavigate={() => setNavOpen(false)} />
      {navOpen && <div className="scrim scrim--nav" onClick={() => setNavOpen(false)} />}
      <div className="shell__main">
        <Topbar onMenu={() => setNavOpen(true)} onSearch={() => setSearchOpen(true)} onAssistant={() => setAssistantOpen(true)} />
        <main id="main" className="page">
          {syncError && <p className="notice notice--warn" role="alert">A change was not saved and has been undone: {syncError} <button className="link" onClick={dismissSyncError}>Dismiss</button></p>}
          <Outlet />
        </main>
      </div>
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <AssistantPanel open={assistantOpen} onClose={() => setAssistantOpen(false)} />
    </div>
  );
}
