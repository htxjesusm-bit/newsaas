import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { BrandMark, useTitle } from '@/components/ui/BrandMark';
import { ButtonLink } from '@/components/ui/Button';
import { BRAND } from '@/config/brand';
import { useAuth } from '@/core/auth/AuthProvider';

const NAV = [
  { to: '/features', label: 'Features' },
  { to: '/solutions', label: 'Who it’s for' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/faq', label: 'FAQ' },
  { to: '/contact', label: 'Contact' },
];

/** Public marketing site frame: top navigation, content, footer. Separate from the signed-in application shell. */
export function SiteLayout({ title, children }: { title?: string; children: ReactNode }) {
  useTitle(title);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { status } = useAuth();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  const signedIn = status === 'signed_in';

  return (
    <div className="site">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site__bar">
        <div className="site__wrap site__bar-inner">
          <Link to="/home" className="site__brand" aria-label={`${BRAND.name} home`}><BrandMark /></Link>
          <nav aria-label="Main" className={`site__nav${open ? ' is-open' : ''}`}>
            {NAV.map((n) => <NavLink key={n.to} to={n.to} className={({ isActive }) => `site__link${isActive ? ' is-active' : ''}`}>{n.label}</NavLink>)}
            <span className="site__nav-cta">
              {signedIn
                ? <ButtonLink to="/" variant="primary" size="sm">Open app</ButtonLink>
                : <><ButtonLink to="/signin" variant="ghost" size="sm">Sign in</ButtonLink><ButtonLink to="/signup" variant="primary" size="sm">Get started</ButtonLink></>}
            </span>
          </nav>
          <button className="icon-btn site__menu" aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>{open ? <X size={20} /> : <Menu size={20} />}</button>
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="site__foot">
        <div className="site__wrap site__foot-grid">
          <div><BrandMark /><p className="sub">{BRAND.tagline}</p></div>
          <div><h2>Product</h2><ul><li><Link to="/features">Features</Link></li><li><Link to="/solutions">Who it’s for</Link></li><li><Link to="/pricing">Pricing</Link></li><li><Link to="/security">Security</Link></li></ul></div>
          <div><h2>Company</h2><ul><li><Link to="/contact">Contact</Link></li><li><Link to="/faq">FAQ</Link></li><li><Link to="/signin">Sign in</Link></li></ul></div>
          <div><h2>Legal</h2><ul><li><Link to="/terms">Terms of Service</Link></li><li><Link to="/privacy">Privacy Policy</Link></li><li><Link to="/acceptable-use">Acceptable Use</Link></li></ul></div>
        </div>
        <div className="site__wrap site__legal">
          <span>© {new Date().getFullYear()} {BRAND.legalEntity}. All rights reserved.</span>
          <span>Mapping tools are planning aids. They do not locate underground utilities. Always call 811 before you dig.</span>
        </div>
      </footer>
    </div>
  );
}

/**
 * Product screenshot. Add real screenshots of YOUR workspace to public/screenshots/<name>.png (see docs/BRANDING.md).
 * If the file is missing, nothing is rendered and the section becomes text-only.
 */
export function Shot({ src, alt }: { src: string; alt: string }) {
  const [ok, setOk] = useState(true);
  if (!ok) return null;
  return <figure className="shot"><img src={src} alt={alt} loading="lazy" onError={() => setOk(false)} /></figure>;
}
