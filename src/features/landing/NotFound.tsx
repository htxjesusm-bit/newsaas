import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { LandingLayout, Pill, useMeta } from './LandingLayout';

export function NotFound() {
  useMeta('Page not found | Ractify', 'This page does not exist.', false);
  return (
    <LandingLayout>
      <section className="lp-wrap lp-404" aria-labelledby="nf-title">
        <img src="/logo-mark.svg" alt="Ractify" width={160} height={160} />
        <Pill>404</Pill>
        <h1 id="nf-title">Nothing buried here.</h1>
        <p style={{ maxWidth: 480 }}>Ractify has no record of this page. It may have moved.</p>
        <Link to="/" className="lp-btn lp-btn--red">Back to Ractify <ArrowRight size={18} aria-hidden /></Link>
      </section>
    </LandingLayout>
  );
}
