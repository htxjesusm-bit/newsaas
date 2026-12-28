import { ANNUAL_MONTHS_CHARGED, PLANS } from './plans';
import { PITCH } from './brand';
import { GUIDES } from '@/features/guides/content';

/**
 * The public pages search engines and AI assistants may list. Each one is written as its own HTML file at build time
 * (scripts/static-pages.ts), because most AI crawlers read only the page's HTML and never run its scripts.
 * public/sitemap.xml lists the same addresses (src/config/pages.test.ts checks).
 */
export const PUBLIC_PAGES: string[] = [
  '/', '/features', '/solutions', '/pricing', '/faq', '/contact',
  ...GUIDES.map((g) => g.path),
  '/privacy', '/terms', '/refund-policy', '/cookie-policy', '/acceptable-use', '/data-deletion',
];

export const SITE = 'https://ractify.com';
const ORG = `${SITE}/#org`;

/** Facts about Ractify in the form search engines read (schema.org). Every value is also stated on the page itself. */
export const ABOUT_RACTIFY = [
  { '@type': 'Organization', '@id': ORG, name: 'Ractify', url: `${SITE}/`, description: PITCH, logo: { '@type': 'ImageObject', url: `${SITE}/icon-512.png`, width: 512, height: 512 }, image: `${SITE}/og-image.png`, areaServed: 'US', contactPoint: { '@type': 'ContactPoint', contactType: 'sales', url: `${SITE}/contact` } },
  { '@type': 'WebSite', '@id': `${SITE}/#site`, name: 'Ractify', url: `${SITE}/`, description: PITCH, publisher: { '@id': ORG }, inLanguage: 'en-US' },
  {
    '@type': 'SoftwareApplication', '@id': `${SITE}/#app`, name: 'Ractify', url: `${SITE}/`, description: PITCH, applicationCategory: 'BusinessApplication', applicationSubCategory: 'Underground utility mapping',
    operatingSystem: 'Web, iOS, Android (in the browser)', publisher: { '@id': ORG }, image: `${SITE}/og-image.png`,
    featureList: ['Underground utility maps by address', 'Water, sewer, storm drain, gas, electric, telecom and fiber records', '3D underground view', 'Bore and trench conflict screening', 'Ractify AI answers with numbered sources', 'Field capture with photos and GPS'],
    offers: PLANS.map((p) => ({ '@type': 'Offer', name: `Ractify ${p.name}`, price: String(p.listMonthly), priceCurrency: 'USD', url: `${SITE}/pricing`, description: `Up to ${p.seats} team members, per month. Annual billing costs ${ANNUAL_MONTHS_CHARGED} months for 12.` })),
  },
];

/** What a page adds to the facts above: its questions and answers, and where it sits in the site. */
export function pageFacts(path: string, faq: { q: string; a: string }[]): object[] {
  const guide = GUIDES.find((g) => g.path === path);
  const out: object[] = [];
  if (faq.length) out.push({ '@type': 'FAQPage', '@id': `${SITE}${path}#faq`, mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
  if (guide) {
    out.push({ '@type': 'TechArticle', '@id': `${SITE}${path}#article`, headline: guide.title, description: guide.description, dateModified: guide.updated, author: { '@id': ORG }, publisher: { '@id': ORG }, image: `${SITE}/og-image.png`, mainEntityOfPage: `${SITE}${path}`, inLanguage: 'en-US' });
    const trail = [{ name: 'Ractify', path: '/' }, ...(guide.path === GUIDES[0].path ? [] : [{ name: GUIDES[0].label, path: GUIDES[0].path }]), { name: guide.label, path: guide.path }];
    out.push({ '@type': 'BreadcrumbList', itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: `${SITE}${t.path}` })) });
  }
  return out;
}
