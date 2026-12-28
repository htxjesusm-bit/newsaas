/**
 * Writes the public pages as plain HTML at build time (called by scripts/static-pages.ts, never by the browser).
 * The pages are the same components visitors see, drawn once for a signed-out visitor.
 */
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { PublicRoutes } from './PublicRoutes';
import { VisitorAuth } from '@/core/auth/AuthProvider';
import { pageMeta } from '@/features/landing/LandingLayout';
import { FAQ } from '@/features/site/content';
import { GUIDES } from '@/features/guides/content';
import { TAB_TITLE } from '@/config/brand';
import { ABOUT_RACTIFY, PUBLIC_PAGES, SITE, pageFacts } from '@/config/pages';

export { PUBLIC_PAGES };

export interface StaticPage { html: string; title: string; description: string; tab: string; index: boolean; url: string; facts: string }

/** Sign-in pages: found by name in a search, but their form is drawn by the running app. */
export const FORM_PAGES: Record<string, string> = {
  '/signin': 'Sign in to Ractify, the AI utility map for underground construction contractors.',
  '/signup': 'Create your Ractify account and see the utility records at your next job site.',
};
export const formPage = (path: string): StaticPage => ({ html: '', title: TAB_TITLE, tab: TAB_TITLE, description: FORM_PAGES[path], index: true, url: `${SITE}${path}`, facts: JSON.stringify({ '@context': 'https://schema.org', '@graph': ABOUT_RACTIFY }) });

export function render(path: string): StaticPage {
  Object.assign(pageMeta, { title: '', description: '', index: true, tab: '' });
  const html = renderToString(<StaticRouter location={path}><VisitorAuth><PublicRoutes /></VisitorAuth></StaticRouter>);
  if (!pageMeta.title || !pageMeta.description || !/<h1[ >]/.test(html)) throw new Error(`${path} has no title, description or heading`);
  const faq = path === '/faq' ? FAQ : GUIDES.find((g) => g.path === path)?.faq ?? [];
  // "<" is escaped so that no text can close the script element it sits in.
  const facts = JSON.stringify({ '@context': 'https://schema.org', '@graph': [...ABOUT_RACTIFY, ...pageFacts(path, faq)] }).replace(/</g, '\\u003c');
  return { ...pageMeta, html, url: `${SITE}${path === '/' ? '/' : path}`, facts };
}
