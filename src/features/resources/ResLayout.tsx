import { SECTION_PAGES } from '@/core/navigation';
import { SectionLayout } from '@/layout/SectionLayout';

export const RES_NOTE = 'Purchasing systems are not connected; record orders in your existing tools.';
const TABS = SECTION_PAGES.resources;

export function ResLayout() {
  return (
    <SectionLayout eyebrow="Materials" title="Materials" tabsLabel="Materials sections"
      lede="Fiber, conduit, handholes and other material on hand, requested and allocated to projects."
      notice={RES_NOTE} tabs={TABS} />
  );
}
