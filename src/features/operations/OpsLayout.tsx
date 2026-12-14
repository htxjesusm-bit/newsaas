import { SECTION_PAGES } from '@/core/navigation';
import { SectionLayout } from '@/layout/SectionLayout';
import { OPS_NOTE } from './shared';

const TABS = SECTION_PAGES.operations;

export function OpsLayout() {
  return (
    <SectionLayout eyebrow="Construction" title="Field Operations" tabsLabel="Field operations sections" tabs={TABS}
      hideHeaderOn={/^\/operations\/(work-orders|reports)\/[^/]+/}
      lede="Work orders, daily production, field reports and issues, from the crew in the field to the project manager."
      notice={OPS_NOTE} />
  );
}
