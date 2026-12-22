import { useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUp, Menu, X } from 'lucide-react';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import { TAB_TITLE } from '@/config/brand';
import './landing.css';
import { useAuth } from '@/core/auth/AuthProvider';

const NAV = [
  { id: 'features', label: 'Features', page: '/features' },
  { id: 'solutions', label: 'Solutions', page: '/solutions' },
  { id: 'pricing', label: 'Pricing', page: '/pricing' },
  { id: 'contact', label: 'Contact', page: '/contact' },
];

export type Accent = 'red' | 'blue' | 'green';

/** Same-page "#section" links stay plain anchors (smooth scroll); links to other pages use the router (no reload). */
function NavA({ href, ...rest }: { href: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  return href.startsWith('#') ? <a href={href} {...rest} /> : <Link to={href} {...rest} />;
}

/** Sets the page title and description (single-page app: one index.html, so each page sets its own). */
export function useMeta(title: string, description: string) {
  useEffect(() => {
    document.title = TAB_TITLE; // `title` is for link previews only
    const set = (sel: string, attr: string, val: string) => { const el = document.head.querySelector<HTMLMetaElement>(sel); if (el) el.setAttribute(attr, val); };
    set('meta[name="description"]', 'content', description);
    set('meta[property="og:title"]', 'content', title);
    set('meta[property="og:description"]', 'content', description);
  }, [title, description]);
}


/** Small uppercase section label with a glowing colored dot. */
export function Pill({ color = 'red', children }: { color?: Accent; children: ReactNode }) {
  return <span className={`lp-pill lp-${color}`}><span className="lp-dot" aria-hidden />{children}</span>;
}

export function LandingLayout({ children, home = false }: { children: ReactNode; home?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { status } = useAuth();
  const { pathname } = useLocation();
  const signedIn = status === 'signed_in';
  // On other pages the section links go back to the landing page.
  const href = (id: string) => (home ? `#${id}` : `/home#${id}`);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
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
      <header className={`lp-header${scrolled ? ' is-scrolled' : ''}`}>
        <div className="lp-wrap lp-header__in">
          <Link to={signedIn ? '/home' : '/'} className="lp-brand lp-brand--logo" aria-label="Home">
            <img src="/logo-symbol.svg" alt="" width={442} height={497} /><span>Ractify</span>
          </Link>
          <nav className="lp-nav" aria-label="Main">
            {NAV.map((n) => <NavA key={n.id} href={n.page} className={pathname === n.page ? 'is-active' : undefined} aria-current={pathname === n.page ? 'page' : undefined}>{n.label}</NavA>)}
          </nav>
          <div className="lp-header__cta">
            {signedIn ? <Link to="/" className="lp-btn lp-btn--red lp-btn--pill">Launch map</Link> : <>
              <Link to="/signin" className="lp-signin">Sign in</Link>
              <Link to="/pricing" className="lp-btn lp-btn--red lp-btn--pill">Get started</Link>
            </>}
          </div>
          <button type="button" className="lp-burger" aria-expanded={open} aria-controls="lp-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((o) => !o)}>
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        <div id="lp-menu" className={`lp-menu${open ? ' is-open' : ''}`}>
          {NAV.map((n) => <NavA key={n.id} href={n.page} onClick={() => setOpen(false)}>{n.label}</NavA>)}
          {signedIn ? <Link to="/" className="lp-btn lp-btn--red lp-btn--block">Launch map</Link> : <>
            <Link to="/signin">Sign in</Link>
            <Link to="/pricing" className="lp-btn lp-btn--red lp-btn--block">Get started</Link>
          </>}
        </div>
      </header>

      <main id="main">{children}</main>

      <footer className="lp-footer">
        <div className="lp-wrap">
          <div className="lp-footer__grid">
            <div className="lp-footer__brandcol">
              <Link to="/" className="lp-brand lp-brand--logo lp-brand--footer" aria-label="Home"><img src="/logo-symbol.svg" alt="" width={442} height={497} /><span>Ractify</span></Link>
              <p className="lp-footer__tag">AI-powered underground infrastructure intelligence.</p>
            </div>
            <div><h4>Product</h4><ul><li><NavA href={href('platform')}>Platform</NavA></li><li><Link to="/features">Features</Link></li><li><Link to="/solutions">Solutions</Link></li><li><Link to="/pricing">Pricing</Link></li></ul></div>
            <div><h4>Company</h4><ul><li><NavA href={href('about')}>About</NavA></li><li><Link to="/contact">Contact</Link></li><li><Link to="/security">Security</Link></li></ul></div>
            <div><h4>Resources</h4><ul><li><Link to="/faq">FAQ</Link></li><li><Link to="/signin">Sign in</Link></li></ul></div>
            <div><h4>Legal</h4><ul><li><Link to="/privacy">Privacy Policy</Link></li><li><Link to="/terms">Terms of Service</Link></li><li><Link to="/refund-policy">Refund Policy</Link></li><li><Link to="/cookie-policy">Cookie Policy</Link></li><li><Link to="/acceptable-use">Acceptable Use</Link></li><li><Link to="/data-deletion">Data deletion request</Link></li></ul></div>
          </div>
          <div className="lp-footer__bottom">
            <span>© 2026 Ractify. All rights reserved.</span>
            <span>Always call 811 before you dig.</span>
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
