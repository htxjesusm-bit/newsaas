import type { DashboardData } from '@/core/data/types';
import type { Material, ResourceData } from './types';

export const daysUntil = (iso: string) => Math.round((new Date(iso).getTime() - new Date(new Date().toDateString()).getTime()) / 86400000);
export const projectName = (d: DashboardData, id?: string) => d.projects.find((p) => p.id === id)?.name ?? '—';

export const lowStock = (m: Material) => m.onHand <= m.reorderPoint;
export const allocated = (m: Material) => Object.values(m.allocations).reduce((a, b) => a + b, 0);
export const available = (m: Material) => m.onHand - allocated(m);

/** Open (requested/approved) quantity per material, to flag shortages beyond what is on hand. */
export const pendingQty = (r: ResourceData, materialId: string) => r.requests.filter((q) => q.materialId === materialId && (q.status === 'requested' || q.status === 'approved')).reduce((a, q) => a + q.qty, 0);
