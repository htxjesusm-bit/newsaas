import { useEffect, type ReactNode } from 'react';
import { Layers } from 'lucide-react';
import { BRAND, pageTitle } from '@/config/brand';

/** Product logo (from branding config) or a neutral placeholder mark, plus the product name. */
export function BrandMark({ showName = true, className = '' }: { showName?: boolean; className?: string }) {
  return (
    <span className={`brand ${className}`}>
      {BRAND.logoUrl
        ? <img className="brand__logo" src={BRAND.logoUrl} alt={showName ? '' : BRAND.name} />
        : <span className="brand-mark" aria-hidden><Layers size={18} /></span>}
      {showName && <span className="brand-name">{BRAND.name}</span>}
    </span>
  );
}

/** Full-screen loading state with the product logo. */
export function BootScreen({ children }: { children: ReactNode }) {
  return (
    <div className="boot-screen" role="status">
      <img className="boot-screen__logo" src={BRAND.logoUrl} alt="" />
      <span>{children}</span>
    </div>
  );
}

export function useTitle(title?: string) {
  useEffect(() => { document.title = pageTitle(title); }, [title]);
}
