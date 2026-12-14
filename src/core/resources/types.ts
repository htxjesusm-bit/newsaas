import type { ID } from '@/core/data/types';

export const MATERIAL_CATEGORIES = ['Fiber cable', 'Conduit', 'Handholes & vaults', 'Fittings', 'Closures', 'Poles & hardware', 'Other'] as const;
export interface Material {
  id: ID; companyId: ID; sku: string; name: string; category: string; unit: string;
  onHand: number; reorderPoint: number; location: string; allocations: Record<ID, number>; used: number;
}

export type RequestStatus = 'requested' | 'approved' | 'declined' | 'fulfilled';
export interface MaterialRequest {
  id: ID; companyId: ID; materialId: ID; qty: number; projectId: ID; neededBy: string; requestedBy: string;
  reason?: string; status: RequestStatus; decidedBy?: string; decisionNote?: string; createdAt: string;
}

/** Materials and material requests (people, crews, schedules, equipment and fleet were removed 2026-12-14). */
export interface ResourceData { materials: Material[]; requests: MaterialRequest[] }
