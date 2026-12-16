import type { LucideIcon } from 'lucide-react';
import { Cable, FolderKanban, HardHat, Map, Package, Sparkles } from 'lucide-react';

/**
 * Public site copy. Every capability listed here exists in the application. Edit freely, but keep claims
 * true: no customer counts, testimonials or certifications unless you can substantiate them.
 */
export interface Feature { id: string; icon: LucideIcon; title: string; summary: string; points: string[]; shot: string }

export const FEATURES: Feature[] = [
  { id: 'projects', icon: FolderKanban, title: 'Projects, planning & readiness', shot: '/screenshots/projects.png',
    summary: 'Know whether a job is truly ready before crews mobilize.',
    points: ['Customers, scope, dates and managers per project', 'Readiness checklists for permits, rights-of-way, easements, 811 locates and materials', 'Phases, milestones, tasks, risks, documents with revisions, and a full activity history'] },
  { id: 'mapping', icon: Map, title: 'Mapping & GIS', shot: '/screenshots/mapping.png',
    summary: 'Routes, structures and as-built progress on one map, with every record labeled by how much you can trust it.',
    points: ['Fiber routes, bore paths, trenches, conduit, poles, handholes, vaults and cabinets', 'Proposed, recorded, field-verified, estimated, outdated and unknown status on every asset', 'Measure, draw proposals, capture GPS points and photos, compare planned vs. actual', 'Screens designs against recorded utilities. It never replaces 811 locates or potholing'] },
  { id: 'fiber', icon: Cable, title: 'Fiber records & splicing', shot: '/screenshots/fiber.png',
    summary: 'Cables, strands, closures, splices and test results you can actually trace.',
    points: ['Strand-level assignments with standard color codes', 'Splice records per closure, and strand tracing that stops where records stop instead of guessing', 'OTDR and power-meter results with attached files and reviewer sign-off'] },
  { id: 'field', icon: HardHat, title: 'Field operations', shot: '/screenshots/field.png',
    summary: 'Simple screens for foremen and crews, even with poor coverage.',
    points: ['Work orders for boring, trenching, potholing, conduit, pulling, aerial, splicing, testing and restoration', 'Daily reports with production quantities, photos and delays, reviewed and approved by the office', 'Field issues with GPS and photos. Entries queue offline and save when the connection returns'] },
  { id: 'resources', icon: Package, title: 'Materials', shot: '/screenshots/resources.png',
    summary: 'What is on hand, what is requested and what is running short.',
    points: ['Material inventory for fiber, conduit, handholes, closures and hardware', 'Project allocations and material requests with approval', 'Reorder alerts when stock falls to the reorder point'] },
  { id: 'ai', icon: Sparkles, title: 'Smart checks & AI assistant', shot: '/screenshots/ai.png',
    summary: 'Rule-based alerts on schedule, field work, planning and materials, plus an optional assistant that answers from your records.',
    points: ['Every alert shows the rule and the numbers behind it', 'The optional assistant only sees what your role can see, cites the records it used, and is off until an owner turns it on', 'It never confirms utility locations, certifies tests or approves excavation'] },
];

export const FAQ: { q: string; a: string }[] = [
  { q: 'Who is this software for?', a: 'Fiber-optic, telecommunications and outside-plant construction contractors in the United States: boring, trenching, aerial, splicing and testing companies, from single crews to multi-crew operations.' },
  { q: 'Does the map show where underground utilities are?', a: 'No software can do that reliably. The map shows records from connected public sources and the ones your team adds, labeled by confidence, and flags designs that come close to recorded utilities. You must still request 811 locates and verify on site, for example by potholing, before excavation.' },
  { q: 'Can my crews use it in the field with poor coverage?', a: 'Yes. Entries such as daily reports, issues and notes are saved on the device and sent when the connection returns. Photos need a connection to upload.' },
  { q: 'Is our data separate from other companies?', a: 'Yes. Each company has its own workspace. Separation is enforced inside the database, not just in the app.' },
  { q: 'How does billing work?', a: 'You subscribe per company workspace, monthly or annually, through our payment processor, Stripe. You can change plans, update your card or cancel from the Billing page. Cancellation takes effect at the end of the paid period.' },
  { q: 'Does the AI assistant send our data anywhere?', a: 'The assistant is off by default. If an owner turns it on, the question and the records needed to answer it are sent to the AI provider configured for the service to generate the answer. Only records the user’s role can already see are included.' },
  { q: 'Where do the utility records come from?', a: 'Ractify connects to published sources, such as city GIS, state and federal datasets and OpenStreetMap, and keeps those connections running for you. Every record shows its source. Coverage differs from place to place and is not complete anywhere.' },
  { q: 'Can we add our own logo?', a: 'Yes. Company owners and admins can upload a company logo in Account settings.' },
];
