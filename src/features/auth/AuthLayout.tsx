import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Box, Check, Circle, Eye, EyeOff, Layers, MessageSquareText } from 'lucide-react';
import { PASSWORD_RULES } from '@/core/auth/passwords';
import { PLANS } from '@/config/plans';
import { BrandMark } from '@/components/ui/BrandMark';
import '@/features/landing/landing.css';
import './auth.css';

/** What a customer gets, beside the form on wide screens. Claims stay true to what a customer can open. */
const POINTS = [
  { Icon: Layers, title: 'Six utilities on one map', text: 'Water, sewer, storm, gas, electric and telecom, each in its own color.' },
  { Icon: Box, title: 'The same street in 3D', text: 'Pipes at their recorded depth, with estimates clearly marked.' },
  { Icon: MessageSquareText, title: 'Answers you can check', text: 'Ractify AI gives a numbered source for every fact.' },
];

/** Shared page for every signed-out account screen, in the landing page's design (see auth.css). */
export function AuthLayout({ title, subtitle, children, footer, wide }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <div className="lp lp-auth">
      <a className="lp-skip" href="#main">Skip to content</a>
      <header className="lp-auth__bar"><div className="lp-auth__top">
        <Link to="/home" className="lp-brand" aria-label="Home">
          <BrandMark />
        </Link>
        <Link to="/home" className="lp-auth__back"><ArrowLeft size={16} aria-hidden /> Back to home</Link>
      </div></header>
      <div className="lp-auth__split">
        <main className="lp-auth__main" id="main">
          <div className={`lp-auth__col${wide ? ' lp-auth__col--wide' : ''}`}>
            <div className="lp-auth__head">
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
            <div className="lp-auth__body">{children}</div>
            {footer && <p className="lp-auth__foot">{footer}</p>}
          </div>
          <footer className="lp-auth__legal">
            <span>© {new Date().getFullYear()} Ractify</span>
            <Link to="/terms">Terms of Service</Link>
            <Link to="/privacy">Privacy Policy</Link>
          </footer>
        </main>
        <aside className="lp-auth__side" aria-label="About Ractify">
          <p className="lp-auth__line">Know what is underground before you dig.</p>
          <figure className="lp-auth__shot">
            <img src="/screens/ractify-map-satellite-1080.webp" srcSet="/screens/ractify-map-satellite-1080.webp 1080w, /screens/ractify-map-satellite.webp 2160w" sizes="(min-width: 1000px) 640px, 1px" alt="The Ractify map with water, sewer and storm mains along the streets and service lines to the houses." width={1080} height={608} loading="lazy" />
            <figcaption>West Allis, Wisconsin. Solid lines are public records; dotted lines are estimates. Data providers: Esri, Vantor, Earthstar Geographics, the GIS User Community, HERE, Garmin, USGS, © OpenStreetMap contributors. Powered by Esri.</figcaption>
          </figure>
          <ul>{POINTS.map(({ Icon, title: t, text }) => <li key={t}><Icon size={22} aria-hidden /><div><b>{t}</b><span>{text}</span></div></li>)}</ul>
          <p className="lp-auth__safe">Ractify never replaces 811. Always call 811 before you dig.</p>
        </aside>
      </div>
    </div>
  );
}

/** Display only. Checkout independently resolves the Stripe price and verifies payment. */
export function SelectedPlan({ next }: { next: string | null }) {
  if (!next?.startsWith('/billing?')) return null;
  const query = new URLSearchParams(next.slice('/billing?'.length));
  const plan = PLANS.find((candidate) => candidate.key === query.get('plan'));
  const interval = query.get('interval');
  if (!plan || (interval !== 'year' && interval !== 'month')) return null;
  return (
    <div className="lp-auth__plan">
      <div>
        <strong>{plan.name} · {interval === 'year' ? 'Annual' : 'Monthly'}</strong>
        <span>Up to {plan.seats} team members</span>
      </div>
      <Link to="/pricing">Change plan</Link>
    </div>
  );
}

export function PasswordField({ label, value, onChange, autoComplete, showRules, error }: { label: string; value: string; onChange: (v: string) => void; autoComplete: string; showRules?: boolean; error?: string }) {
  const [show, setShow] = useState(false);
  const id = useId();
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>{label}</label>
      <div className="pw">
        <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required aria-invalid={Boolean(error)} aria-describedby={showRules ? `${id}-rules` : undefined} />
        <button type="button" className="icon-btn" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
      </div>
      {showRules && (
        <ul className="pw__rules" id={`${id}-rules`}>
          {PASSWORD_RULES.map((r) => { const ok = r.test(value); return <li key={r.id} className={ok ? 'is-ok' : ''}>{ok ? <Check size={14} aria-hidden /> : <Circle size={14} aria-hidden />} {r.label}<span className="sr-only">{ok ? ' (met)' : ' (not met)'}</span></li>; })}
        </ul>
      )}
      {error && <span className="field__error" role="alert">{error}</span>}
    </div>
  );
}

export function FormMessage({ kind, children }: { kind: 'error' | 'success' | 'info'; children: ReactNode }) {
  return <p className={`notice${kind === 'error' ? ' notice--warn' : kind === 'success' ? ' notice--success' : ''}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</p>;
}
