import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Fake Supabase service client: subscription, company, app_config and developer_access rows. */
const state = {
  sub: null as null | { status: string; plan: string | null; current_period_end: string | null },
  exempt: false,
  devSwitch: false,
  developers: new Set<string>(),
  rpcError: false,
  trialStart: null as string | null,
  trialEnd: null as string | null,
  /** Before the trial migration: selecting the trial columns fails. */
  noTrialColumns: false,
};

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: string) => {
      let uid = '';
      let cols = '';
      const q = {
        select: (c: string) => { cols = c ?? ''; return q; },
        eq: (col: string, v: unknown) => { if (col === 'user_id') uid = String(v); return q; },
        maybeSingle: async () => {
          if (state.rpcError && (table === 'app_config' || table === 'developer_access')) return { data: null, error: { message: 'relation does not exist' } };
          if (table === 'subscriptions') return { data: state.sub, error: null };
          if (table === 'companies' && cols.includes('trial_') && state.noTrialColumns) return { data: null, error: { message: 'column companies.trial_started_at does not exist' } };
          if (table === 'companies') return { data: { billing_exempt: state.exempt, trial_started_at: state.trialStart, trial_ends_at: state.trialEnd }, error: null };
          if (table === 'app_config') return { data: { developer_access_enabled: state.devSwitch }, error: null };
          return { data: state.developers.has(uid) ? { user_id: uid } : null, error: null };
        },
      };
      return q;
    },
  }),
}));

process.env.SUPABASE_URL = 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
const { companyAccess, requireActiveSubscription, trialState } = await import('./db');

const DEV = 'dev-user', CUSTOMER = 'customer-user';

beforeEach(() => {
  Object.assign(state, { sub: null, exempt: false, devSwitch: false, rpcError: false, trialStart: null, trialEnd: null, noTrialColumns: false });
  state.developers = new Set([DEV]);
});

describe('subscription access with the development-only developer bypass', () => {
  it('blocks a company with no subscription when developer access is off', async () => {
    await expect(requireActiveSubscription('c1', DEV)).rejects.toMatchObject({ status: 402 });
    expect((await companyAccess('c1', DEV)).reason).toBeNull();
  });

  it('lets a listed developer in while the switch is on', async () => {
    state.devSwitch = true;
    const a = await requireActiveSubscription('c1', DEV);
    expect(a.access).toBe('developer');
  });

  it('never lets an ordinary customer through the bypass', async () => {
    state.devSwitch = true;
    await expect(requireActiveSubscription('c1', CUSTOMER)).rejects.toMatchObject({ status: 402 });
    await expect(requireActiveSubscription('c1')).rejects.toMatchObject({ status: 402 });
  });

  it('turning the switch off restores the paywall for the developer too', async () => {
    state.devSwitch = true;
    await requireActiveSubscription('c1', DEV);
    state.devSwitch = false;
    await expect(requireActiveSubscription('c1', DEV)).rejects.toMatchObject({ status: 402 });
  });

  it('fails closed if the developer check is unavailable', async () => {
    state.devSwitch = true;
    state.rpcError = true;
    await expect(requireActiveSubscription('c1', DEV)).rejects.toMatchObject({ status: 402 });
  });

  it('paid subscriptions and comped companies work exactly as before', async () => {
    state.sub = { status: 'active', plan: 'starter', current_period_end: null };
    expect((await companyAccess('c1', CUSTOMER)).reason).toBe('subscription');
    state.sub = { status: 'canceled', plan: 'starter', current_period_end: null };
    await expect(requireActiveSubscription('c1', CUSTOMER)).rejects.toMatchObject({ status: 402 });
    state.exempt = true;
    expect((await companyAccess('c1', CUSTOMER)).reason).toBe('exempt');
  });
});

describe('7-day free trial', () => {
  const T0 = Date.parse('2026-12-14T15:00:00Z');
  const start = new Date(T0).toISOString(), end = new Date(T0 + 7 * 86_400_000).toISOString();
  it('counts days left on the server clock: 7 at sign-up, then down to 1, then expired', () => {
    expect(trialState(start, end, T0)).toMatchObject({ status: 'active', daysLeft: 7 });
    expect(trialState(start, end, T0 + 1)).toMatchObject({ daysLeft: 7 });
    expect(trialState(start, end, T0 + 4 * 86_400_000)).toMatchObject({ daysLeft: 3 });
    expect(trialState(start, end, T0 + 5 * 86_400_000 + 3600_000)).toMatchObject({ daysLeft: 2 });
    expect(trialState(start, end, T0 + 7 * 86_400_000 - 60_000)).toMatchObject({ status: 'active', daysLeft: 1 });
    expect(trialState(start, end, T0 + 7 * 86_400_000)).toMatchObject({ status: 'expired', daysLeft: 0 });
    expect(trialState(null, null, T0)).toBeNull();
  });
  it('a company in its trial has access; when it ends, access stops with a clear message', async () => {
    state.trialStart = start; state.trialEnd = end;
    expect((await companyAccess('c1', CUSTOMER, T0 + 86_400_000)).reason).toBe('trial');
    const a = await companyAccess('c1', CUSTOMER, T0 + 8 * 86_400_000);
    expect(a.hasAccess).toBe(false);
    expect(a.trial).toMatchObject({ status: 'expired', endsAt: end });
  });
  it('an expired trial blocks paid requests with an upgrade message', async () => {
    state.trialStart = new Date(Date.now() - 8 * 86_400_000).toISOString(); state.trialEnd = new Date(Date.now() - 86_400_000).toISOString();
    await expect(requireActiveSubscription('c1', CUSTOMER)).rejects.toMatchObject({ status: 402, message: expect.stringMatching(/free trial has ended/) });
  });
  it('a paid subscription wins over the trial, before and after it ends', async () => {
    state.trialStart = start; state.trialEnd = end; state.sub = { status: 'active', plan: 'professional', current_period_end: null };
    expect((await companyAccess('c1', CUSTOMER, T0 + 30 * 86_400_000)).reason).toBe('subscription');
  });
  it('works as before when the trial migration is not applied yet', async () => {
    state.noTrialColumns = true; state.exempt = true;
    const a = await companyAccess('c1', CUSTOMER);
    expect(a.reason).toBe('exempt');
    expect(a.trial).toBeNull();
  });
});
