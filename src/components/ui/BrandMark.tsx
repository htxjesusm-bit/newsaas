import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { BRAND, pageTitle } from '@/config/brand';
import { holdSplash } from './splash';

const symbol = BRAND.logoUrl === '/logo.svg' ? '/logo-symbol.svg' : BRAND.logoUrl;

/** The workspace bar uses the standalone R when space is limited. */
export function BrandMark({ compactOnTablet = false }: { compactOnTablet?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (BRAND.wordmarkUrl && !failed) {
    return (
      <picture className="brand">
        {compactOnTablet && <source media="(max-width: 1239px)" srcSet={symbol} />}
        <img className="brand__wordmark" src={BRAND.wordmarkUrl} width={2172} height={724} alt={BRAND.name} onError={() => setFailed(true)} />
      </picture>
    );
  }
  return (
    <span className="brand">
      <img className="brand__logo" src={symbol} alt="" width={442} height={497} />
      <span className="brand-name">{BRAND.name}</span>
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
