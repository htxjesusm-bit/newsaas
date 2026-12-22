import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Fake Supabase service client: subscription, company, app_config and developer_access rows. */
const state = {
  sub: null as null | { status: string; plan: string | null; current_period_end: string | null },
  exempt: false,
  devSwitch: false,
  developers: new Set<string>(),
  rpcError: '',
};

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: string) => {
      let uid = '';
      const q = {
        select: () => q,
        eq: (col: string, v: unknown) => { if (col === 'user_id') uid = String(v); return q; },
        maybeSingle: async () => {
          if (state.rpcError && (table === 'app_config' || table === 'developer_access')) return { data: null, error: { message: state.rpcError } };
          if (table === 'subscriptions') return { data: state.sub, error: null };
          if (table === 'companies') return { data: { billing_exempt: state.exempt }, error: null };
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
const { companyAccess, requireActiveSubscription } = await import('./db');

const DEV = 'dev-user', CUSTOMER = 'customer-user';

beforeEach(() => {
  Object.assign(state, { sub: null, exempt: false, devSwitch: false, rpcError: '' });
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
    state.rpcError = 'relation "developer_access" does not exist';
    await expect(requireActiveSubscription('c1', DEV)).rejects.toMatchObject({ status: 402 });
  });

  it('a developer check that timed out gives no access, but does not say the company has not paid', async () => {
    state.rpcError = 'canceling statement due to statement timeout';
    await expect(requireActiveSubscription('c1', DEV)).rejects.toMatchObject({ status: 503 });
    state.sub = { status: 'active', plan: 'starter', current_period_end: null };
    expect((await companyAccess('c1', DEV)).reason).toBe('subscription'); // a paying company does not depend on it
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

describe('subscription status and term', () => {
  it.each(['incomplete', 'incomplete_expired', 'unpaid', 'past_due', 'paused', 'canceled', 'unknown'])('denies %s even before the end date', async (status) => {
    state.sub = { status, plan: 'starter', current_period_end: new Date(Date.now() + 60000).toISOString() };
    await expect(requireActiveSubscription('c1', CUSTOMER)).rejects.toMatchObject({ status: 402 });
  });
  it.each(['active', 'trialing'])('honors an existing %s agreement only until the precise end of its term', async (status) => {
    const end = Date.now();
    state.sub = { status, plan: 'professional', current_period_end: new Date(end).toISOString() };
    expect((await companyAccess('c1', CUSTOMER, end - 1)).hasAccess).toBe(true);
    expect((await companyAccess('c1', CUSTOMER, end)).hasAccess).toBe(false);
  });
});
