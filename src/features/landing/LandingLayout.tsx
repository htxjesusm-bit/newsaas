import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUp, ArrowUpRight, Menu, X } from 'lucide-react';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import './landing.css';
import { useAuth } from '@/core/auth/AuthProvider';

export const NAV = [
  { id: 'platform', label: 'Platform' },
  { id: 'solutions', label: 'Solutions' },
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'about', label: 'About' },
] as const;

export type Accent = 'red' | 'blue' | 'green';

/** Sets the page title and description (single-page app: one index.html, so each page sets its own). */
export function useMeta(title: string, description: string) {
  useEffect(() => {
    document.title = title;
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

/** Adds .is-in to [data-reveal] elements as they scroll into view (fade-up). Reduced motion shows them at once. */
export function useReveal(dep?: unknown) {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('.lp [data-reveal]:not(.is-in)'));
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      els.forEach((e) => e.classList.add('is-in')); return;
    }
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
    }), { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [dep]);
}

/** Section id currently in view, for highlighting the header link. */
function useScrollSpy(enabled: boolean) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (vis) setActive(vis.target.id);
    }, { rootMargin: '-40% 0px -50% 0px', threshold: [0, 0.25, 0.5] });
    NAV.forEach((n) => { const el = document.getElementById(n.id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, [enabled]);
  return active;
}

/** Vertical dashed "network line" that runs between sections, in the next section's color. */
export function Connector({ color }: { color: Accent }) {
  const stroke = { red: '#E3262B', blue: '#2B6FD6', green: '#2FB35A' }[color];
  return (
    <div className="lp-connector" aria-hidden>
      <svg viewBox="0 0 4 96" preserveAspectRatio="none">
        <line x1="2" y1="0" x2="2" y2="96" stroke={stroke} strokeWidth="2" strokeDasharray="6 10" className="lp-flow lp-flow--slow" opacity=".8" />
      </svg>
    </div>
  );
}

export function LandingLayout({ children, home = false }: { children: ReactNode; home?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { status } = useAuth();
  const { pathname } = useLocation();
  const active = useScrollSpy(home);
  const signedIn = status === 'signed_in';
  // On other pages the section links go back to the landing page.
  const href = (id: string) => (home ? `#${id}` : `/home#${id}`);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useEffect(() => { setOpen(false); }, [pathname]);
  // Arriving from another page at /home#pricing etc.: jump to that section once it has rendered.
  useEffect(() => {
    if (!home || !window.location.hash) return;
    const el = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
    if (el) requestAnimationFrame(() => el.scrollIntoView());
  }, [home]);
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
          <Link to={signedIn ? '/home' : '/'} className="lp-brand" aria-label="Ractify home">
            <span className="lp-tile"><img src="/logo.svg" alt="" width={44} height={44} /></span>
            <span>Ractify</span>
          </Link>
          <nav className="lp-nav" aria-label="Main">
            {NAV.map((n) => <a key={n.id} href={href(n.id)} className={active === n.id ? 'is-active' : undefined} aria-current={active === n.id ? 'true' : undefined}>{n.label}</a>)}
          </nav>
          <div className="lp-header__cta">
            {signedIn ? <Link to="/" className="lp-signin">Open app</Link> : <Link to="/signin" className="lp-signin">Sign in</Link>}
            <a href={href('demo')} className="lp-btn lp-btn--red lp-btn--pill">Request a Demo <ArrowUpRight size={17} aria-hidden /></a>
          </div>
          <button type="button" className="lp-burger" aria-expanded={open} aria-controls="lp-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((o) => !o)}>
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        <div id="lp-menu" className={`lp-menu${open ? ' is-open' : ''}`}>
          {NAV.map((n) => <a key={n.id} href={href(n.id)} onClick={() => setOpen(false)}>{n.label}</a>)}
          {signedIn ? <Link to="/">Open app</Link> : <Link to="/signin">Sign in</Link>}
          <a href={href('demo')} className="lp-btn lp-btn--red lp-btn--block" onClick={() => setOpen(false)}>Request a Demo <ArrowUpRight size={17} aria-hidden /></a>
        </div>
      </header>

      <main id="main">{children}</main>

      <footer className="lp-footer">
        <div className="lp-wrap">
          <div className="lp-footer__grid">
            <div className="lp-footer__brandcol">
              <Link to="/" className="lp-brand"><span className="lp-tile"><img src="/logo.svg" alt="" width={44} height={44} /></span><span>Ractify</span></Link>
              <p className="lp-footer__tag">See what's beneath before you dig.</p>
            </div>
            <div><h4>Product</h4><ul><li><a href={href('platform')}>Platform</a></li><li><a href={href('solutions')}>Solutions</a></li><li><Link to="/pricing">Pricing</Link></li></ul></div>
            <div><h4>Company</h4><ul><li><a href={href('about')}>About</a></li><li><Link to="/contact">Contact</Link></li><li><Link to="/security">Security</Link></li></ul></div>
            <div><h4>Resources</h4><ul><li><a href={href('faq')}>FAQ</a></li><li><Link to="/signin">Sign in</Link></li></ul></div>
            <div><h4>Legal</h4><ul><li><Link to="/privacy">Privacy</Link></li><li><Link to="/terms">Terms</Link></li></ul></div>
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
