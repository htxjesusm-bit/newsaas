import { useEffect, useState } from 'react';
import { api } from '@/features/billing/client';

/** One admin report, asked again whenever the question changes. */
export function useOps<T>(body: Record<string, unknown>): { res: T | null; err: string } {
  const [res, setRes] = useState<T | null>(null), [err, setErr] = useState(''), key = JSON.stringify(body);
  useEffect(() => { let on = true; setRes(null); setErr(''); api<T>('/api/gis/public', { method: 'POST', body: JSON.parse(key) as Record<string, unknown> }).then((r) => on && setRes(r)).catch((e) => on && setErr((e as Error).message)); return () => { on = false; }; }, [key]);
  return { res, err };
}
export const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(a && a / b < 0.1 ? 1 : 0)}%` : '0%');
