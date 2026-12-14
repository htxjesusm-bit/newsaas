import { Check, ChevronsUpDown } from 'lucide-react';
import { useSession } from '@/core/company/SessionProvider';
import { ROLE_LABELS } from '@/core/auth/permissions';
import { CompanyAvatar } from '@/components/ui/Badge';
import { Popover } from '@/components/ui/Popover';

/** The active company and role; switches company when the user belongs to more than one. */
export function CompanySwitcher() {
  const { company, memberships, switchCompany, role } = useSession();
  return (
    <Popover
      label="Switch company"
      align="left"
      className="company-menu"
      trigger={({ toggle, open }) => (
        <button className="company-switch" onClick={toggle} aria-expanded={open} aria-haspopup="dialog" aria-label={`Company: ${company.name}, ${ROLE_LABELS[role]}. Switch company`}>
          <CompanyAvatar name={company.name} logoUrl={company.logoUrl} initials={company.accentInitials} size={26} />
          <span className="company-switch__text">
            <span className="company-switch__name">{company.name}</span>
            <span className="company-switch__meta">{ROLE_LABELS[role]}</span>
          </span>
          <ChevronsUpDown size={15} aria-hidden />
        </button>
      )}
    >
      {(close) => (
        <ul className="menu">
          <li className="menu__heading">Your companies</li>
          {memberships.map((m) => (
            <li key={m.companyId}>
              <button className="menu__item" onClick={() => { if (m.companyId !== company.id) switchCompany(m.companyId); close(); }}>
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
  );
}
