import type { LucideIcon } from 'lucide-react';
import { AiMark } from '@/components/ui/AiMark';
import { Map } from 'lucide-react';

export type SectionStatus = 'available' | 'planned';

export interface PlannedFeature { title: string; description: string }

export interface SectionDef {
  id: string;
  number: number;
  path: string;
  label: string;
  title: string;
  summary: string;
  icon: LucideIcon;
  status: SectionStatus;
  planned: PlannedFeature[];
}

/**
 * Single registry for the product sections. Navigation, routing, search and
 * the roadmap placeholder pages are all driven from this list. To build a section,
 * implement its feature module, flip `status` to 'available' and register its
 * route element in `src/App.tsx`.
 */
export const SECTIONS: SectionDef[] = [
  {
    id: 'mapping', number: 1, path: '/mapping', label: 'Map', icon: Map, status: 'available',
    title: 'Underground Infrastructure Map',
    summary: 'Utility records, GIS layers and underground infrastructure in 2D and 3D.',
    planned: [],
  },
  {
    id: 'ai', number: 2, path: '/ai', label: 'Ractify AI', icon: AiMark, status: 'available',
    title: 'Ractify AI',
    summary: 'AI search across underground and aerial infrastructure and public GIS records.',
    planned: [],
  },
];

export const getSection = (id: string) => SECTIONS.find((s) => s.id === id);
