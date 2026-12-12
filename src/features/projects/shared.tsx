import { Badge } from '@/components/ui/Badge';
import { HEALTH, REQ_STATE, STAGE_BY_ID, type ReqState } from '@/core/projects/meta';
import type { Project, ProjectStage } from '@/core/data/types';
import { useSession } from '@/core/company/SessionProvider';

export const StageBadge = ({ stage }: { stage: ProjectStage }) => <Badge tone={STAGE_BY_ID[stage].tone} dot>{STAGE_BY_ID[stage].label}</Badge>;
export const HealthBadge = ({ status }: { status: Project['status'] }) => <Badge tone={HEALTH[status].tone}>{HEALTH[status].label}</Badge>;
export const ReqBadge = ({ state }: { state: ReqState }) => <Badge tone={REQ_STATE[state].tone}>{REQ_STATE[state].label}</Badge>;

export function useStaffName() {
  const { data } = useSession();
  return (id?: string) => data.staff.find((s) => s.id === id)?.name ?? 'Unassigned';
}

export const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

import type { ProjectPlan } from '@/core/data/types';
export interface TabProps { project: Project; plan: ProjectPlan; canManage: boolean }
