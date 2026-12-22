import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Eye, EyeOff, X } from 'lucide-react';
import { PASSWORD_RULES } from '@/core/auth/passwords';
import { PLANS } from '@/config/plans';
import { BRAND } from '@/config/brand';
import '@fontsource/space-grotesk/700.css';
import '@/features/landing/landing.css';
import './auth.css';

/** Shared page for every signed-out account screen, in the landing page's design (see auth.css). */
export function AuthLayout({ title, subtitle, children, footer, wide }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <div className="lp lp-auth">
      <a className="lp-skip" href="#main">Skip to content</a>
      <header className="lp-wrap lp-auth__top">
        <Link to="/home" className="lp-brand lp-brand--logo" aria-label="Home">
          <img className="lp-auth__mark" src={BRAND.logoUrl === '/logo.svg' ? '/logo-symbol.svg' : BRAND.logoUrl} alt="" width={36} height={40} />
          <span>{BRAND.name}</span>
        </Link>
        <Link to="/home" className="lp-auth__back"><ArrowLeft size={16} aria-hidden /> Back to home</Link>
      </header>
      <main className="lp-auth__main" id="main">
        <div className={`lp-auth__col${wide ? ' lp-auth__col--wide' : ''}`}>
          <div className="lp-auth__head">
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <div className="lp-auth__body">{children}</div>
          {footer && <p className="lp-auth__foot">{footer}</p>}
        </div>
      </main>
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
          {PASSWORD_RULES.map((r) => { const ok = r.test(value); return <li key={r.id} className={ok ? 'is-ok' : ''}>{ok ? <Check size={14} aria-hidden /> : <X size={14} aria-hidden />} {r.label}<span className="sr-only">{ok ? ' (met)' : ' (not met)'}</span></li>; })}
        </ul>
      )}
      {error && <span className="field__error" role="alert">{error}</span>}
    </div>
  );
}

export function FormMessage({ kind, children }: { kind: 'error' | 'success' | 'info'; children: ReactNode }) {
  return <p className={`notice${kind === 'error' ? ' notice--warn' : kind === 'success' ? ' notice--success' : ''}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</p>;
}
