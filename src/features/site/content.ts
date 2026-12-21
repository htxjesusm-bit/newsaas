import type { LucideIcon } from 'lucide-react';
import { AiMark } from '@/components/ui/AiMark';
import { Map } from 'lucide-react';

/**
 * Public site copy. Every capability listed here exists in the application. Edit freely, but keep claims
 * true: no customer counts, testimonials or certifications unless you can substantiate them.
 */
export interface Feature { id: string; icon: LucideIcon; title: string; summary: string; points: string[]; shot: string }

export const FEATURES: Feature[] = [
  { id: 'mapping', icon: Map, title: 'Mapping & GIS', shot: '/screenshots/mapping.png',
    summary: 'Routes, structures and as-built progress on one map, with every record labeled by how much you can trust it.',
    points: ['Fiber routes, bore paths, trenches, conduit, poles, handholes, vaults and cabinets', 'Proposed, recorded, field-verified, estimated, outdated and unknown status on every asset', 'Measure, draw proposals, capture GPS points and photos, compare planned vs. actual', 'Screens designs against recorded utilities. It never replaces 811 locates or potholing'] },
  { id: 'ai', icon: AiMark, title: 'Ractify AI', shot: '/screenshots/ai.png',
    summary: 'Ask about underground and aerial infrastructure anywhere and get answers with sources.',
    points: ['Searches utility networks, public GIS records and who serves an area', 'Every answer links to the records it used', 'It never confirms utility locations; always call 811 and verify in the field'] },
];

export const FAQ: { q: string; a: string }[] = [
  { q: 'Who is this software for?', a: 'Fiber-optic, telecommunications and outside-plant construction contractors in the United States: boring, trenching, aerial, splicing and testing companies, from single crews to multi-crew operations.' },
  { q: 'Does the map show where underground utilities are?', a: 'No software can do that reliably. The map shows records from connected public sources and the ones your team adds, labeled by confidence, and flags designs that come close to recorded utilities. You must still request 811 locates and verify on site, for example by potholing, before excavation.' },
  { q: 'Is our data separate from other companies?', a: 'Yes. Each company has its own workspace. Separation is enforced inside the database, not just in the app.' },
  { q: 'How does billing work?', a: 'You subscribe per company workspace, monthly or annually, through our payment processor, Stripe. You can change plans, update your card or cancel from the Billing page. Cancellation takes effect at the end of the paid period.' },
  { q: 'Does the AI assistant send our data anywhere?', a: 'Ractify AI is on for every company, and an owner or admin can turn it off at any time. When someone asks a question, the question and the records needed to answer it are sent to our AI provider to generate the answer. Only records the user’s role can already see are included, and the provider does not use them to train its models.' },
  { q: 'Where do the utility records come from?', a: 'Ractify connects to published sources, such as city GIS, state and federal datasets and OpenStreetMap, and keeps those connections running for you. Every record shows its source. Coverage differs from place to place and is not complete anywhere.' },
  { q: 'Can we add our own logo?', a: 'Yes. Company owners and admins can upload a company logo in Account settings.' },
];
