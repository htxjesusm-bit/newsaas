import { useId, useState, type ReactNode } from 'react';
import { headingCase } from '@/core/text/case';
import { Link } from 'react-router-dom';
import { Check, Eye, EyeOff, X } from 'lucide-react';
import { PASSWORD_RULES } from '@/core/auth/passwords';
import { BrandMark } from '@/components/ui/BrandMark';
import { BRAND } from '@/config/brand';

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth__aside" aria-hidden>
        <BrandMark showName={false} />
        <h2>{BRAND.name}</h2>
        <p>{BRAND.tagline}</p>
      </aside>
      <main className="auth__main" id="main">
        <div className="auth__card">
          <Link to="/home" className="auth__brand"><BrandMark /></Link>
          <h1>{headingCase(title)}</h1>
          {subtitle && <p className="sub">{subtitle}</p>}
          {children}
          {footer && <p className="auth__foot">{footer}</p>}
        </div>
      </main>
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
  return <p className={`notice${kind === 'error' ? ' notice--warn' : ''}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</p>;
}
