import type { GisData } from '@/core/gis/types';
import type { FiberData } from '@/core/fiber/types';
import type { OpsData } from '@/core/ops/types';
import type { FinanceData } from '@/core/finance/types';
import type { AiData } from '@/core/ai/types';
import type { ResourceData } from '@/core/resources/types';
import type { QualityData } from '@/core/quality/types';
/**
 * Core domain models. Every tenant-owned record carries `companyId`; the data layer
 * (see `repository.ts`) must always query by company so records never mix between
 * businesses. When a database is added, enforce the same rule server-side
 * (e.g. row-level security keyed on company_id).
 */
import type { Role } from '@/core/auth/permissions';

export type ID = string;

export interface Company {
  id: ID;
  name: string;
  /** Optional logo URL. Falls back to initials when absent. */
  logoUrl?: string;
  location: string;
  accentInitials: string;
  /** Contractor type chosen at sign-up or in Account settings; decides the utility layers new users start with. */
  companyType?: import('@/core/gis/companyType').CompanyType;
}

export interface User {
  id: ID;
  name: string;
  email: string;
}

/** A user may belong to several companies with a different role in each. */
export interface Membership {
  userId: ID;
  companyId: ID;
  role: Role;
}

export type WorkType = 'Directional Boring' | 'Underground Trench' | 'Aerial' | 'Fiber Install' | 'Splicing & Testing';
export type ProjectStatus = 'on_track' | 'at_risk' | 'delayed';
export type Severity = 'critical' | 'warning' | 'info';

export type ProjectStage = 'planning' | 'awaiting_approval' | 'ready' | 'in_progress' | 'on_hold' | 'completed';

export interface GeoPoint { lat: number; lng: number }

/**
 * A project. `stage` is the lifecycle position; `status` is schedule health.
 * `client` is the customer, `location` is "City, ST", `dueDate` is the end date.
 * Phase/permit/document/risk detail lives in `ProjectPlan`, keyed by project id.
 */
export interface Project {
  id: ID;
  companyId: ID;
  name: string;
  client: string;
  location: string;
  workType: WorkType;
  status: ProjectStatus;
  stage: ProjectStage;
  /** 0–100 */
  progress: number;
  startDate: string; // ISO date
  dueDate: string; // ISO date
  address: string;
  gps?: GeoPoint;
  scope: string;
  contractValueUsd: number;
  managerId?: ID;
  nextAction?: string;
  /** Set when archived: hidden from active lists, kept with all its records. */
  archivedAt?: string;
}

export interface StaffMember { id: ID; companyId: ID; name: string; title: string; canManageProjects: boolean }

export type RequirementCategory = 'Contract' | 'Permit' | 'Easement' | 'Right-of-Way' | 'Utility Locate' | 'Site Inspection' | 'Approval' | 'Materials';
export type RequirementStatus = 'complete' | 'pending' | 'missing';

export interface Requirement {
  id: ID;
  category: RequirementCategory;
  title: string;
  status: RequirementStatus;
  dueDate?: string;
  owner?: string;
  notes?: string;
}

export type PhaseStatus = 'not_started' | 'in_progress' | 'complete';
export interface Phase { id: ID; name: string; startDate: string; endDate: string; status: PhaseStatus }
export interface Milestone { id: ID; title: string; date: string; done: boolean }
export interface QuantityTarget { id: ID; item: string; unit: string; target: number; actual: number }

export type DocCategory = 'Plans' | 'Drawings' | 'Contracts' | 'Permits' | 'Photos' | 'Attachments';
export interface DocRevision {
  rev: number;
  uploadedAt: string; // ISO datetime
  uploadedBy: string;
  note?: string;
  fileName?: string;
  sizeBytes?: number;
  /** Browser-only object URL for files added this session.  */
  url?: string;
}
export interface ProjectDocument { id: ID; name: string; category: DocCategory; revisions: DocRevision[] }

export type RiskKind = 'Delay' | 'Missing Information' | 'Utility Conflict' | 'Material Shortage' | 'Unresolved Approval' | 'Other';
export interface Risk {
  id: ID;
  kind: RiskKind;
  title: string;
  detail: string;
  severity: 'high' | 'medium' | 'low';
  status: 'open' | 'mitigating' | 'resolved';
  owner?: string;
  createdAt: string; // ISO datetime
}

export interface TeamMember { id: ID; staffId?: ID; name: string; role: string }
export interface ActivityEntry { id: ID; at: string; by: string; text: string }

export interface ProjectPlan {
  phases: Phase[];
  milestones: Milestone[];
  quantities: QuantityTarget[];
  requirements: Requirement[];
  documents: ProjectDocument[];
  risks: Risk[];
  team: TeamMember[];
  activity: ActivityEntry[];
}

export interface Deadline {
  id: ID;
  companyId: ID;
  title: string;
  projectId: ID;
  date: string; // ISO date
  kind: 'Milestone' | 'Permit' | 'Inspection' | 'Delivery' | 'Billing';
}

export type CrewState = 'working' | 'traveling' | 'standby' | 'off';

export interface CrewActivity {
  id: ID;
  companyId: ID;
  crew: string;
  lead: string;
  headcount: number;
  state: CrewState;
  task: string;
  projectId?: ID;
}

export interface Task {
  id: ID;
  companyId: ID;
  title: string;
  projectId?: ID;
  owner: string;
  dueDate: string;
  priority: 'high' | 'normal';
  done: boolean;
}

export interface Alert {
  id: ID;
  companyId: ID;
  severity: Severity;
  title: string;
  detail: string;
  createdAt: string; // ISO datetime
  projectId?: ID;
}

export interface MaterialShortage {
  id: ID;
  companyId: ID;
  item: string;
  projectId: ID;
  needed: number;
  onHand: number;
  unit: string;
  neededBy: string; // ISO date
}

export interface Approval {
  id: ID;
  companyId: ID;
  kind: 'Change Order' | 'Purchase Order' | 'Timesheet' | 'Permit Fee';
  title: string;
  requestedBy: string;
  amountUsd?: number;
  projectId?: ID;
  status: 'pending' | 'approved' | 'rejected';
}

export interface MonthlyPerformance {
  month: string;
  billedUsd: number;
  costUsd: number;
}

/** All data for one company. (Named for its origin; it now also carries project plans and staff.) */
export interface DashboardData {
  projects: Project[];
  plans: Record<ID, ProjectPlan>;
  gis: GisData;
  fiber: FiberData;
  ops: OpsData;
  resources: ResourceData;
  finance: FinanceData;
  ai: AiData;
  quality: QualityData;
  staff: StaffMember[];
  deadlines: Deadline[];
  crews: CrewActivity[];
  tasks: Task[];
  alerts: Alert[];
  shortages: MaterialShortage[];
  approvals: Approval[];
}
