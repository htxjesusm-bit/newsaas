import { NavLink } from 'react-router-dom';
import { Check, ChevronsUpDown, CreditCard } from 'lucide-react';
import { SECTIONS } from '@/core/sections';
import { useSession } from '@/core/company/SessionProvider';
import { ROLE_LABELS } from '@/core/auth/permissions';
import { CompanyAvatar } from '@/components/ui/Badge';
import { Popover } from '@/components/ui/Popover';

export function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const { company, memberships, switchCompany, role } = useSession();

  return (
    <aside className={`sidebar${open ? ' sidebar--open' : ''}`} aria-label="Primary">
      <div className="sidebar__brand">
        <span className="brand-mark" aria-hidden>F</span>
        <span className="brand-name">FiberOps</span>
      </div>

      <Popover
        label="Switch company"
        align="left"
        className="company-menu"
        trigger={({ toggle, open: isOpen }) => (
          <button className="company-switch" onClick={toggle} aria-expanded={isOpen} aria-haspopup="dialog">
            <CompanyAvatar name={company.name} logoUrl={company.logoUrl} initials={company.accentInitials} />
            <span className="company-switch__text">
              <span className="company-switch__name">{company.name}</span>
              <span className="company-switch__meta">{ROLE_LABELS[role]}</span>
            </span>
            <ChevronsUpDown size={16} aria-hidden />
          </button>
        )}
      >
        {(close) => (
          <ul className="menu">
            <li className="menu__heading">Your companies</li>
            {memberships.map((m) => (
              <li key={m.companyId}>
                <button
                  className="menu__item"
                  onClick={() => { if (m.companyId !== company.id) switchCompany(m.companyId); close(); }}
                >
                  <CompanyAvatar name={m.company.name} logoUrl={m.company.logoUrl} initials={m.company.accentInitials} size={24} />
                  <span className="menu__grow">
                    <span className="menu__label">{m.company.name}</span>
                    <span className="menu__meta">{ROLE_LABELS[m.role]}</span>
                  </span>
                  {m.companyId === company.id && <Check size={16} aria-label="Current company" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Popover>

      <nav className="nav">
        <p className="nav__heading">Platform</p>
        <ul>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <NavLink to={s.path} end={s.path === '/'} onClick={onNavigate} className={({ isActive }) => `nav__link${isActive ? ' is-active' : ''}`}>
                <s.icon size={18} aria-hidden />
                <span className="nav__label">{s.label}</span>
                {s.status === 'planned' && <span className="nav__soon">Soon</span>}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <NavLink to="/billing" onClick={onNavigate} className={({ isActive }) => `nav__link${isActive ? ' is-active' : ''}`}><CreditCard size={18} aria-hidden /><span className="nav__label">Billing</span></NavLink>

      <p className="sidebar__foot">Sections marked “Soon” are not built yet. Open one to see what is planned.</p>
    </aside>
  );
}
