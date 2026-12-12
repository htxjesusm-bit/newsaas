import { SectionLayout } from '@/layout/SectionLayout';
import { OPS_NOTE } from './shared';

const TABS = [
  { to: '/operations', label: 'Overview', end: true }, { to: '/operations/work-orders', label: 'Work orders' }, { to: '/operations/reports', label: 'Daily reports' },
  { to: '/operations/production', label: 'Production' }, { to: '/operations/issues', label: 'Issues' }, { to: '/operations/progress', label: 'Progress' },
  { to: '/operations/documentation', label: 'Field documentation' }, { to: '/operations/field', label: 'Field worker' }, { to: '/operations/foreman', label: 'Foreman' },
];

export function OpsLayout() {
  return (
    <SectionLayout eyebrow="Section 5" title="Field Operations" tabsLabel="Field operations sections" tabs={TABS}
      hideHeaderOn={/^\/operations\/(work-orders|reports)\/[^/]+/}
      lede="Work orders, daily production, field reports and issues, from the crew in the field to the project manager."
      notice={<><strong>Sample data.</strong> {OPS_NOTE}</>} />
  );
}
