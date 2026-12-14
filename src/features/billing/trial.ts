import type { StatusResponse } from './client';

export const DAY_MS = 86_400_000;
/** Reminders are shown once each, when this many days are left, and once when the trial has ended. */
export const REMINDER_DAYS = [3, 2, 1] as const;

export interface TrialView {
  phase: 'trial' | 'expired';
  daysLeft: number;
  endsAt: Date;
  /** Which reminder applies now (3, 2 or 1 days left, or 'expired'); null when none does. */
  reminder: 3 | 2 | 1 | 'expired' | null;
}

/**
 * What the trial looks like at a moment. The server's answer carries its own clock (serverNow); `offsetMs` is the
 * server clock minus the browser clock, so the countdown follows the server even if the browser's clock is wrong.
 * Null when there is no trial to show (no trial, or a subscription or exemption already grants access).
 */
export function trialView(s: Pick<StatusResponse, 'trial' | 'access' | 'subscription'> | null | undefined, browserNow: number, offsetMs = 0): TrialView | null {
  const t = s?.trial;
  if (!t || s.access === 'subscription' || s.access === 'exempt') return null;
  if (s.subscription && ['active', 'trialing', 'past_due'].includes(s.subscription.status)) return null;
  const endsAt = new Date(t.endsAt);
  const left = endsAt.getTime() - (browserNow + offsetMs);
  if (left <= 0) return { phase: 'expired', daysLeft: 0, endsAt, reminder: 'expired' };
  const daysLeft = Math.ceil(left / DAY_MS);
  return { phase: 'trial', daysLeft, endsAt, reminder: (REMINDER_DAYS as readonly number[]).includes(daysLeft) ? (daysLeft as 3 | 2 | 1) : null };
}

/** "Monday, December 21, 2026 at 3:04 PM CST": the exact moment, in the viewer's own time zone, with its name. */
export const formatTrialEnd = (d: Date, locale?: string) =>
  d.toLocaleString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });

export const daysText = (n: number) => `${n} day${n === 1 ? '' : 's'} left`;

const reminderKey = (companyId: string, r: string) => `trial.reminder.${companyId}.${r}`;
export function reminderSeen(companyId: string, r: TrialView['reminder']): boolean {
  if (r === null) return true;
  try { return localStorage.getItem(reminderKey(companyId, String(r))) === '1'; } catch { return false; }
}
export function markReminderSeen(companyId: string, r: TrialView['reminder']) {
  if (r === null) return;
  try { localStorage.setItem(reminderKey(companyId, String(r)), '1'); } catch { /* storage blocked: the reminder may show again */ }
}
