import { useMemo } from 'react';
import { useSession } from '@/core/company/SessionProvider';
import { uid } from '@/core/ids';
import { defaultAi } from './findings';
import type { AiData, AutomationRule, FindingReview, ReviewStatus } from './types';

/** Reviews, automation rules and activity. Session-only: there is no backend yet. */
export function useAiActions() {
  const { user, company, update } = useSession();
  return useMemo(() => {
    const set = (fn: (a: AiData) => AiData) => update((d) => ({ ...d, ai: fn(d.ai) }));
    const log = (text: string) => ({ id: uid('ai'), at: new Date().toISOString(), by: user.name, text });
    return {
      review: (findingId: string, title: string, status: ReviewStatus, note: string) => set((a) => {
        const r: FindingReview = { findingId, status, note, by: user.name, at: new Date().toISOString() };
        return { ...a, reviews: [r, ...a.reviews.filter((x) => x.findingId !== findingId)], activity: [log(`${status === 'dismissed' ? 'Dismissed' : 'Acknowledged'} "${title}"${note ? `: ${note}` : ''}`), ...a.activity] };
      }),
      reopen: (findingId: string, title: string) => set((a) => ({ ...a, reviews: a.reviews.filter((x) => x.findingId !== findingId), activity: [log(`Reopened "${title}"`), ...a.activity] })),
      addRule: (r: Pick<AutomationRule, 'name' | 'category' | 'minSeverity'>) => set((a) => ({ ...a, rules: [...a.rules, { ...r, id: uid('rule'), companyId: company.id, enabled: true, createdBy: user.name }], activity: [log(`Created automation "${r.name}"`), ...a.activity] })),
      toggleRule: (id: string) => set((a) => { const r = a.rules.find((x) => x.id === id); return r ? { ...a, rules: a.rules.map((x) => (x.id === id ? { ...x, enabled: !x.enabled } : x)), activity: [log(`${r.enabled ? 'Turned off' : 'Turned on'} automation "${r.name}"`), ...a.activity] } : a; }),
      deleteRule: (id: string) => set((a) => { const r = a.rules.find((x) => x.id === id); return r ? { ...a, rules: a.rules.filter((x) => x.id !== id), activity: [log(`Deleted automation "${r.name}"`), ...a.activity] } : a; }),
      restoreDefaults: () => set((a) => ({ ...a, rules: defaultAi(company.id).rules, activity: [log('Restored default automations'), ...a.activity] })),
    };
  }, [user.name, company.id, update]);
}
