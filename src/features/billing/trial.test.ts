import { describe, expect, it } from 'vitest';
import { DAY_MS, daysText, trialView } from './trial';

const T0 = Date.parse('2026-12-14T15:00:00Z');
const status = (over = {}) => ({ access: 'trial' as const, subscription: null, trial: { startedAt: new Date(T0).toISOString(), endsAt: new Date(T0 + 7 * DAY_MS).toISOString(), status: 'active' as const, daysLeft: 7 }, ...over });

describe('trial view', () => {
  it('counts down 7 → 1 and gives reminders only at 3, 2 and 1 days left', () => {
    const at = (d: number) => trialView(status(), T0 + d * DAY_MS + 60_000);
    expect(at(0)).toMatchObject({ phase: 'trial', daysLeft: 7, reminder: null });
    expect(at(3)).toMatchObject({ daysLeft: 4, reminder: null });
    expect(at(4)).toMatchObject({ daysLeft: 3, reminder: 3 });
    expect(at(5)).toMatchObject({ daysLeft: 2, reminder: 2 });
    expect(at(6)).toMatchObject({ daysLeft: 1, reminder: 1 });
    expect(at(7)).toMatchObject({ phase: 'expired', daysLeft: 0, reminder: 'expired' });
  });
  it('follows the server clock, not a wrong browser clock', () => {
    // Browser clock 10 days behind: the server offset still shows the trial as ended.
    expect(trialView(status(), T0 - 2 * DAY_MS, 10 * DAY_MS)).toMatchObject({ phase: 'expired' });
  });
  it('shows nothing once the company has a subscription or is exempt', () => {
    expect(trialView(status({ access: 'subscription' }), T0)).toBeNull();
    expect(trialView(status({ access: 'exempt' }), T0)).toBeNull();
    expect(trialView(status({ subscription: { status: 'active' } }), T0)).toBeNull();
    expect(trialView(status({ trial: null }), T0)).toBeNull();
  });
  it('wording', () => { expect(daysText(1)).toBe('1 day left'); expect(daysText(3)).toBe('3 days left'); });
});
