import type { Tone } from '@/components/ui/Badge';
import type { Confidence, ConstructionStatus, EvidenceKind, LayerId, QualityLevel, ViewLevel } from './types';

export const CONFIDENCE: Record<Confidence, { label: string; color: string; tone: Tone; meaning: string }> = {
  proposed: { label: 'Proposed', color: '#2f6fd0', tone: 'info', meaning: 'A design or plan. Nothing has been built or confirmed in the field.' },
  recorded: { label: 'Recorded', color: '#71717a', tone: 'neutral', meaning: 'Taken from a record or drawing. Not confirmed on site.' },
  field_verified: { label: 'Field Verified', color: '#2db35a', tone: 'success', meaning: 'Confirmed by a person in the field and documented.' },
  estimated: { label: 'Estimated', color: '#d97706', tone: 'warning', meaning: 'Position inferred or approximate. Treat as a rough guide only.' },
  outdated: { label: 'Outdated', color: '#e5262a', tone: 'danger', meaning: 'Record is old or superseded. Verify before relying on it.' },
  unknown: { label: 'Unknown', color: '#a1a1aa', tone: 'neutral', meaning: 'Source or accuracy is not known.' },
};
export const CONFIDENCE_ORDER: Confidence[] = ['proposed', 'recorded', 'field_verified', 'estimated', 'outdated', 'unknown'];

export type LayerGroup = 'Fiber network' | 'Structures' | 'Construction' | 'Other utilities' | 'Field';
export type Category = 'fiber' | 'construction' | 'utility' | 'field';

export interface LayerDef {
  id: LayerId;
  label: string;
  /** Singular noun for one record. */
  noun: string;
  group: LayerGroup;
  category: Category;
  color: string;
  geometry: 'point' | 'line' | 'polygon';
  /** Map symbol letter for point layers. */
  symbol?: string;
  /** Lowest view level where this layer is available. */
  minLevel: ViewLevel;
  defaultOn: boolean;
  /** Third-party utility layer (records owned by others). */
  thirdParty?: boolean;
  /** Can be drawn as a design (proposed) in the map editor. */
  design?: boolean;
  prefix: string;
}

/**
 * Colors: every utility line uses the color of its utility kind (see utilityKind.ts): water blue, gravity sewer
 * brown, storm green, underground fiber red, aerial fiber orange, gas yellow, electric purple, telecommunications
 * conduit magenta, unknown gray. Structures carry their network's color with a letter. Construction layers use
 * neutral and teal tones.
 */
export const LAYERS: LayerDef[] = [
  { id: 'fiber_route', label: 'Fiber routes & cable', noun: 'Fiber route', group: 'Fiber network', category: 'fiber', color: '#dc2626', geometry: 'line', minLevel: 'simple', defaultOn: true, design: true, prefix: 'FC' },
  { id: 'aerial', label: 'Aerial lines', noun: 'Aerial span', group: 'Fiber network', category: 'fiber', color: '#f97316', geometry: 'line', minLevel: 'field', defaultOn: true, design: true, prefix: 'AE' },
  { id: 'conduit', label: 'Conduits', noun: 'Conduit run', group: 'Fiber network', category: 'fiber', color: '#db2777', geometry: 'line', minLevel: 'field', defaultOn: true, design: true, prefix: 'CD' },
  { id: 'duct_bank', label: 'Duct banks', noun: 'Duct bank', group: 'Fiber network', category: 'fiber', color: '#db2777', geometry: 'line', minLevel: 'field', defaultOn: true, design: true, prefix: 'DB' },
  { id: 'pole', label: 'Poles', noun: 'Pole', group: 'Structures', category: 'fiber', color: '#8b6b4a', geometry: 'point', symbol: 'P', minLevel: 'field', defaultOn: true, prefix: 'PL' },
  { id: 'handhole', label: 'Handholes', noun: 'Handhole', group: 'Structures', category: 'fiber', color: '#2563eb', geometry: 'point', symbol: 'H', minLevel: 'field', defaultOn: true, prefix: 'HH' },
  { id: 'vault', label: 'Vaults', noun: 'Vault', group: 'Structures', category: 'fiber', color: '#1e3a8a', geometry: 'point', symbol: 'V', minLevel: 'field', defaultOn: true, prefix: 'VT' },
  { id: 'cabinet', label: 'Cabinets', noun: 'Cabinet', group: 'Structures', category: 'fiber', color: '#0f766e', geometry: 'point', symbol: 'C', minLevel: 'field', defaultOn: true, prefix: 'CB' },
  { id: 'splice_closure', label: 'Splice closures', noun: 'Splice closure', group: 'Structures', category: 'fiber', color: '#7c3aed', geometry: 'point', symbol: 'S', minLevel: 'field', defaultOn: true, prefix: 'SC' },
  { id: 'fdp', label: 'Distribution points', noun: 'Fiber distribution point', group: 'Structures', category: 'fiber', color: '#0891b2', geometry: 'point', symbol: 'D', minLevel: 'field', defaultOn: true, prefix: 'FDP' },
  { id: 'osp_other', label: 'Other OSP', noun: 'OSP asset', group: 'Structures', category: 'fiber', color: '#64748b', geometry: 'point', symbol: 'O', minLevel: 'field', defaultOn: true, prefix: 'OSP' },
  { id: 'bore_path', label: 'Bore paths', noun: 'Directional bore', group: 'Construction', category: 'construction', color: '#14b8a6', geometry: 'line', minLevel: 'simple', defaultOn: true, design: true, prefix: 'BP' },
  { id: 'trench', label: 'Trenches', noun: 'Trench', group: 'Construction', category: 'construction', color: '#f4f4f5', geometry: 'line', minLevel: 'simple', defaultOn: true, design: true, prefix: 'TR' },
  { id: 'excavation', label: 'Excavation areas', noun: 'Excavation area', group: 'Construction', category: 'construction', color: '#e5262a', geometry: 'polygon', minLevel: 'simple', defaultOn: true, design: true, prefix: 'EX' },
  { id: 'boundary', label: 'Project boundaries', noun: 'Construction boundary', group: 'Construction', category: 'construction', color: '#a1a1aa', geometry: 'polygon', minLevel: 'simple', defaultOn: true, design: true, prefix: 'PB' },
  { id: 'progress', label: 'As-built progress', noun: 'As-built path', group: 'Construction', category: 'construction', color: '#2db35a', geometry: 'line', minLevel: 'simple', defaultOn: true, prefix: 'AB' },
  { id: 'electric', label: 'Electric', noun: 'Electric line', group: 'Other utilities', category: 'utility', color: '#9333ea', geometry: 'line', minLevel: 'field', defaultOn: true, thirdParty: true, prefix: 'ELE' },
  { id: 'gas', label: 'Gas', noun: 'Gas line', group: 'Other utilities', category: 'utility', color: '#eab308', geometry: 'line', minLevel: 'field', defaultOn: true, thirdParty: true, prefix: 'GAS' },
  { id: 'pipeline', label: 'Oil & liquids pipelines', noun: 'Pipeline', group: 'Other utilities', category: 'utility', color: '#eab308', geometry: 'line', minLevel: 'field', defaultOn: true, thirdParty: true, prefix: 'PPL' },
  { id: 'telecom', label: 'Telecom fiber (others)', noun: 'Telecom line', group: 'Other utilities', category: 'utility', color: '#dc2626', geometry: 'line', minLevel: 'field', defaultOn: true, thirdParty: true, prefix: 'TEL' },
  { id: 'water', label: 'Water', noun: 'Water line', group: 'Other utilities', category: 'utility', color: '#2563eb', geometry: 'line', minLevel: 'field', defaultOn: true, thirdParty: true, prefix: 'WTR' },
  { id: 'sewer', label: 'Sewer (wastewater)', noun: 'Sewer line', group: 'Other utilities', category: 'utility', color: '#8b5a2b', geometry: 'line', minLevel: 'field', defaultOn: true, thirdParty: true, prefix: 'SWR' },
  { id: 'storm', label: 'Storm drainage', noun: 'Storm sewer', group: 'Other utilities', category: 'utility', color: '#16a34a', geometry: 'line', minLevel: 'field', defaultOn: true, thirdParty: true, prefix: 'STM' },
  { id: 'utility', label: 'Other recorded utilities', noun: 'Utility', group: 'Other utilities', category: 'utility', color: '#9ca3af', geometry: 'line', minLevel: 'field', defaultOn: true, thirdParty: true, prefix: 'UTL' },
  { id: 'captures', label: 'Field captures', noun: 'Field capture', group: 'Field', category: 'field', color: '#fafafa', geometry: 'point', symbol: '◎', minLevel: 'field', defaultOn: true, prefix: 'CAP' },
];
export const LAYER_BY_ID = Object.fromEntries(LAYERS.map((l) => [l.id, l])) as Record<LayerId, LayerDef>;
/** Layers that hold stored features (not derived overlays). */
export const FEATURE_LAYERS = LAYERS.filter((l) => l.id !== 'progress' && l.id !== 'captures');
export const UTILITY_LAYERS = new Set<LayerId>(LAYERS.filter((l) => l.thirdParty).map((l) => l.id));
export const isUtilityLayer = (l: LayerId) => UTILITY_LAYERS.has(l);
export const CATEGORY_LABEL: Record<Category, string> = { fiber: 'Fiber & OSP', construction: 'Construction', utility: 'Other utilities', field: 'Field captures' };

export const CONSTRUCTION: Record<ConstructionStatus, { label: string; color: string; tone: Tone; meaning: string }> = {
  planned: { label: 'Planned', color: '#a1a1aa', tone: 'neutral', meaning: 'Designed. Not yet scheduled.' },
  scheduled: { label: 'Scheduled', color: '#60a5fa', tone: 'info', meaning: 'Scheduled for a crew. Work has not started.' },
  in_progress: { label: 'In progress', color: '#f59e0b', tone: 'warning', meaning: 'Work has started. Progress comes from field records.' },
  completed: { label: 'Completed', color: '#2db35a', tone: 'success', meaning: 'Reported complete by the crew. Not yet field verified.' },
  field_verified: { label: 'Field verified', color: '#15803d', tone: 'success', meaning: 'Completion confirmed on site by an authorized reviewer.' },
  on_hold: { label: 'On hold', color: '#71717a', tone: 'neutral', meaning: 'Work is paused.' },
  needs_review: { label: 'Needs review', color: '#e5262a', tone: 'danger', meaning: 'Something about this work needs a decision before it continues.' },
};
export const CONSTRUCTION_ORDER: ConstructionStatus[] = ['planned', 'scheduled', 'in_progress', 'completed', 'field_verified', 'on_hold', 'needs_review'];

export const QUALITY: Record<QualityLevel, { label: string; short: string; color: string; meaning: string; requires: string }> = {
  'QL-D': { label: 'Quality Level D', short: 'QL-D', color: '#a1a1aa', meaning: 'Information from existing records or oral recollections only.', requires: 'A documented record (drawing, GIS record, as-built) or a recorded recollection.' },
  'QL-C': { label: 'Quality Level C', short: 'QL-C', color: '#f59e0b', meaning: 'Visible above-ground features surveyed and correlated with records.', requires: 'A record plus surveyed or observed surface features (valves, manholes, pedestals, risers).' },
  'QL-B': { label: 'Quality Level B', short: 'QL-B', color: '#2f6fd0', meaning: 'Horizontal position designated with surface geophysical methods.', requires: 'Geophysical designation (EM locator, GPR) with the marked position recorded.' },
  'QL-A': { label: 'Quality Level A', short: 'QL-A', color: '#2db35a', meaning: 'Physically exposed; precise horizontal and vertical position measured.', requires: 'Exposure (for example vacuum excavation) with a measured depth and a stated horizontal accuracy.' },
};
export const QUALITY_ORDER: QualityLevel[] = ['QL-D', 'QL-C', 'QL-B', 'QL-A'];

export const EVIDENCE: Record<EvidenceKind, { label: string; meaning: string }> = {
  inferred: { label: 'Inferred', meaning: 'Position assumed from context (for example between two structures). Not observed.' },
  documented: { label: 'Documented', meaning: 'Shown on a record, drawing or GIS file.' },
  observed: { label: 'Observed', meaning: 'Surface features seen on site (valve, pedestal, manhole, marker).' },
  surveyed: { label: 'Surveyed', meaning: 'Position measured with survey or mapping-grade GNSS equipment.' },
  geophysical: { label: 'Geophysically investigated', meaning: 'Designated with a locator or ground-penetrating radar.' },
  exposed: { label: 'Physically exposed', meaning: 'Seen directly, for example by vacuum excavation or potholing.' },
};
export const EVIDENCE_ORDER: EvidenceKind[] = ['inferred', 'documented', 'observed', 'surveyed', 'geophysical', 'exposed'];

export const LEVELS: { id: ViewLevel; label: string; hint: string }[] = [
  { id: 'simple', label: 'Simple', hint: 'Project locations and routes' },
  { id: 'field', label: 'Field', hint: 'Construction details, structures and field records' },
  { id: 'engineering', label: 'Engineering', hint: 'Technical attributes, depths and coordinates' },
];
const RANK: Record<ViewLevel, number> = { simple: 0, field: 1, engineering: 2 };
export const levelAtLeast = (level: ViewLevel, min: ViewLevel) => RANK[level] >= RANK[min];

export const SAFETY_NOTICE = 'This map does not locate underground utilities and does not make excavation safe. Request utility locates through 811 and verify on site before digging.';

/** Collection methods, roughly strongest to weakest. None of them makes a record verified by itself. */
export const COLLECTION_METHOD: Record<import('./types').CollectionMethod, { label: string; hint: string }> = {
  gnss_survey: { label: 'Survey-grade GNSS / total station', hint: 'Surveyed positions with stated accuracy' },
  gps_mapping: { label: 'Mapping-grade GPS', hint: 'Handheld or sub-meter GPS collection' },
  asbuilt: { label: 'As-built drawings / CAD', hint: 'Contractor or engineer as-built records' },
  locate_marks: { label: 'Locate marks (811) mapped', hint: 'Positions of paint/flag marks, not exposed facilities' },
  owner_record: { label: 'Utility owner records', hint: 'Records provided by the facility owner' },
  design: { label: 'Design / engineering plans', hint: 'Planned positions, not as-built' },
  digitized: { label: 'Digitized from plans or imagery', hint: 'Traced by hand; accuracy depends on the source' },
  public_dataset: { label: 'Public dataset', hint: 'Published by a government or open-data source; not verified' },
  drawn: { label: 'Drawn on the Ractify map', hint: 'Placed by a user on the basemap' },
  other: { label: 'Other / not stated', hint: 'Method unknown' },
};
export const COLLECTION_METHOD_ORDER = Object.keys(COLLECTION_METHOD) as import('./types').CollectionMethod[];
