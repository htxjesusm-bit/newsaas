import type { ID } from '@/core/data/types';
import type { Role } from '@/core/auth/permissions';

export type EmploymentStatus = 'active' | 'on_leave' | 'inactive';
export interface Certification { id: ID; name: string; issuer?: string; expires: string }
export interface Employee {
  id: ID; companyId: ID; name: string; role: Role; jobTitle: string; email: string; phone: string;
  status: EmploymentStatus; crewId?: ID; projectIds: ID[];
  qualifications: string[]; certifications: Certification[];
  emergencyContact: { name: string; relation: string; phone: string };
}

export const SPECIALTIES = ['Directional boring', 'Trenching', 'Aerial', 'Splicing', 'Testing', 'Potholing', 'Restoration', 'Conduit & cable pulling'] as const;
export interface CrewRecord { id: ID; companyId: ID; name: string; foremanId?: ID; memberIds: ID[]; specialties: string[] }

export interface Shift { id: ID; companyId: ID; crewId: ID; projectId: ID; date: string; start: string; end: string; location: string; note?: string; woId?: ID }

export type EquipStatus = 'available' | 'assigned' | 'maintenance' | 'out_of_service';
export type Condition = 'excellent' | 'good' | 'fair' | 'poor';
export const EQUIP_CATEGORIES = ['Boring machine', 'Excavator', 'Locating equipment', 'Trailer', 'Truck', 'Fusion splicer', 'OTDR tester', 'Other'] as const;
export interface ServiceRecord { id: ID; date: string; text: string; by: string }
export interface Equipment {
  id: ID; companyId: ID; code: string; name: string; category: string; ownership: 'owned' | 'leased' | 'rented';
  condition: Condition; status: EquipStatus; location: string; crewId?: ID; projectId?: ID;
  nextServiceDue?: string; lastInspection?: string; history: ServiceRecord[];
}

export interface Vehicle {
  id: ID; companyId: ID; unit: string; description: string; plate: string; mileage: number;
  status: 'available' | 'assigned' | 'maintenance'; assignedTo?: string; crewId?: ID;
  lastInspection?: string; nextServiceDue?: string; nextServiceMiles?: number; history: ServiceRecord[];
}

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

export interface ResourceData { employees: Employee[]; crews: CrewRecord[]; shifts: Shift[]; equipment: Equipment[]; vehicles: Vehicle[]; materials: Material[]; requests: MaterialRequest[] }
