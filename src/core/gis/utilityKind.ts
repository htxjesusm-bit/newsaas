import type { GisFeature, LayerId } from './types';

/**
 * One color per kind of utility, used everywhere a utility is drawn or named: map lines, pipes and markers, the
 * Utility Details panel, search results and the 3D view. The kind comes from the record's classification (its
 * layer, and for fiber what the record states about placement), never chosen at random.
 */
export type UtilityKind = 'water' | 'sewer' | 'storm' | 'fiber_ug' | 'fiber_aerial' | 'gas' | 'electric' | 'conduit' | 'unknown';

export const UTILITY_KINDS: Record<UtilityKind, { label: string; plural: string; color: string }> = {
  water: { label: 'Water main', plural: 'Water mains', color: '#2563eb' },
  sewer: { label: 'Gravity sewer main', plural: 'Gravity sewer mains', color: '#8b5a2b' },
  storm: { label: 'Storm sewer main', plural: 'Storm sewer mains', color: '#16a34a' },
  fiber_ug: { label: 'Underground fiber', plural: 'Underground fiber', color: '#dc2626' },
  fiber_aerial: { label: 'Aerial fiber', plural: 'Aerial fiber', color: '#f97316' },
  gas: { label: 'Gas main', plural: 'Gas mains and pipelines', color: '#eab308' },
  electric: { label: 'Electric line', plural: 'Electric lines', color: '#9333ea' },
  conduit: { label: 'Telecommunications conduit', plural: 'Telecommunications conduit', color: '#db2777' },
  unknown: { label: 'Utility (type not stated)', plural: 'Other utilities', color: '#9ca3af' },
};
export const UTILITY_KIND_ORDER: UtilityKind[] = ['water', 'sewer', 'storm', 'fiber_ug', 'fiber_aerial', 'conduit', 'gas', 'electric', 'unknown'];

/** Layers whose kind does not depend on the record. Construction layers (bores, trenches, boundaries) are not utilities. */
const BY_LAYER: Partial<Record<LayerId, UtilityKind>> = {
  water: 'water', sewer: 'sewer', storm: 'storm', gas: 'gas',
  // Oil and hazardous-liquid pipelines share the yellow of gas (the uniform color code's gas, oil and petroleum).
  pipeline: 'gas', electric: 'electric', utility: 'unknown',
  fiber_route: 'fiber_ug', aerial: 'fiber_aerial', conduit: 'conduit', duct_bank: 'conduit',
  handhole: 'fiber_ug', vault: 'fiber_ug', cabinet: 'fiber_ug', splice_closure: 'fiber_ug', fdp: 'fiber_ug', osp_other: 'fiber_ug', pole: 'fiber_aerial',
};

type Classifiable = Pick<GisFeature, 'layer' | 'name' | 'label'> & { reference?: { fiber?: { place?: string } }; details?: Record<string, string>; placement?: string };

/** The utility kind of a record, or null for construction and field layers. */
export function utilityKindOf(f: Classifiable): UtilityKind | null {
  // An aviation obstacle identifies a support or antenna without identifying a cable or its placement.
  if (f.details?.['FAA obstacle ID'] && (f.layer === 'pole' || f.layer === 'telecom')) return 'unknown';
  if (f.layer === 'telecom' || f.layer === 'fiber_route') {
    const place = f.reference?.fiber?.place ?? f.placement;
    if (place === 'aerial') return 'fiber_aerial';
    const text = `${f.name} ${f.label ?? ''} ${Object.values(f.details ?? {}).join(' ')}`;
    if (f.layer === 'telecom' && /\b(conduit|duct)\b/i.test(text)) return 'conduit';
    if (/\baerial\b|\boverhead\b/i.test(text) && !/underground/i.test(text)) return 'fiber_aerial';
    return 'fiber_ug';
  }
  return BY_LAYER[f.layer] ?? null;
}

export const utilityColor = (f: Classifiable): string | null => { const k = utilityKindOf(f); return k ? UTILITY_KINDS[k].color : null; };

/** Values that say nothing: shown nowhere, rather than as "Unknown" or "Null". */
const EMPTY = /^(|-+|n\/?a|null|none|unk|unknown|not (stated|known|available)|<null>|0|0\.0+|tbd|\?+)$/i;
export const meaningful = (v: unknown): v is string => typeof v === 'string' && !EMPTY.test(v.trim());

/** Common pipe material codes, in full. */
export const PIPE_MATERIALS: Record<string, string> = {
  CI: 'Cast iron', CIP: 'Cast iron', DI: 'Ductile iron', DIP: 'Ductile iron', RCP: 'Reinforced concrete', VCP: 'Vitrified clay', AC: 'Asbestos cement', ACP: 'Asbestos cement',
  CMP: 'Corrugated metal', STL: 'Steel', HDPE: 'Polyethylene', PCCP: 'Prestressed concrete',
};

/** The headline attributes a utility record states, read from its source fields (first match wins). */
const FIELDS: { key: 'owner' | 'material' | 'diameter' | 'size' | 'installed'; label: string; re: RegExp }[] = [
  { key: 'owner', label: 'Owner', re: /^(owner|operator|owner_?name|opername|agency|utility_?name|company)$|owner|operator/i },
  { key: 'material', label: 'Material', re: /^(material|matl|mat|pipe_?mat\w*|pipe_?type|cable_?type)$|material/i },
  { key: 'diameter', label: 'Diameter', re: /diam|^dia$|pipe_?size|nom\w*_?size/i },
  { key: 'size', label: 'Size', re: /^(size|width|height|fiber_?count|count|capacity|voltage|kv)$|width|voltage|fiber_?count/i },
  { key: 'installed', label: 'Install date', re: /install|^year|yr_?built|built|date_?in|constructed|in_?service/i },
];

export interface UtilityFacts { facts: { key: string; label: string; value: string; from: string }[]; other: [string, string][] }
/** Splits a record's source attributes into headline facts and the remaining meaningful attributes. Empty and
 * placeholder values ("Unknown", "N/A", "<Null>", 0) are dropped; nothing is inferred or filled in. */
export function utilityFacts(details: Record<string, string>): UtilityFacts {
  const used = new Set<string>();
  const facts: UtilityFacts['facts'] = [];
  const entries = Object.entries(details).filter(([, v]) => meaningful(v));
  for (const fd of FIELDS) {
    // "As built: DR-P-4" is a plan number: an install date has a year or a written date in it.
    const hit = entries.find(([k, v]) => !used.has(k) && fd.re.test(k.replace(/\s+/g, '_')) && (fd.key !== 'installed' || /(^|\D)(1[89]|20)\d\d(\D|$)|\d{1,2}[/-]\d{1,2}[/-]\d{2}|^\d{8}$/.test(v)));
    if (!hit) continue;
    used.add(hit[0]);
    let v = hit[1].trim();
    if (fd.key === 'diameter' && /^\d+(\.\d+)?$/.test(v)) v = `${v} in`;
    if (fd.key === 'installed') { const m = v.match(/^(\d{4})-\d{2}-\d{2}/); if (m && /T00:00|^\d{4}-01-01/.test(v)) v = m[1]; else if (m) v = v.slice(0, 10); }
    facts.push({ key: fd.key, label: fd.label, value: v, from: hit[0] });
  }
  return { facts, other: entries.filter(([k]) => !used.has(k)) };
}
