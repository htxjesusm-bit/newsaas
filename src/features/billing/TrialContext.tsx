import { createContext, useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';
import type { StatusResponse } from './client';
import { daysText, formatTrialEnd, markReminderSeen, reminderSeen, trialView, type TrialView } from './trial';

interface TrialCtx { status: StatusResponse | null; offsetMs: number; refresh: () => void; companyId: string; canManage: boolean }
const Ctx = createContext<TrialCtx | null>(null);
export const TrialProvider = Ctx.Provider;

/** The trial as of now, re-evaluated every minute; when it runs out, billing status is asked for again. */
export function useTrial(): TrialView | null {
  const c = useContext(Ctx);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);
  const v = c ? trialView(c.status, now, c.offsetMs) : null;
  const expired = v?.phase === 'expired' && c?.status?.trial?.status === 'active';
  useEffect(() => { if (expired) c?.refresh(); }, [expired]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

/** Top bar: "Free trial · 5 days left", with the exact end in the tooltip and for screen readers. */
export function TrialBadge() {
  const v = useTrial();
  if (!v || v.phase !== 'trial') return null;
  const end = formatTrialEnd(v.endsAt);
  return (
    <Link to="/billing" className={`trial-pill${v.daysLeft <= 3 ? ' trial-pill--soon' : ''}`} title={`Free trial ends ${end}. Choose a plan.`} aria-label={`Free trial, ${daysText(v.daysLeft)}, ends ${end}. Choose a plan.`}>
      <Clock size={13} aria-hidden /> Free trial · {daysText(v.daysLeft)}<span className="hide-sm"> · ends {v.endsAt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
    </Link>
  );
}

/** One reminder each at 3, 2 and 1 days left; dismissed, it does not come back for that day count. */
export function TrialReminder() {
  const c = useContext(Ctx);
  const v = useTrial();
  const [closed, setClosed] = useState<string | null>(null);
  if (!c || !v || v.phase !== 'trial' || v.reminder === null || closed === String(v.reminder) || reminderSeen(c.companyId, v.reminder)) return null;
  const close = () => { markReminderSeen(c.companyId, v.reminder); setClosed(String(v.reminder)); };
  return (
    <div className="trial-reminder" role="status">
      <Clock size={16} aria-hidden />
      <p><b>Your free trial ends in {v.daysLeft === 1 ? 'less than a day' : `${v.daysLeft} days`}</b>, on {formatTrialEnd(v.endsAt)}. {c.canManage ? 'Choose a plan to keep your workspace running without interruption. Your data stays as it is.' : 'Ask your company owner or an administrator to choose a plan.'}</p>
      {c.canManage && <Link className="btn btn--primary btn--sm" to="/billing" onClick={close}>Choose a plan</Link>}
      <button className="btn btn--secondary btn--sm" onClick={close}>Dismiss</button>
    </div>
  );
}
