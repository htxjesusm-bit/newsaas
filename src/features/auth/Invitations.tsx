import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { sb } from '@/core/auth/supabase';
import { ROLE_LABELS, type Role } from '@/core/auth/permissions';
import { formatDate } from '@/core/format';
import { FormMessage } from './AuthLayout';

interface Invitation { id: string; company_id: string; company_name: string; role: Role; expires_at: string }

/** Pending invitations for the signed-in user's verified email. Accepting adds the membership (database function). */
export function PendingInvitations({ onAccepted, emptyText }: { onAccepted: (companyId: string) => void; emptyText?: string }) {
  const [list, setList] = useState<Invitation[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    sb().rpc('my_invitations').then(({ data, error: e }) => { if (e) setError('Could not load invitations.'); else setList((data ?? []) as Invitation[]); });
  }, []);
  useEffect(load, [load]);

  const act = async (inv: Invitation, accept: boolean) => {
    setBusy(inv.id); setError(null);
    const { data, error: e } = accept ? await sb().rpc('accept_invitation', { p_id: inv.id }) : await sb().rpc('decline_invitation', { p_id: inv.id });
    setBusy(null);
    if (e) { setError('That invitation is no longer valid.'); load(); return; }
    if (accept) onAccepted(typeof data === 'string' ? data : inv.company_id); else load();
  };

  if (error) return <FormMessage kind="error">{error}</FormMessage>;
  if (!list) return <p className="sub" role="status">Checking for invitations…</p>;
  if (!list.length) return emptyText ? <p className="sub">{emptyText}</p> : null;
  return (
    <ul className="list">
      {list.map((i) => (
        <li key={i.id} className="list__item">
          <div className="list__grow"><strong>{i.company_name}</strong><span className="sub">Role: {ROLE_LABELS[i.role]} · expires {formatDate(i.expires_at)}</span></div>
          <div className="btn-row">
            <Button size="sm" variant="primary" disabled={busy !== null} onClick={() => void act(i, true)}>{busy === i.id ? 'Joining…' : 'Accept'}</Button>
            <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void act(i, false)}>Decline</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
