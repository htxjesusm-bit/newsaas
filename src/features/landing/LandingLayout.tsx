import { useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUp, Menu, X } from 'lucide-react';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import { BrandMark } from '@/components/ui/BrandMark';
import { PITCH, TAB_TITLE } from '@/config/brand';
import './landing.css';
import { useAuth } from '@/core/auth/AuthProvider';

const NAV = [
  { label: 'Product', page: '/features' },
  { label: 'How it works', section: 'how-it-works' },
  { label: 'Pricing', page: '/pricing' },
];

/** Same-page "#section" links stay plain anchors (smooth scroll); links to other pages use the router (no reload). */
function NavA({ href, ...rest }: { href: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  return href.startsWith('#') ? <a href={href} {...rest} /> : <Link to={href} {...rest} />;
}

/** What the page drawn last says about itself. src/prerender.tsx reads it to write that page's own HTML file. */
export const pageMeta = { title: '', description: '', index: true, tab: '' };

/** Sets the page's description, link preview and address. `title` is for link previews; the tab shows `tab` (only guides set their own). */
export function useMeta(title: string, description: string, index = true, tab = TAB_TITLE) {
  if (import.meta.env.SSR) Object.assign(pageMeta, { title, description, index, tab });
  useEffect(() => {
    document.title = tab;
    const set = (sel: string, attr: string, val: string) => { const el = document.head.querySelector<HTMLMetaElement>(sel); if (el) el.setAttribute(attr, val); };
    set('meta[name="description"]', 'content', description);
    set('meta[property="og:title"]', 'content', title);
    set('meta[property="og:description"]', 'content', description);
    // One address per page for search engines: "/" and "/home" are the same page, and a missing page is not listed.
    const path = window.location.pathname.replace(/\/$/, '');
    const url = `https://ractify.com${path === '/home' ? '' : path}` + (path === '/home' || !path ? '/' : '');
    set('meta[property="og:url"]', 'content', url);
    let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.append(link); }
    link.href = url;
    set('meta[name="robots"]', 'content', index ? 'index, follow' : 'noindex');
  }, [title, description, index, tab]);
}


/** Short label above a heading. */
export function Pill({ children }: { children: ReactNode }) {
  return <span className="lp-pill">{children}</span>;
}

export function LandingLayout({ children, home = false }: { children: ReactNode; home?: boolean }) {
  const [open, setOpen] = useState(false);
  const { status } = useAuth();
  const { pathname } = useLocation();
  const signedIn = status === 'signed_in';
  // On other pages the section links go back to the landing page.
  const href = (id: string) => (home ? `#${id}` : `/home#${id}`);
  const navLinks = NAV.map((n) => {
    const current = !!n.page && pathname === n.page;
    return <NavA key={n.label} href={n.page ?? href(n.section!)} onClick={() => setOpen(false)} className={current ? 'is-active' : undefined} aria-current={current ? 'page' : undefined}>{n.label}</NavA>;
  });
  useEffect(() => { setOpen(false); }, [pathname]);
  // New page: jump to the #section in the address (e.g. /solutions#fiber-optic), otherwise start at the top.
  const { hash } = useLocation();
  useEffect(() => {
    const el = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
    if (el) requestAnimationFrame(() => el.scrollIntoView());
    else if (!hash) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname, hash]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [open]);

  return (
    <div className="lp">
      <a className="lp-skip" href="#main">Skip to content</a>
      <header className="lp-header">
        <div className="lp-wrap lp-header__in">
          <Link to={signedIn ? '/home' : '/'} className="lp-brand" aria-label="Home">
            <BrandMark />
          </Link>
          <nav className="lp-nav" aria-label="Main">
            {navLinks}
          </nav>
          <div className="lp-header__cta">
            {signedIn ? <Link to="/" className="lp-btn lp-btn--red">Launch Ractify</Link> : <>
              <Link to="/signin" className="lp-signin">Sign in</Link>
              <Link to="/pricing" className="lp-btn lp-btn--red">Get Ractify</Link>
            </>}
          </div>
          <button type="button" className="lp-burger" aria-expanded={open} aria-controls="lp-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((o) => !o)}>
            {open ? <X size={26} /> : <Menu size={26} />}
          </button>
        </div>
        <div id="lp-menu" className={`lp-menu${open ? ' is-open' : ''}`}>
          {navLinks}
          {signedIn ? <Link to="/" className="lp-btn lp-btn--red lp-btn--block">Launch Ractify</Link> : <>
            <Link to="/signin">Sign in</Link>
            <Link to="/pricing" className="lp-btn lp-btn--red lp-btn--block">Get Ractify</Link>
          </>}
        </div>
      </header>

      <main id="main">{children}</main>

      <footer className="lp-footer">
        <div className="lp-wrap">
          <div className="lp-footer__grid">
            <div className="lp-footer__brandcol">
              <Link to="/" className="lp-brand" aria-label="Home"><BrandMark /></Link>
              <p className="lp-footer__tag">{PITCH}</p>
            </div>
            <div><h4>Product</h4><ul><li><NavA href={href('platform')}>The Ractify map</NavA></li><li><NavA href={href('ai')}>Ractify AI</NavA></li><li><Link to="/features">Features</Link></li><li><Link to="/solutions">Solutions</Link></li><li><Link to="/pricing">Pricing</Link></li></ul></div>
            <div><h4>Company</h4><ul><li><NavA href={href('about')}>About Ractify</NavA></li><li><Link to="/contact">Contact Ractify</Link></li></ul></div>
            <div><h4>Resources</h4><ul><li><Link to="/utility-maps">Utility maps</Link></li><li><Link to="/utility-maps/directional-drilling">Directional drilling</Link></li><li><Link to="/call-811">811 rules by state</Link></li><li><Link to="/faq">FAQ</Link></li><li><Link to="/signin">Sign in</Link></li></ul></div>
            <div><h4>Legal</h4><ul><li><Link to="/privacy">Privacy Policy</Link></li><li><Link to="/terms">Terms of Service</Link></li><li><Link to="/refund-policy">Refund Policy</Link></li><li><Link to="/cookie-policy">Cookie Policy</Link></li><li><Link to="/acceptable-use">Acceptable Use</Link></li><li><Link to="/data-deletion">Data deletion request</Link></li></ul></div>
          </div>
          <div className="lp-footer__bottom">
            <span>© 2026 Ractify. All rights reserved.</span>
            <span>Ractify never replaces 811. Always call 811 before you dig.</span>
          </div>
        </div>
      </footer>
      <BackToTop />
    </div>
  );
}

function BackToTop() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const f = () => setOn(window.scrollY > 900);
    f(); window.addEventListener('scroll', f, { passive: true });
    return () => window.removeEventListener('scroll', f);
  }, []);
  return (
    <button type="button" className={`lp-top${on ? ' is-on' : ''}`} aria-label="Back to top" tabIndex={on ? 0 : -1}
      onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>
      <ArrowUp size={20} />
    </button>
  );
}
