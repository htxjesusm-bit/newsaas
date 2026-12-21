import { forwardRef } from 'react';
import type { LucideIcon, LucideProps } from 'lucide-react';
import { BRAND } from '@/config/brand';

/** The Ractify logo used as the Ractify AI icon. Takes the same props as a lucide icon so it can stand in for one. */
const Mark = forwardRef<HTMLImageElement, LucideProps>(function AiMark({ size = 24, className = '' }, ref) {
  const src = BRAND.markUrl === '/logo-mark.svg' ? '/logo-symbol.svg' : BRAND.markUrl;
  return <img ref={ref} src={src} width={size} height={size} alt="" aria-hidden className={`ai-mark ${className}`} style={{ objectFit: 'contain', flex: 'none' }} draggable={false} />;
});

export const AiMark = Mark as unknown as LucideIcon;
