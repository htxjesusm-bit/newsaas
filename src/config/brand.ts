/**
 * BRANDING — the one place to set your product's identity. Nothing else in the code hard-codes a name,
 * logo or brand color. Set these as environment variables in Vercel (or .env.local) and redeploy:
 *
 *   VITE_BRAND_NAME         Product name shown in the app, emails you write, and page titles.
 *   VITE_BRAND_TAGLINE      One-line description used on the public site.
 *   VITE_BRAND_LOGO_URL     URL or /path of your logo (SVG or PNG, ~ 32px tall). Defaults to /logo.svg (the Ractify R).
 *   VITE_BRAND_COLOR        Primary accent color, e.g. #d9232a. Defaults to the logo red set in tokens.css.
 *   VITE_SUPPORT_EMAIL      Shown on the contact page and in error messages.
 *   VITE_SALES_EMAIL        Shown on the contact page for sales questions.
 *   VITE_LEGAL_ENTITY       Your company's legal name, used in the footer and legal pages.
 *
 * Icons: public/logo.svg, favicon.svg, logo-mark.svg, apple-touch-icon.png, icon-192/512.png, og-image.png. See docs/BRANDING.md.
 */
const env = import.meta.env;
const clean = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '');
const name = clean(env.VITE_BRAND_NAME) || 'Ractify';
const logoUrl = clean(env.VITE_BRAND_LOGO_URL) || '/logo.svg';

/**
 * What Ractify says about itself in search results, link previews and the site footer. The owner's exact words
 * (2026-12-28). Keep index.html equal to it (src/config/pages.test.ts checks).
 */
export const PITCH = 'Ractify delivers AI utility mapping and infrastructure intelligence for commercial and residential underground construction.';

export const BRAND = {
  name,
  tagline: clean(env.VITE_BRAND_TAGLINE) || PITCH,
  logoUrl,
  wordmarkUrl: clean(env.VITE_BRAND_WORDMARK_URL) || (logoUrl !== '/logo.svg' || name !== 'Ractify'
    ? '' : '/wordmark/Polished%20scarlet%20Ractify%20wordmark.png'),
  /** The logo alone, no background square: for dark surfaces and the loading screen. */
  markUrl: clean(env.VITE_BRAND_LOGO_URL) || '/logo-mark.svg',
  color: /^#[0-9a-f]{3,8}$/i.test(clean(env.VITE_BRAND_COLOR)) ? clean(env.VITE_BRAND_COLOR) : '',
  supportEmail: clean(env.VITE_SUPPORT_EMAIL),
  salesEmail: clean(env.VITE_SALES_EMAIL),
  legalEntity: clean(env.VITE_LEGAL_ENTITY) || 'Ractify',
  /** True while the defaults are still in place, so the UI can show a gentle reminder to admins. */
  isPlaceholder: false,
};

/** The browser tab title, the same on every page. Keep equal to <title> in index.html. */
export const TAB_TITLE = `${BRAND.name} | Artificial Maps`;
/** Tab title for a page. Pages pass their name, which is not shown while every page shares TAB_TITLE. */
export const pageTitle = (_page?: string) => TAB_TITLE;

/** Applies brand color to CSS variables once at startup. */
export function applyBrand() {
  if (BRAND.color) document.documentElement.style.setProperty('--brand', BRAND.color);
  document.title = TAB_TITLE;
}
