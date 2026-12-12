import type { ReactNode } from 'react';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'brand';

export function Badge({ tone = 'neutral', children, dot = false }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`badge badge--${tone}`}>
      {dot && <span className="badge__dot" aria-hidden />}
      {children}
    </span>
  );
}

/** Marks a visible control or area whose feature is not built yet. */
export function PlaceholderTag({ children = 'Coming soon' }: { children?: ReactNode }) {
  return <span className="badge badge--placeholder">{children}</span>;
}

export function ProgressBar({ value, tone = 'brand', label }: { value: number; tone?: Tone; label: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <div className={`progress__fill progress__fill--${tone}`} style={{ width: `${v}%` }} />
    </div>
  );
}

export function CompanyAvatar({ name, logoUrl, initials, size = 32 }: { name: string; logoUrl?: string; initials: string; size?: number }) {
  return logoUrl ? (
    <img className="avatar" src={logoUrl} alt={`${name} logo`} width={size} height={size} />
  ) : (
    <span className="avatar avatar--initials" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden>{initials}</span>
  );
}
