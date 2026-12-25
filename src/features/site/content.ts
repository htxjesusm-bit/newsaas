import type { LucideIcon } from 'lucide-react';
import { AiMark } from '@/components/ui/AiMark';
import { Box, FileText, Map, Smartphone, TriangleAlert } from 'lucide-react';

/**
 * Public site copy. Every capability listed here exists in the application and is open to customers (the import and
 * data-source panels are not: they are for Ractify's own administrators). Edit freely, but keep claims true: no
 * customer counts, testimonials or certifications unless you can substantiate them.
 */
export interface Feature { id: string; icon: LucideIcon; title: string; summary: string; points: string[] }

export const FEATURES: Feature[] = [
  { id: 'mapping', icon: Map, title: 'The Ractify map',
    summary: 'Public utility records, your own records and your planned work on one map of the whole country.',
    points: ['Water, sewer, storm, gas, electric, telecom and fiber, wherever they are published', 'Proposed, recorded, field-verified, estimated, outdated or unknown on every record', 'Search any U.S. address, city, ZIP or coordinate'] },
  { id: 'ai', icon: AiMark, title: 'Ractify AI',
    summary: 'Ask in plain words. Ractify AI searches the records, measures the distances and cites what it found.',
    points: ['Researches who serves an area and what is recorded there', 'Checks a planned bore against mapped utilities', 'Read-only: it never changes your records'] },
  { id: 'three-d', icon: Box, title: 'Underground in 3D',
    summary: 'Turn the street transparent and see how pipes and structures sit beneath it.',
    points: ['Recorded depths shown as recorded', 'Typical depths used where none is on record, and marked as estimates', 'Pipes, manholes, vaults and service lines'] },
  { id: 'conflicts', icon: TriangleAlert, title: 'Conflict screening',
    summary: 'Draw a bore or trench and Ractify flags the records it crosses or runs close to.',
    points: ['Potential conflicts ranked by severity, each with its reason', 'Clearance distances measured on the map', 'A screening aid. It never replaces 811 locates or potholing'] },
  { id: 'drawings', icon: FileText, title: 'Drawings that talk',
    summary: 'Upload as-builts, plans and permits. Ractify AI reads what each one states.',
    points: ['Utilities, sizes, materials and depths as written on the sheet', 'Unclear notes flagged for a person to check', 'Line a sheet up with the map and trace it into records'] },
  { id: 'field', icon: Smartphone, title: 'Ractify in the field',
    summary: 'Crews capture what they find, where they find it, from a phone or tablet.',
    points: ['Photos, video, voice notes and GPS positions', 'Notes wait on the phone when the signal drops', 'A manager reviews each capture before it changes a record'] },
];

export const FAQ: { q: string; a: string }[] = [
  { q: 'Who is Ractify for?', a: 'Fiber-optic, telecommunications and outside-plant construction contractors in the United States: boring, trenching, aerial, splicing and testing companies, from single crews to multi-crew operations.' },
  { q: 'Does Ractify show where underground utilities are?', a: 'Ractify shows available records and position confidence. Where no record is published it can show estimated pipes, drawn dotted and labeled as estimates, not records. Missing records do not indicate a clear site. Ractify flags potential conflicts for review. You must still request 811 locates and verify on site, for example by potholing, before excavation.' },
  { q: 'Is our data separate from other companies on Ractify?', a: 'Yes. Each company has its own Ractify workspace. Separation is enforced inside the database, not just in the app.' },
  { q: 'How does Ractify billing work?', a: 'Choose a monthly or annual subscription for your company. Access begins once Stripe confirms payment. You can change plans, update your card or cancel from the Billing page. Cancellation takes effect at the end of the paid period.' },
  { q: 'Does Ractify AI send our data anywhere?', a: 'Ractify AI is on for every company, and an owner or admin can turn it off at any time. When someone asks a question, the question and the records needed to answer it are sent to our AI provider to generate the answer. Only records the user’s role can already see are included, and the provider does not use them to train its models.' },
  { q: 'Where do Ractify’s utility records come from?', a: 'Ractify connects to published sources, such as city GIS, state and federal datasets and OpenStreetMap, and keeps those connections running for you. Every record shows its source. Coverage differs from place to place and is not complete anywhere.' },
  { q: 'Can we add our own logo to Ractify?', a: 'Yes. Company owners and admins can upload a company logo in Account settings.' },
];
