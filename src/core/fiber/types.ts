import type { ID } from '@/core/data/types';

/**
 * How well a fiber record is supported. "verified" means a person recorded it from a field
 * or documentation check; it is never inferred by the software.
 */
export type RecordStatus = 'verified' | 'unconfirmed' | 'incomplete';

export type CableStatus = 'planned' | 'installing' | 'installed' | 'in_service' | 'retired';
export type Placement = 'Aerial' | 'Underground (conduit)' | 'Direct buried' | 'Indoor / riser';

export interface Cable {
  id: ID;
  companyId: ID;
  projectId?: ID;
  /** Cable ID shown to users, e.g. FC-KH-144-01. */
  name: string;
  fiberCount: number;
  manufacturer: string;
  model: string;
  cableType: string;
  placement: Placement;
  owner: string;
  status: CableStatus;
  /** Node id at each end. Undefined means the end is not documented. */
  originNodeId?: ID;
  destNodeId?: ID;
  originNote?: string;
  destNote?: string;
  lengthFt?: number;
  /** Name of the matching GIS feature in the mapping section, if one exists. */
  gisName?: string;
  specs: Record<string, string>;
  installRecords: Entry[];
  record: RecordStatus;
  recordNote: string;
}

export interface Entry { id: ID; at: string; by: string; text: string; kind: 'note' | 'revision' | 'install' | 'maintenance'; photos?: string[] }

export type NodeKind = 'closure' | 'cabinet' | 'splitter' | 'hub';

/** A place where cables terminate or are spliced. */
export interface NetNode {
  id: ID;
  companyId: ID;
  projectId?: ID;
  name: string;
  kind: NodeKind;
  gisName?: string;
  location: string;
  model: string;
  /** Maximum cable entrances or ports per the equipment datasheet, if known. */
  ports?: number;
  status: 'planned' | 'installed' | 'spliced' | 'tested' | 'in_service';
  record: RecordStatus;
  recordNote: string;
  history: Entry[];
  photos: string[];
  diagramRevision: string;
}

export interface StrandEnd { cableId: ID; strand: number }

export interface Splice {
  id: ID;
  companyId: ID;
  nodeId: ID;
  a: StrandEnd;
  /** Another cable strand, or a documented termination such as a splitter input. */
  b: StrandEnd | { termination: string };
  method: 'Fusion' | 'Mechanical' | 'Connector';
  /** Technician-reported estimated loss (dB), as written on the splice record. */
  lossDb?: number;
  tray?: string;
  by: string;
  date: string;
  record: RecordStatus;
  note?: string;
}

export type StrandState = 'used' | 'reserved' | 'damaged' | 'available';
export interface StrandRecord { cableId: ID; strand: number; state: StrandState; assignment?: string; note?: string; by: string; at: string }

export type TestType = 'OTDR' | 'Insertion loss' | 'Power meter';
export interface TestRecord {
  id: ID;
  companyId: ID;
  cableId: ID;
  nodeId?: ID;
  strands: string;
  type: TestType;
  date: string;
  technician: string;
  wavelengthNm: number;
  /** Values as reported by the technician or instrument. The software does not grade results. */
  resultDb?: number;
  lengthFt?: number;
  reported: 'meets_spec' | 'exceeds_spec' | 'not_stated';
  specNote: string;
  review: 'unreviewed' | 'reviewed';
  reviewedBy?: string;
  reviewedAt?: string;
  files: { name: string; url?: string }[];
}

export interface FiberData {
  cables: Cable[];
  nodes: NetNode[];
  splices: Splice[];
  strands: StrandRecord[];
  tests: TestRecord[];
}
