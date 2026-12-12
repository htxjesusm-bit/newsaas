import { Badge } from '@/components/ui/Badge';
import { formatUsd } from '@/core/format';
import type { ApprovalState } from '@/core/finance/types';

export const usd0 = (n: number) => formatUsd(Math.round(n));
export const Money = ({ n, neg }: { n: number; neg?: boolean }) => <span className={neg && n < 0 ? 'text-danger' : undefined}>{usd0(n)}</span>;
export const ApprovalBadge = ({ s }: { s: ApprovalState }) => <Badge tone={s === 'approved' ? 'success' : s === 'rejected' ? 'danger' : 'warning'} dot>{s === 'approved' ? 'Approved' : s === 'rejected' ? 'Rejected' : 'Pending approval'}</Badge>;
export const EstTag = () => <Badge tone="info">Estimate</Badge>;
export const ActualTag = () => <Badge tone="success">Recorded</Badge>;
export const num = (v: string) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : NaN; };
