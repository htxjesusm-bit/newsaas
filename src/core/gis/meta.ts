import type { Tone } from '@/components/ui/Badge';
import type { Confidence, LayerId, ViewLevel } from './types';

export const CONFIDENCE: Record<Confidence, { label: string; color: string; tone: Tone; meaning: string }> = {
  proposed: { label: 'Proposed', color: '#2563eb', tone: 'info', meaning: 'A design or plan. Nothing has been built or confirmed in the field.' },
  recorded: { label: 'Recorded', color: '#475569', tone: 'neutral', meaning: 'Taken from a record or drawing. Not confirmed on site.' },
  field_verified: { label: 'Field Verified', color: '#15803d', tone: 'success', meaning: 'Confirmed by a person in the field and documented.' },
  estimated: { label: 'Estimated', color: '#d97706', tone: 'warning', meaning: 'Position inferred or approximate. Treat as a rough guide only.' },
  outdated: { label: 'Outdated', color: '#b91c1c', tone: 'danger', meaning: 'Record is old or superseded. Verify before relying on it.' },
  unknown: { label: 'Unknown', color: '#94a3b8', tone: 'neutral', meaning: 'Source or accuracy is not known.' },
};
export const CONFIDENCE_ORDER: Confidence[] = ['proposed', 'recorded', 'field_verified', 'estimated', 'outdated', 'unknown'];

export interface LayerDef {
  id: LayerId;
  label: string;
  group: 'Network' | 'Construction' | 'Structures' | 'Other utilities' | 'Project' | 'Field';
  color: string;
  geometry: 'point' | 'line' | 'polygon';
  /** Lowest view level where this layer is available. */
  minLevel: ViewLevel;
  defaultOn: boolean;
}

export const LAYERS: LayerDef[] = [
  { id: 'boundary', label: 'Project boundaries', group: 'Project', color: '#0b2239', geometry: 'polygon', minLevel: 'simple', defaultOn: true },
  { id: 'fiber_route', label: 'Fiber routes', group: 'Network', color: '#f26b1d', geometry: 'line', minLevel: 'simple', defaultOn: true },
  { id: 'bore_path', label: 'Bore paths', group: 'Construction', color: '#7c3aed', geometry: 'line', minLevel: 'simple', defaultOn: true },
  { id: 'trench', label: 'Trenches', group: 'Construction', color: '#0e7490', geometry: 'line', minLevel: 'simple', defaultOn: true },
  { id: 'progress', label: 'Construction progress (actual)', group: 'Construction', color: '#16a34a', geometry: 'line', minLevel: 'simple', defaultOn: true },
  { id: 'conduit', label: 'Conduits', group: 'Network', color: '#db2777', geometry: 'line', minLevel: 'field', defaultOn: true },
  { id: 'pole', label: 'Poles', group: 'Structures', color: '#92400e', geometry: 'point', minLevel: 'field', defaultOn: true },
  { id: 'handhole', label: 'Handholes', group: 'Structures', color: '#0369a1', geometry: 'point', minLevel: 'field', defaultOn: true },
  { id: 'vault', label: 'Vaults', group: 'Structures', color: '#1e3a8a', geometry: 'point', minLevel: 'field', defaultOn: true },
  { id: 'cabinet', label: 'Cabinets', group: 'Structures', color: '#4d7c0f', geometry: 'point', minLevel: 'field', defaultOn: true },
  { id: 'splice_closure', label: 'Splice closures', group: 'Structures', color: '#be123c', geometry: 'point', minLevel: 'field', defaultOn: true },
  { id: 'captures', label: 'Field captures (this session)', group: 'Field', color: '#0f172a', geometry: 'point', minLevel: 'field', defaultOn: true },
  { id: 'utility', label: 'Other utilities (recorded)', group: 'Other utilities', color: '#a16207', geometry: 'line', minLevel: 'field', defaultOn: true },
];
export const LAYER_BY_ID = Object.fromEntries(LAYERS.map((l) => [l.id, l])) as Record<LayerId, LayerDef>;

export const LEVELS: { id: ViewLevel; label: string; hint: string }[] = [
  { id: 'simple', label: 'Simple', hint: 'Project locations and routes' },
  { id: 'field', label: 'Field', hint: 'Construction details, structures and field records' },
  { id: 'engineering', label: 'Engineering', hint: 'Technical attributes and coordinates' },
];
const RANK: Record<ViewLevel, number> = { simple: 0, field: 1, engineering: 2 };
export const levelAtLeast = (level: ViewLevel, min: ViewLevel) => RANK[level] >= RANK[min];

export const SAMPLE_NOTICE = 'Sample data for demonstration. These are not real utility or network locations.';
export const SAFETY_NOTICE = 'This map does not locate underground utilities and does not make excavation safe. Request utility locates through 811 and verify on site before digging.';
