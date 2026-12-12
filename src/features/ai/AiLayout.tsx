import { SectionLayout } from '@/layout/SectionLayout';

const TABS = [
  { to: '/ai', label: 'Smart checks', end: true }, { to: '/ai/automations', label: 'Automations' }, { to: '/ai/notifications', label: 'Notifications' },
  { to: '/ai/activity', label: 'Activity' }, { to: '/ai/setup', label: 'AI assistant setup' },
];

export function AiLayout() {
  return (
    <SectionLayout eyebrow="Section 7" title="Smart Tools & Automation" tabsLabel="Smart tools sections"
      lede="Automatic checks across your projects, crews and materials, so problems surface before they cost you."
      notice={<><strong>Rule-based, not AI.</strong> Every check here is a fixed rule applied to your own records, and each one shows its rule and numbers. No AI model is connected yet (see AI assistant setup). Sample data; reviews and automations last for this browser session only.</>}
      tabs={TABS} />
  );
}
