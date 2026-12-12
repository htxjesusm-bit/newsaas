import { SectionLayout } from '@/layout/SectionLayout';

export const RES_NOTE = 'Payroll, time clocks and purchasing systems are not connected; record those in your existing tools.';
const TABS = [
  { to: '/resources', label: 'Overview', end: true }, { to: '/resources/people', label: 'People' }, { to: '/resources/crews', label: 'Crews' },
  { to: '/resources/schedule', label: 'Schedule' }, { to: '/resources/equipment', label: 'Equipment' }, { to: '/resources/fleet', label: 'Fleet' },
  { to: '/resources/materials', label: 'Materials' }, { to: '/resources/requests', label: 'Requests' }, { to: '/resources/allocation', label: 'Allocation' },
];

export function ResLayout() {
  return (
    <SectionLayout eyebrow="Resources" title="People & Equipment" tabsLabel="People and equipment sections"
      lede="Your employees, crews, equipment, vehicles and materials, and where each one is needed."
      notice={RES_NOTE} tabs={TABS} />
  );
}
