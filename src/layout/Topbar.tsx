import { TrialBadge } from '@/features/billing/TrialContext';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/core/auth/AuthProvider';
import { Bell, CircleUserRound, CreditCard, DatabaseZap, LogOut, Menu, Search, MessageSquareText, Settings } from 'lucide-react';
import { AiMark } from '@/components/ui/AiMark';
import { usePlatformAdmin } from '@/features/dataops/usePlatformAdmin';
import { CompanySwitcher } from './CompanySwitcher';
import { useSession } from '@/core/company/SessionProvider';
import { ROLE_LABELS } from '@/core/auth/permissions';
import { timeAgo } from '@/core/format';
import { Popover } from '@/components/ui/Popover';
import { BrandMark } from '@/components/ui/BrandMark';
import { pendingChanges } from '@/core/data/sync';

export function Topbar({ onMenu, onSearch, onAssistant }: { onMenu: () => void; onSearch: () => void; onAssistant: () => void }) {
  const { user, company, role, data, isLocal, sync } = useSession();
  const { status, signOut } = useAuth();
  const navigate = useNavigate();
  const platformAdmin = usePlatformAdmin(status === 'signed_in');
  const [read, setRead] = useState<Set<string>>(new Set());

  const notifications = data.alerts.filter((a) => a.severity !== 'info');
  const unread = notifications.filter((n) => !read.has(n.id)).length;
  const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

  return (
    <div className="topbar">
      <button className="icon-btn topbar__menu" onClick={onMenu} aria-label="Open navigation"><Menu size={20} /></button>
      <Link to="/" className="topbar__brand" aria-label="Home"><BrandMark /></Link>
      <div className="topbar__company"><CompanySwitcher /></div>

      <button className="topbar__search" onClick={onSearch} aria-label="Search">
        <Search size={16} aria-hidden />
        <span>Search pages and settings…</span>
        <kbd>{isMac ? '⌘' : 'Ctrl'} K</kbd>
      </button>

      <div className="topbar__spacer" />

      <TrialBadge />

      {isLocal
        ? <span className="demo-pill" title="Automated-test workspace: nothing is saved">Test workspace · not saved</span>
        : <span className={`sync-pill sync-pill--${sync.status}`} role="status" aria-live="polite" title={sync.message}>
            {sync.status === 'saved' ? 'All changes saved' : sync.status === 'saving' ? `Saving${sync.pending > 1 ? ` ${sync.pending} changes` : ''}…` : sync.status === 'offline' ? `Offline · ${sync.pending} change${sync.pending === 1 ? '' : 's'} waiting` : 'Save problem'}
          </span>}

      <div className="ai-dock" role="group" aria-label="Ractify AI tools">
        <Link className="ai-dock__main" to="/ai" aria-label="Ractify AI">
          <span className="ai-dock__spark" aria-hidden><AiMark size={16} /></span>
          <span className="ai-dock__text"><b>Ractify AI</b><small>Research any area</small></span>
        </Link>
        <button type="button" className="ai-dock__ask" onClick={onAssistant} aria-label="Assistant" title="Ask the assistant about your map records">
          <MessageSquareText size={17} aria-hidden /><span className="ai-dock__label">Ask</span>
        </button>
      </div>

      <Popover
        label="Notifications"
        trigger={({ toggle }) => (
          <button className="icon-btn" onClick={toggle} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
            <Bell size={20} />
            {unread > 0 && <span className="icon-btn__count">{unread}</span>}
          </button>
        )}
      >
        {(close) => (
          <div className="notif">
            <div className="notif__head">
              <strong>Notifications</strong>
              <button className="link-btn" disabled={unread === 0} onClick={() => setRead(new Set(notifications.map((n) => n.id)))}>Mark all read</button>
            </div>
            {notifications.length === 0 && <p className="empty">You’re all caught up.</p>}
            <ul>
              {notifications.map((n) => (
                <li key={n.id} className={read.has(n.id) ? 'notif__item is-read' : 'notif__item'}>
                  <Link to={n.projectId ? `/projects/${n.projectId}` : '/#alerts'} onClick={() => { setRead((r) => new Set(r).add(n.id)); close(); }}>
                    <span className={`sev-dot sev-dot--${n.severity}`} aria-hidden />
                    <span>
                      <span className="notif__title">{n.title}</span>
                      <span className="notif__time">{timeAgo(n.createdAt)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Popover>

      <Popover
        label="Account"
        trigger={({ toggle }) => (
          <button className="icon-btn icon-btn--avatar" onClick={toggle} aria-label="Account menu">
            <CircleUserRound size={26} />
          </button>
        )}
      >
        {(close) => (
          <div className="menu menu--wide">
            <div className="profile">
              <strong>{user.name}</strong>
              <span>{user.email}</span>
              <span>{ROLE_LABELS[role]} · {company.name}</span>
            </div>
            <Link className="menu__item" to="/account" onClick={close}><Settings size={16} /> <span className="menu__grow">Account settings</span></Link>
            <Link className="menu__item" to="/billing" onClick={close}><CreditCard size={16} /> <span className="menu__grow">Billing</span></Link>
            {platformAdmin && <Link className="menu__item" to="/data-ops" onClick={close}><DatabaseZap size={16} /> <span className="menu__grow">Data operations</span></Link>}
            {status === 'signed_in'
              ? <button className="menu__item" onClick={() => { if (pendingChanges() > 0 && !window.confirm('Some changes have not reached the server yet (you may be offline). Signing out will discard them. Sign out anyway?')) return; void signOut().then(() => navigate('/signin')); }}><LogOut size={16} /> <span className="menu__grow">Sign out</span></button>
              : <Link className="menu__item" to="/home"><LogOut size={16} /> <span className="menu__grow">Leave test workspace</span></Link>}
          </div>
        )}
      </Popover>
    </div>
  );
}
