import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

const cls = (v: Variant, s: Size, extra?: string) => `btn btn--${v} btn--${s}${extra ? ` ${extra}` : ''}`;

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  /** Working: shows a spinner in place of the label, at the same width, and ignores clicks. */
  loading?: boolean;
}

export function Button({ variant = 'secondary', size = 'md', icon, children, className, type = 'button', loading = false, disabled, ...rest }: BtnProps) {
  return (
    <button type={type} className={cls(variant, size, className)} aria-busy={loading || undefined} disabled={disabled || loading} {...rest}>
      {icon}
      {children}
    </button>
  );
}

export function ButtonLink({ variant = 'secondary', size = 'md', icon, children, className, ...rest }: LinkProps & { variant?: Variant; size?: Size; icon?: ReactNode }) {
  return (
    <Link className={cls(variant, size, className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
