import type { ID } from '@/core/data/types';

export const WORK_TYPES = [
  'Directional boring', 'Open trenching', 'Potholing', 'Conduit installation', 'Cable pulling', 'Handhole installation',
  'Restoration', 'Aerial / pole work', 'Fiber splicing', 'Testing',
] as const;
export type OpsWorkType = (typeof WORK_TYPES)[number];

export type WoStatus = 'scheduled' | 'in_progress' | 'blocked' | 'completed';
export type Priority = 'high' | 'normal' | 'low';

export interface OpsEntry { id: ID; at: string; by: string; text: string }

export interface WorkOrder {
  id: ID;
  companyId: ID;
  code: string;
  projectId: ID;
  title: string;
  location: string;
  workType: OpsWorkType;
  instructions: string;
  crewId?: ID;
  foreman: string;
  equipment: string[];
  priority: Priority;
  dueDate: string;
  status: WoStatus;
  plannedQty: number;
  unit: string;
  completedQty: number;
  /** Name of a mapped GIS feature this work relates to, if any. */
  gisName?: string;
  history: OpsEntry[];
}

export interface Production {
  boreFt: number; trenchFt: number; conduitFt: number; cableFt: number; structures: number; restorationSf: number; laborHours: number;
}
export const PRODUCTION_FIELDS: { key: keyof Production; label: string; unit: string }[] = [
  { key: 'boreFt', label: 'Bore footage', unit: 'ft' },
  { key: 'trenchFt', label: 'Trench footage', unit: 'ft' },
  { key: 'conduitFt', label: 'Conduit installed', unit: 'ft' },
  { key: 'cableFt', label: 'Cable pulled', unit: 'ft' },
  { key: 'structures', label: 'Structures installed', unit: 'ea' },
  { key: 'restorationSf', label: 'Restoration completed', unit: 'sq ft' },
  { key: 'laborHours', label: 'Labor hours', unit: 'hrs' },
];
export const EMPTY_PRODUCTION: Production = { boreFt: 0, trenchFt: 0, conduitFt: 0, cableFt: 0, structures: 0, restorationSf: 0, laborHours: 0 };

export type ReportStatus = 'draft' | 'submitted' | 'approved' | 'returned';

export interface DailyReport {
  id: ID;
  companyId: ID;
  projectId: ID;
  workOrderId?: ID;
  crewId?: ID;
  date: string;
  weather: string;
  crewMembers: string;
  locations: string;
  completed: string;
  production: Production;
  materials: string;
  delays: string;
  obstacles: string;
  safety: string;
  notes: string;
  /** Browser-only object URLs for photos added this session. */
  photos: string[];
  status: ReportStatus;
  author: string;
  review?: { by: string; at: string; decision: 'approved' | 'returned'; comment: string };
  history: OpsEntry[];
}

export const ISSUE_KINDS = ['Unexpected utility', 'Underground obstacle', 'Damaged infrastructure', 'Access problem', 'Equipment failure', 'Work stoppage'] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];

export interface FieldIssue {
  id: ID;
  companyId: ID;
  kind: IssueKind;
  severity: 'high' | 'medium' | 'low';
  projectId: ID;
  workOrderId?: ID;
  description: string;
  gps?: { lat: number; lng: number; accuracyM?: number };
  status: 'open' | 'acknowledged' | 'resolved';
  reportedBy: string;
  at: string;
  photos: string[];
  resolution?: string;
  history: OpsEntry[];
}

export interface FieldLog {
  id: ID;
  companyId: ID;
  kind: 'photo' | 'video' | 'note' | 'measurement' | 'gps';
  projectId?: ID;
  workOrderId?: ID;
  text: string;
  value?: string;
  gps?: { lat: number; lng: number; accuracyM?: number };
  url?: string;
  at: string;
  by: string;
  /** True when a foreman flagged the note for the project manager. */
  forPm?: boolean;
}

export interface OpsData {
  workOrders: WorkOrder[];
  reports: DailyReport[];
  issues: FieldIssue[];
  logs: FieldLog[];
}
