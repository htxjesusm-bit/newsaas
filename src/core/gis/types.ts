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
  | 'water' | 'sewer' | 'storm' | 'gas' | 'pipeline' | 'electric' | 'telecom' | 'utility'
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
  /** How the position was collected, as stated by its source. */
  collectionMethod?: CollectionMethod;
  /** Date the source data represents (survey, drawing or publication date). */
  dataDate?: string;
  /** Credit line / license that must stay with public or licensed data. */
  attribution?: string;
  createdAt?: string;
  /** Point symbol override (e.g. F for a hydrant on the water layer). */
  symbol?: string;
  /**
   * Set on public reference records (city GIS, state and federal datasets, OpenStreetMap). They are loaded for the
   * map area, shared by every company, read-only, and never saved unless a user copies one into company records.
   */
  reference?: ReferenceInfo;
}

/** company_gis: the company's own GIS Cloud data (private to the company, loaded with its API key). */
export type SourceClass = 'official_record' | 'regional_dataset' | 'community' | 'discovered' | 'company_gis';
export interface ReferenceInfo {
  /** Simplified line for a zoomed-out view: display only; the full record (geometry and attributes) loads at street level. */
  simplified?: boolean;
  sourceId: string;
  layerId: string;
  /** Dataset name, e.g. "Houston Water distribution system". */
  sourceName: string;
  provider: string;
  class: SourceClass;
  noun: string;
  license: string;
  accuracy: string;
  limitations: string;
  updated: string;
  homepage?: string;
  /** Publishing account, for discovered layers. */
  owner?: string;
  retrievedAt: string;
  /** Fiber/telecom facts stated by the record (placement, tier, status, owner, fiber count) and the field each came from. */
  fiber?: import('./reference').FiberFacts;
  /** Discovered layer approved in Ractify's source review (content and terms). Not field verification. */
  reviewed?: boolean;
  /** Kept with records from the shared store. verificationMethod, statedAccuracy and sourceCrs are only what the
   * source states; nothing is filled in by Ractify. */
  evidence?: { cls: string; version: number; storedAt: string; publisherUpdated?: string; verificationMethod?: string; statedAccuracy?: string; sourceCrs?: string; url?: string };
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

/** How the positions in a dataset were collected (what the source says, not what Ractify verified). */
export type CollectionMethod = 'gnss_survey' | 'gps_mapping' | 'asbuilt' | 'design' | 'owner_record' | 'locate_marks' | 'digitized' | 'public_dataset' | 'drawn' | 'other';

/** One import of a file or public dataset: what came in, from where, and what was rejected. */
export interface GisImport {
  id: ID;
  companyId: ID;
  kind: 'file' | 'public';
  /** File name, or the public dataset's name. */
  name: string;
  format: string;
  sizeBytes?: number;
  /** Source description entered by the user (owner, document, dataset). */
  source: string;
  method: CollectionMethod;
  /** Date the data represents (survey, drawing or publication date), when known. */
  dataDate?: string;
  /** Required credit line and license for public or licensed data. */
  attribution?: string;
  license?: string;
  /** Public dataset address the data was requested from (never a credential). */
  url?: string;
  confidence: Confidence;
  projectId?: ID;
  crs: string;
  /** Single asset type, or the attribute used to assign types. */
  layerMode: { kind: 'single'; layer: LayerId } | { kind: 'field'; field: string; map: Record<string, LayerId | 'skip'> };
  importedAt: string;
  importedBy: string;
  importedByUserId?: string;
  counts: { total: number; imported: number; withNotes: number; duplicatesSkipped: number; notImportable: number; skippedByMapping: number };
  /** Records created, by asset type. */
  layers: Partial<Record<LayerId, number>>;
  /** Rows that were not imported or imported with notes (first 300). */
  issues: { row: number; name: string; status: 'warning' | 'duplicate' | 'error' | 'skipped'; messages: string[] }[];
  status: 'complete' | 'complete_with_issues' | 'removed';
  removedAt?: string;
  removedBy?: string;
}

export interface GisData {
  features: GisFeature[];
  captures: FieldCapture[];
  views: SavedMapView[];
  /** Import history (data sources). Older company data may not have it. */
  imports?: GisImport[];
  /** Engineering drawings, as-builts and permits uploaded for digitizing. */
  documents?: GisDocument[];
}

/** A drawing stored in the company's private files, its AI extraction (needs review) and a person's georeferencing. */
export interface GisDocument {
  id: string;
  title: string;
  fileName: string;
  /** sb://company-files/<path> */
  file: string;
  /** Storage path, <companyId>/drawings/… (read by the server for extraction). */
  path: string;
  mediaType: string;
  size: number;
  projectId?: string;
  uploadedAt: string;
  uploadedBy: string;
  status: 'uploaded' | 'needs_review' | 'reviewed' | 'extraction_failed';
  extraction?: Record<string, unknown> | null;
  extractionError?: string | null;
  extractedAt?: string;
  extractedBy?: string;
  geoPdfMarkers?: string[];
  reviewedBy?: string;
  reviewedAt?: string;
  /** Image placed on the map: the drawing itself, or for a PDF a page image the person adds. */
  image?: { file: string; width: number; height: number; page?: number };
  controlPoints?: { id: string; px: [number, number]; at: [number, number]; note?: string }[];
  georef?: { m: [number, number, number, number, number, number]; rmseM: number | null; points: number; at: string; by: string };
  history: { at: string; by: string; text: string }[];
}

export type ViewLevel = 'simple' | 'field' | 'engineering';
export type BaseMap = 'street' | 'satellite' | 'clarity' | 'aerial' | 'terrain' | 'dark' | 'light';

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
