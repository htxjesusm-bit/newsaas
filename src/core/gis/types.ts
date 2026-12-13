import type { ID } from '@/core/data/types';

/** [latitude, longitude] in WGS 84 degrees. */
export type LatLng = [number, number];

/**
 * How the position of a record is known (the record's state of evidence, shown on every asset).
 * Kept for compatibility with existing records. Evidence and ASCE 38-22 quality levels add detail on top.
 */
export type Confidence = 'proposed' | 'recorded' | 'field_verified' | 'estimated' | 'outdated' | 'unknown';

export type LayerId =
  // Company fiber / OSP network
  | 'fiber_route' | 'aerial' | 'conduit' | 'duct_bank'
  | 'pole' | 'handhole' | 'vault' | 'cabinet' | 'splice_closure' | 'fdp' | 'osp_other'
  // Construction
  | 'bore_path' | 'trench' | 'excavation' | 'boundary'
  // Other (third-party) utilities
  | 'water' | 'sewer' | 'gas' | 'electric' | 'telecom' | 'utility'
  // Derived overlays (not stored as features)
  | 'progress' | 'captures';

export type Geometry =
  | { kind: 'point'; at: LatLng }
  | { kind: 'line'; path: LatLng[] }
  | { kind: 'polygon'; ring: LatLng[] };

export interface HistoryEntry { at: string; by: string; text: string }

/** Construction lifecycle. Never set to completed or field verified automatically. */
export type ConstructionStatus = 'planned' | 'scheduled' | 'in_progress' | 'completed' | 'field_verified' | 'on_hold' | 'needs_review';

/** ASCE 38-22 utility quality levels. */
export type QualityLevel = 'QL-D' | 'QL-C' | 'QL-B' | 'QL-A';

/** Kinds of evidence behind a record's position, weakest to strongest. */
export type EvidenceKind = 'inferred' | 'documented' | 'observed' | 'surveyed' | 'geophysical' | 'exposed';

export interface Evidence {
  id: ID;
  kind: EvidenceKind;
  at: string;
  by: string;
  /** e.g. "Utility record drawing 2014", "EM locator, 33 kHz", "Vacuum excavation (pothole)". */
  method: string;
  /** Horizontal accuracy in meters, when the method states one. */
  accuracyM?: number;
  /** Measured depth to top of the asset in meters (exposure or calibrated locator). */
  depthM?: number;
  note?: string;
  /** Field capture this evidence came from, when it was approved from one. */
  captureId?: ID;
}

export interface QualityAssignment {
  level: QualityLevel;
  at: string;
  by: string;
  /** Why this level: written by the person who assigned it. */
  basis: string;
}

/** One measured or designed depth along a line, by distance from its first vertex. */
export interface DepthPoint { stationM: number; depthM: number; source: 'measured' | 'design' }

export interface GisFeature {
  id: ID;
  companyId: ID;
  projectId?: ID;
  layer: LayerId;
  /** Asset ID shown to users, e.g. HH-0112. */
  name: string;
  /** Human description such as "Gas main (recorded)". */
  label: string;
  confidence: Confidence;
  /** Where the position came from. */
  source: string;
  /** Lifecycle for company-owned assets; free text for third-party records. */
  status: string;
  constructionStatus?: ConstructionStatus;
  geometry: Geometry;
  /** Field-recorded as-built path for planned lines (planned vs actual). */
  actual?: LatLng[];
  progressPct?: number;
  details: Record<string, string>;
  connectedTo: ID[];
  documents: string[];
  history: HistoryEntry[];
  lastVerified?: string;
  needsVerification?: boolean;
  /** Third-party utility owner and record limitations. */
  thirdParty?: boolean;
  evidence?: Evidence[];
  quality?: QualityAssignment;
  /** Depth to top of a point asset, meters. */
  depthM?: number;
  depthSource?: 'measured' | 'design' | 'record';
  /** Depths along a line (bore profile). */
  depthProfile?: DepthPoint[];
  /** Crew assigned to build this, when known. */
  crewId?: ID;
  /** Import batch this record came from. */
  importId?: string;
  createdAt?: string;
}

export type CaptureType = 'gps' | 'photo' | 'video' | 'voice' | 'measurement' | 'depth' | 'asset' | 'progress' | 'discovery' | 'damage' | 'asbuilt' | 'note';
export type CaptureReview = 'pending' | 'approved' | 'rejected';

export interface FieldCapture {
  id: ID;
  companyId: ID;
  projectId?: ID;
  type: CaptureType;
  at: string;
  by: string;
  byUserId?: string;
  position?: LatLng;
  accuracyM?: number;
  /** How the position was obtained. */
  positionSource?: 'device_gps' | 'map_pick' | 'asset';
  note: string;
  measurement?: { value: number; unit: string };
  /** Depth to top of asset, meters. */
  depthM?: number;
  /** How the depth was obtained. */
  depthMethod?: 'exposed' | 'locator' | 'probe';
  /** Walked or tapped path for progress and as-built captures. */
  path?: LatLng[];
  photoUrl?: string;
  photoName?: string;
  videoUrl?: string;
  audioUrl?: string;
  featureId?: ID;
  /** For 'asset' captures: what kind of asset was located. */
  assetLayer?: LayerId;
  assetName?: string;
  /** For 'progress' captures: the status the crew reports. */
  reportedStatus?: ConstructionStatus;
  review?: CaptureReview;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  /** Legacy marker from early builds. Captures are saved with company records. */
  sync?: string;
}

export interface GisData {
  features: GisFeature[];
  captures: FieldCapture[];
  views: SavedMapView[];
}

export type ViewLevel = 'simple' | 'field' | 'engineering';
export type BaseMap = 'street' | 'satellite' | 'terrain' | 'dark' | 'light';

export interface SavedMapView {
  id: ID;
  name: string;
  center: LatLng;
  zoom: number;
  bearing?: number;
  pitch?: number;
  base: BaseMap;
  level: ViewLevel;
  layers: LayerId[];
  projectId?: ID;
  filters?: unknown;
  createdBy?: string;
}
