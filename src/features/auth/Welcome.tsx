// UNUSED: replaced by src/features/site (route /home). Candidate for removal.
import { BRAND, pageTitle } from '@/config/brand';
import { BrandMark } from '@/components/ui/BrandMark';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { HardHat, Map, Cable, ShieldCheck } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';

const FEATURES = [
  { icon: HardHat, title: 'Field operations', text: 'Work orders, daily reports, production tracking and issue reporting for every crew.' },
  { icon: Map, title: 'Mapping & GIS', text: 'Plan routes and bore paths, and keep recorded vs. field-verified data clearly labeled.' },
  { icon: Cable, title: 'Fiber records', text: 'Cables, strands, closures, splice records and test documentation in one place.' },
  { icon: ShieldCheck, title: 'Separate company workspaces', text: 'Each contractor’s data is isolated, with role-based access for every team member.' },
];

export function Welcome() {
  useEffect(() => { document.title = pageTitle(); }, []);
  return (
    <div className="welcome">
      <header className="welcome__bar">
        <span className="auth__brand"><BrandMark /></span>
        <nav aria-label="Account" className="welcome__nav">
          <Link to="/pricing" className="link">Pricing</Link>
          <ButtonLink to="/signin" variant="secondary" size="sm">Sign in</ButtonLink>
        </nav>
      </header>
      <main id="main" className="welcome__hero">
        <p className="eyebrow">For fiber-optic &amp; telecommunications contractors</p>
        <h1>Run every job, crew and splice from one workspace.</h1>
        <p className="lede">{BRAND.name} brings planning, mapping, fiber records and field operations together, so beginners can start fast and veterans keep the detail they need.</p>
        <div className="welcome__cta">
          <ButtonLink to="/signup" variant="primary">Create account</ButtonLink>
          <ButtonLink to="/signin">Sign in</ButtonLink>
        </div>
        <ul className="welcome__grid">
          {FEATURES.map((f) => (<li key={f.title} className="card"><f.icon size={22} aria-hidden /><h2>{f.title}</h2><p className="sub">{f.text}</p></li>))}
        </ul>
        <p className="sub">Mapping tools are planning aids and never replace 811 utility locates or qualified field verification.</p>
      </main>
    </div>
  );
}
