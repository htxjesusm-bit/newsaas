import { useMemo } from 'react';
import { useSession } from '@/core/company/SessionProvider';
import { computeFindings, SEVERITY_RANK } from './findings';
import type { Finding, FindingReview } from './types';

export interface ReviewedFinding extends Finding { review?: FindingReview }

export function useFindings() {
  const { data } = useSession();
  return useMemo(() => {
    const all: ReviewedFinding[] = computeFindings(data).map((f) => ({ ...f, review: data.ai.reviews.find((r) => r.findingId === f.id) }));
    const open = all.filter((f) => !f.review);
    const notified = open.filter((f) => data.ai.rules.some((r) => r.enabled && r.category === f.category && SEVERITY_RANK[f.severity] >= SEVERITY_RANK[r.minSeverity]));
    return { all, open, notified };
  }, [data]);
}
