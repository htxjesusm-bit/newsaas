import { SECTION_PAGES } from '@/core/navigation';
import { SectionLayout } from '@/layout/SectionLayout';

const TABS = SECTION_PAGES.ai;

export function AiLayout() {
  return (
    <SectionLayout eyebrow="Insights" title="Smart Tools & Automation" tabsLabel="Smart tools sections"
      lede="Automatic checks across your projects, crews and materials, so problems surface before they cost you."
      notice={<><strong>Rule-based, not AI.</strong> Every check here is a fixed rule applied to your own records, and each one shows its rule and numbers. No AI model is involved.</>}
      tabs={TABS} />
  );
}
