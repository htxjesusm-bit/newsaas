import type { ID } from '@/core/data/types';

/** [latitude, longitude] in WGS 84 degrees. */
export type LatLng = [number, number];

export type Confidence = 'proposed' | 'recorded' | 'field_verified' | 'estimated' | 'outdated' | 'unknown';

export type LayerId =
  | 'boundary' | 'fiber_route' | 'bore_path' | 'trench' | 'conduit'
  | 'pole' | 'handhole' | 'vault' | 'cabinet' | 'splice_closure'
  | 'utility' | 'progress' | 'captures';

export type Geometry =
  | { kind: 'point'; at: LatLng }
  | { kind: 'line'; path: LatLng[] }
  | { kind: 'polygon'; ring: LatLng[] };

export interface HistoryEntry { at: string; by: string; text: string }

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
  /** Where the position came from. Sample data always says so. */
  source: string;
  /** Lifecycle for company-owned assets; free text for third-party records. */
  status: string;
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
}

export type CaptureType = 'gps' | 'photo' | 'measurement' | 'discovery' | 'note';

export interface FieldCapture {
  id: ID;
  companyId: ID;
  projectId?: ID;
  type: CaptureType;
  at: string;
  by: string;
  position?: LatLng;
  accuracyM?: number;
  note: string;
  measurement?: { value: number; unit: string };
  photoUrl?: string;
  photoName?: string;
  featureId?: ID;
  /** Nothing syncs anywhere yet. Records exist for this session only. */
  sync: 'session_only';
}

export interface GisData {
  features: GisFeature[];
  captures: FieldCapture[];
}

export type ViewLevel = 'simple' | 'field' | 'engineering';
export type BaseMap = 'street' | 'satellite';

export interface SavedMapView {
  id: ID;
  name: string;
  center: LatLng;
  zoom: number;
  base: BaseMap;
  level: ViewLevel;
  layers: LayerId[];
  projectId?: ID;
}
