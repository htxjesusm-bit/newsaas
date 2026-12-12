import type { ID } from '@/core/data/types';

export interface QEntry { id: ID; at: string; by: string; text: string }

export type ItemResult = 'open' | 'pass' | 'fail' | 'na';
export interface ChecklistItem { id: ID; text: string; result: ItemResult; note?: string }

export const INSPECTION_KINDS = ['Pre-construction', 'QC – underground', 'QC – aerial', 'QC – splicing', 'Restoration', 'Safety', 'Final walkthrough'] as const;
export type InspectionKind = (typeof INSPECTION_KINDS)[number];

export interface Inspection {
  id: ID; companyId: ID; projectId: ID; kind: InspectionKind; title: string; date: string; inspector: string;
  items: ChecklistItem[]; photos: string[];
  /** Completed inspections are locked; failed items create deficiencies. */
  status: 'in_progress' | 'completed';
  signedBy?: string; signedAt?: string; history: QEntry[];
}

export interface Deficiency {
  id: ID; companyId: ID; projectId: ID; inspectionId?: ID; title: string; detail: string; severity: 'high' | 'medium' | 'low';
  assignedTo?: string; dueDate?: string; status: 'open' | 'corrected' | 'verified'; photos: string[];
  correction?: string; verifiedBy?: string; history: QEntry[];
}

export const INCIDENT_KINDS = ['Injury', 'Near miss', 'Utility strike', 'Property damage', 'Vehicle', 'Environmental', 'Other'] as const;
export interface Incident {
  id: ID; companyId: ID; projectId?: ID; date: string; kind: (typeof INCIDENT_KINDS)[number]; description: string;
  involved: string; immediateActions: string; reportedBy: string; status: 'open' | 'investigating' | 'closed';
  /** Recorded by the company's safety person; the software does not decide OSHA recordability. */
  oshaRecordable?: 'yes' | 'no' | 'undetermined'; rootCause?: string; photos: string[]; history: QEntry[];
}

export interface CloseoutItem { id: ID; label: string; done: boolean; by?: string; at?: string; note?: string }
/** One closeout record per project (record id = project id). */
export interface Closeout {
  id: ID; companyId: ID; projectId: ID; items: CloseoutItem[];
  acceptance?: { name: string; title: string; date: string; note?: string; recordedBy: string };
  history: QEntry[];
}

export interface QualityData { inspections: Inspection[]; deficiencies: Deficiency[]; incidents: Incident[]; closeout: Closeout[] }
export const emptyQuality = (): QualityData => ({ inspections: [], deficiencies: [], incidents: [], closeout: [] });
