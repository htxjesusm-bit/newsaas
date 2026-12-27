import { useEffect, useState } from 'react';
import { api } from '@/features/billing/client';

let cached: Promise<boolean> | null = null;

/** Whether the signed-in user is a Ractify platform administrator. Asked once per page load; the server checks again on every call. */
export function usePlatformAdmin(enabled = true) {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    cached ??= api<{ admin: boolean }>('/api/gis/public', { method: 'POST', body: { action: 'ops_me' } }).then((r) => !!r.admin).catch(() => false);
    void cached.then((v) => { if (live) setAdmin(v); });
    return () => { live = false; };
  }, [enabled]);
  return admin;
}
