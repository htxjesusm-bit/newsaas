import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard, FolderKanban, Map, Cable, HardHat, Users, Sparkles, Landmark, ShieldCheck,
} from 'lucide-react';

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
 * Single registry for the nine product sections. Navigation, routing, search and
 * the roadmap placeholder pages are all driven from this list. To build a section,
 * implement its feature module, flip `status` to 'available' and register its
 * route element in `src/App.tsx`.
 */
export const SECTIONS: SectionDef[] = [
  {
    id: 'dashboard', number: 1, path: '/', label: 'Dashboard', icon: LayoutDashboard, status: 'available',
    title: 'Company Dashboard & Business Management',
    summary: 'Run the business from one place: projects, crews, alerts, approvals and performance.',
    planned: [],
  },
  {
    id: 'projects', number: 2, path: '/projects', label: 'Projects', icon: FolderKanban, status: 'available',
    title: 'Projects, Planning & Project Readiness',
    summary: 'Plan work and confirm every project is ready to build before crews mobilize.',
    planned: [
      { title: 'Project records', description: 'Customers, scope, contracts, phases and milestones per project.' },
      { title: 'Readiness checklists', description: 'Permits, locates, materials and staffing confirmed before mobilization.' },
      { title: 'Scheduling', description: 'Phase timelines and crew assignment across projects.' },
    ],
  },
  {
    id: 'mapping', number: 3, path: '/mapping', label: 'Mapping & GIS', icon: Map, status: 'available',
    title: 'Intelligent Mapping, GIS & Underground Infrastructure',
    summary: 'Route design, utility awareness and as-built mapping for underground and aerial plant.',
    planned: [
      { title: 'Route mapping', description: 'Design and review routes for bores, trenches and aerial spans.' },
      { title: 'Underground utilities', description: 'Locate tickets and utility conflict awareness (requires GIS data integration).' },
      { title: 'As-built capture', description: 'Field-recorded asset positions synced to the project map.' },
    ],
  },
  {
    id: 'fiber', number: 4, path: '/fiber', label: 'Fiber Networks', icon: Cable, status: 'available',
    title: 'Fiber Optic Networks, Cable Research & Splicing',
    summary: 'Network structure, cable specifications, splice records and test results.',
    planned: [
      { title: 'Network hierarchy', description: 'Cables, strands, enclosures and terminations.' },
      { title: 'Splice documentation', description: 'Splice plans and records per closure.' },
      { title: 'Test results', description: 'OTDR and power-meter results tied to segments.' },
    ],
  },
  {
    id: 'operations', number: 5, path: '/operations', label: 'Field Operations', icon: HardHat, status: 'available',
    title: 'Construction Operations & Field Management',
    summary: 'Daily production, bore logs, aerial progress and field reporting, including offline use.',
    planned: [
      { title: 'Daily reports', description: 'Production quantities, hours and conditions by crew.' },
      { title: 'Bore logs', description: 'Directional boring rod-by-rod logs and as-built depth.' },
      { title: 'Offline field mode', description: 'Capture in poor coverage and sync later.' },
    ],
  },
  {
    id: 'resources', number: 6, path: '/resources', label: 'People & Equipment', icon: Users, status: 'available',
    title: 'Employees, Crews, Equipment & Materials',
    summary: 'Workforce, certifications, equipment fleet and material inventory.',
    planned: [
      { title: 'Employees & crews', description: 'Roles, certifications and crew composition.' },
      { title: 'Equipment', description: 'Fleet status, assignment and maintenance.' },
      { title: 'Materials', description: 'Inventory, orders and project allocations.' },
    ],
  },
  {
    id: 'ai', number: 7, path: '/ai', label: 'AI & Automation', icon: Sparkles, status: 'available',
    title: 'AI Intelligence, Automation & Smart Tools',
    summary: 'Assistive tools that summarize, flag risk and automate repetitive paperwork.',
    planned: [
      { title: 'Universal assistant', description: 'Ask questions across your company records.' },
      { title: 'Risk flags', description: 'Early warning on schedule, cost and material issues.' },
      { title: 'Document automation', description: 'Draft reports and closeout packages for review.' },
    ],
  },
  {
    id: 'finance', number: 8, path: '/finance', label: 'Finance', icon: Landmark, status: 'available',
    title: 'Financial Management, Estimating & Job Costing',
    summary: 'Estimates, budgets, invoicing and live job cost against plan.',
    planned: [
      { title: 'Estimating', description: 'Unit-price estimates for bores, trench, aerial and splicing.' },
      { title: 'Job costing', description: 'Labor, equipment and material cost versus budget.' },
      { title: 'Invoicing', description: 'Progress billing and receivables tracking.' },
    ],
  },
  {
    id: 'quality', number: 9, path: '/quality', label: 'Quality & Safety', icon: ShieldCheck, status: 'available',
    title: 'Quality Control, Safety, Documentation & Project Closeout',
    summary: 'Inspections, safety programs, documents and closeout packages.',
    planned: [
      { title: 'Inspections', description: 'QC checklists and punch lists.' },
      { title: 'Safety', description: 'Toolbox talks, incidents and training records.' },
      { title: 'Closeout', description: 'As-builts, test results and turnover documents.' },
    ],
  },
];

export const getSection = (id: string) => SECTIONS.find((s) => s.id === id);
