import { Card } from '@/components/ui/Card';
import { useSession } from '@/core/company/SessionProvider';
import { SectionLayout } from '@/layout/SectionLayout';

export const FIN_NOTE = 'Your internal project finances. Estimates and projections are labeled and are never recorded costs. No accounting system is connected; export CSV to bring figures into your accounting software.';
const TABS = [
  { to: '/finance', label: 'Overview', end: true }, { to: '/finance/budgets', label: 'Budgets' }, { to: '/finance/costs', label: 'Job costs' },
  { to: '/finance/change-orders', label: 'Change orders' }, { to: '/finance/revenue', label: 'Billing & retainage' }, { to: '/finance/library', label: 'Cost library' },
  { to: '/finance/data', label: 'Export' },
];

export function FinLayout() {
  const { can } = useSession();
  if (!can('finance.view')) {
    return <div className="stack"><header className="page-head"><p className="eyebrow">Finance</p><h1>Finance</h1></header><Card><p className="empty">Your role does not have access to company financial records. Ask an owner or administrator if you need it.</p></Card></div>;
  }
  return (
    <SectionLayout eyebrow="Business" title="Finance & Job Costing" tabsLabel="Finance sections"
      lede="Budgets, actual costs, estimates and profit for each project, with every formula shown."
      notice={FIN_NOTE} tabs={TABS} />
  );
}
