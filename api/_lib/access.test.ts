import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Fake Supabase service client: one subscription row, one company row, and the is_developer() database function. */
const state = {
  sub: null as null | { status: string; plan: string | null; current_period_end: string | null },
  exempt: false,
  devSwitch: false,
  developers: new Set<string>(),
  rpcError: false,
};

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: table === 'subscriptions' ? state.sub : { billing_exempt: state.exempt }, error: null }),
      };
      return q;
    },
    rpc: async (fn: string, args: { uid: string }) => (state.rpcError
      ? { data: null, error: { message: 'function is_developer does not exist' } }
      : { data: fn === 'is_developer' && state.devSwitch && state.developers.has(args.uid), error: null }),
  }),
}));

process.env.SUPABASE_URL = 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
const { companyAccess, requireActiveSubscription } = await import('./db');

const DEV = 'dev-user', CUSTOMER = 'customer-user';

beforeEach(() => {
  Object.assign(state, { sub: null, exempt: false, devSwitch: false, rpcError: false });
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
