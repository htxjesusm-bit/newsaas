import { useEffect, useLayoutEffect, type ReactNode } from 'react';
import { Layers } from 'lucide-react';
import { BRAND, pageTitle } from '@/config/brand';
import { holdSplash } from './splash';

/** Product logo (from branding config) or a neutral placeholder mark, plus the product name. */
export function BrandMark({ showName = false, className = '' }: { showName?: boolean; className?: string }) {
  return (
    <span className={`brand ${className}`}>
      {BRAND.logoUrl
        ? <img className="brand__logo" src={BRAND.logoUrl === '/logo.svg' ? '/logo-symbol.svg' : BRAND.logoUrl} alt={showName ? '' : BRAND.name} />
        : <span className="brand-mark" aria-hidden><Layers size={18} /></span>}
      {showName && <span className="brand-name">{BRAND.name}</span>}
    </span>
  );
}

/** Full-screen loading state: holds the branded loading screen (splash.ts) open while it is mounted. */
export function BootScreen({ children }: { children?: ReactNode }) {
  useLayoutEffect(() => holdSplash(), []);
  return <span className="sr-only" role="status">{children ?? 'Loading…'}</span>;
}

export function useTitle(title?: string) {
  useEffect(() => { document.title = pageTitle(title); }, [title]);
}
