import { SECTION_PAGES } from '@/core/navigation';
import { SectionLayout } from '@/layout/SectionLayout';

export const RES_NOTE = 'Payroll, time clocks and purchasing systems are not connected; record those in your existing tools.';
const TABS = SECTION_PAGES.resources;

export function ResLayout() {
  return (
    <SectionLayout eyebrow="Resources" title="People & Equipment" tabsLabel="People and equipment sections"
      lede="Your employees, crews, equipment, vehicles and materials, and where each one is needed."
      notice={RES_NOTE} tabs={TABS} />
  );
}
