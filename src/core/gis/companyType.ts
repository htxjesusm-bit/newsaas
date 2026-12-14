import { LAYERS } from './meta';
import type { LayerId } from './types';

/** The kind of contractor a company is, chosen at sign-up or in Account settings (stored in companies.settings). */
export type CompanyType = 'fiber' | 'water' | 'electrical' | 'general';

export const COMPANY_TYPES: { id: CompanyType; label: string; shows: string }[] = [
  { id: 'fiber', label: 'Fiber / telecommunications contractor', shows: 'fiber, conduit and the utilities that share their routes (electric, other telecom)' },
  { id: 'water', label: 'Water / wastewater contractor', shows: 'water, sanitary sewer and storm sewer' },
  { id: 'electrical', label: 'Electrical contractor', shows: 'electric lines and structures' },
  { id: 'general', label: 'General underground contractor', shows: 'every utility type' },
];
export const isCompanyType = (v: unknown): v is CompanyType => COMPANY_TYPES.some((t) => t.id === v);

/** Third-party utility layers each company type starts with. */
const UTILITIES: Record<CompanyType, LayerId[]> = {
  fiber: ['telecom', 'electric', 'utility'],
  water: ['water', 'sewer', 'storm'],
  electrical: ['electric'],
  general: ['electric', 'gas', 'pipeline', 'telecom', 'water', 'sewer', 'storm', 'utility'],
};
const FIBER_NETWORK: LayerId[] = ['fiber_route', 'aerial', 'conduit', 'duct_bank', 'pole', 'handhole', 'vault', 'cabinet', 'splice_closure', 'fdp', 'osp_other'];
const THIRD_PARTY = new Set<LayerId>(UTILITIES.general);

/**
 * The layers a new user of this company sees first. Construction and field layers (bores, trenches, field records)
 * follow the usual defaults for everyone; utility layers follow the company type; the company's own fiber network
 * layers are on for fiber and general contractors. Without a type the usual defaults apply.
 */
export function defaultLayers(type?: CompanyType | null): Set<LayerId> {
  const base = LAYERS.filter((l) => l.defaultOn).map((l) => l.id);
  if (!type) return new Set(base);
  const fiberNet = type === 'fiber' || type === 'general';
  return new Set([
    ...base.filter((id) => !THIRD_PARTY.has(id) && (fiberNet || !FIBER_NETWORK.includes(id))),
    ...UTILITIES[type],
    ...(fiberNet ? FIBER_NETWORK : []),
  ]);
}
