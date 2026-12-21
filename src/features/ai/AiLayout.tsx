import { SECTION_PAGES } from '@/core/navigation';
import { SectionLayout } from '@/layout/SectionLayout';

const TABS = SECTION_PAGES.ai;

export function AiLayout() {
  return (
    <SectionLayout eyebrow="AI" title="Ractify AI" tabsLabel="Ractify AI sections"
      lede="Ask about underground and aerial infrastructure anywhere: utility networks, GIS records and who serves an area."
      tabs={TABS} />
  );
}
