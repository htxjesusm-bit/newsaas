import { day } from './demoDates';
import type { ResourceData } from '@/core/resources/types';

const lone: ResourceData = {
  materials: [
    { id: 'm1', companyId: 'c-lonestar', sku: 'CBL-288', name: '288-ct loose-tube fiber', category: 'Fiber cable', unit: 'ft', onHand: 22000, reorderPoint: 8000, location: 'Yard', allocations: { p2: 14000, p1: 3000 }, used: 5200 },
    { id: 'm2', companyId: 'c-lonestar', sku: 'CND-20', name: '2" HDPE conduit', category: 'Conduit', unit: 'ft', onHand: 4200, reorderPoint: 5000, location: 'Yard', allocations: { p2: 3800 }, used: 9100 },
    { id: 'm3', companyId: 'c-lonestar', sku: 'HH-3042', name: '30x48 handhole', category: 'Handholes & vaults', unit: 'ea', onHand: 14, reorderPoint: 6, location: 'Yard', allocations: { p1: 6 }, used: 22 },
    { id: 'm4', companyId: 'c-lonestar', sku: 'CLS-48', name: '48-fiber splice closure', category: 'Closures', unit: 'ea', onHand: 5, reorderPoint: 4, location: 'Shop', allocations: { p5: 3 }, used: 9 },
    { id: 'm5', companyId: 'c-lonestar', sku: 'PLE-40', name: '40 ft class 4 pole', category: 'Poles & hardware', unit: 'ea', onHand: 0, reorderPoint: 2, location: 'Supplier', allocations: {}, used: 3 },
  ],
  requests: [
    { id: 'rq1', companyId: 'c-lonestar', materialId: 'm2', qty: 3000, projectId: 'p2', neededBy: day(4), requestedBy: 'Dale Whitfield', reason: 'Sample: shortage ahead of Monday pull', status: 'requested', createdAt: new Date().toISOString() },
    { id: 'rq2', companyId: 'c-lonestar', materialId: 'm3', qty: 4, projectId: 'p1', neededBy: day(6), requestedBy: 'Marcus Reyes', status: 'approved', decidedBy: 'Jordan Ellis', createdAt: new Date().toISOString() },
  ],
};
const ridge: ResourceData = {
  materials: [{ id: 'rm1', companyId: 'c-ridgeline', sku: 'CND-125', name: '1.25" HDPE conduit', category: 'Conduit', unit: 'ft', onHand: 1800, reorderPoint: 3000, location: 'Yard', allocations: { r2: 1800 }, used: 0 }],
  requests: [],
};

export const resourcesFor = (companyId: string): ResourceData => structuredClone(companyId === 'c-lonestar' ? lone : companyId === 'c-ridgeline' ? ridge : { materials: [], requests: [] });
