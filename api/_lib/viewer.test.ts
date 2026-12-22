import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest } from '@vercel/node';

/** Fake Supabase service client: token check, membership, subscription. Counts database calls. */
const state = { users: new Map<string, string>(), members: new Map<string, string>(), active: true, calls: 0, silent: false, down: false, wait: 0 };
const slow = () => (state.wait ? new Promise((r) => setTimeout(r, state.wait)) : undefined);

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getUser: async (token: string) => { state.calls++; await slow(); if (state.silent) return new Promise(() => {}); if (state.down) return { data: { user: null }, error: { name: 'AuthRetryableFetchError', status: 504, message: '{}' } }; const id = state.users.get(token); return id ? { data: { user: { id, email: `${id}@example.invalid` } }, error: null } : { data: { user: null }, error: { message: 'bad token' } }; } },
    from: (table: string) => {
      const eqs: Record<string, string> = {};
      const q = {
        select: () => q,
        eq: (col: string, v: unknown) => { eqs[col] = String(v); return q; },
        maybeSingle: async () => {
          state.calls++; await slow();
          if (table === 'company_members') { const role = state.members.get(`${eqs.user_id}|${eqs.company_id}`); return { data: role ? { role } : null, error: null }; }
          if (table === 'subscriptions') return { data: state.active ? { status: 'active', plan: 'crew', current_period_end: null } : null, error: null };
          if (table === 'companies') return { data: { billing_exempt: false }, error: null };
          if (table === 'app_config') return { data: { developer_access_enabled: false }, error: null };
          return { data: null, error: null };
        },
      };
      return q;
    },
  }),
}));

process.env.SUPABASE_URL = 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
const { requireViewer } = await import('./db');
const { default: status } = await import('../billing/status');
const req = (token?: string) => ({ headers: token ? { authorization: `Bearer ${token}` } : {} }) as unknown as VercelRequest;

describe('map viewer check (tiles, catalog)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    state.users = new Map([['tok-a', 'user-a'], ['tok-b', 'user-b']]);
    state.members = new Map([['user-a|co-1', 'foreman']]);
    state.active = true; state.calls = 0; state.silent = false; state.down = false; state.wait = 0;
  });

  it('verifies once, then answers repeated map requests without database round trips', async () => {
    const m = await requireViewer(req('tok-a'), 'co-1');
    expect(m).toMatchObject({ userId: 'user-a', companyId: 'co-1', role: 'foreman' });
    const first = state.calls;
    expect(first).toBeGreaterThan(0);
    for (let i = 0; i < 20; i++) await requireViewer(req('tok-a'), 'co-1');
    expect(state.calls).toBe(first);
  });

  it('never caches a refusal: bad token, non-member, inactive subscription', async () => {
    await expect(requireViewer(req(), 'co-1')).rejects.toMatchObject({ status: 401 });
    await expect(requireViewer(req('nope'), 'co-1')).rejects.toMatchObject({ status: 401 });
    await expect(requireViewer(req('tok-b'), 'co-1')).rejects.toMatchObject({ status: 403 });
    state.members.set('user-b|co-1', 'viewer');
    await expect(requireViewer(req('tok-b'), 'co-1')).resolves.toMatchObject({ userId: 'user-b' }); // membership granted: allowed at once
    state.members.set('user-a|co-2', 'owner'); state.active = false;
    await expect(requireViewer(req('tok-a'), 'co-2')).rejects.toMatchObject({ status: 402 });
    state.active = true;
    await expect(requireViewer(req('tok-a'), 'co-2')).resolves.toMatchObject({ role: 'owner' });
  });

  it('a cached answer is per token and company, and expires after a minute', async () => {
    vi.useFakeTimers();
    try {
      await requireViewer(req('tok-a'), 'co-1');
      await expect(requireViewer(req('tok-a'), 'co-9')).rejects.toMatchObject({ status: 403 }); // other company: checked
      state.members.delete('user-a|co-1'); // removed from the company
      await expect(requireViewer(req('tok-a'), 'co-1')).resolves.toBeTruthy(); // within the minute
      vi.advanceTimersByTime(61_000);
      await expect(requireViewer(req('tok-a'), 'co-1')).rejects.toMatchObject({ status: 403 });
    } finally { vi.useRealTimers(); }
  });

  it('a map view asks once, however many tiles it needs at the same moment', async () => {
    state.users.set('tok-c', 'user-c'); state.members.set('user-c|co-1', 'viewer');
    await requireViewer(req('tok-c'), 'co-1'); const once = state.calls;
    state.users.set('tok-d', 'user-c'); state.calls = 0;
    await Promise.all(Array.from({ length: 24 }, () => requireViewer(req('tok-d'), 'co-1')));
    expect(state.calls).toBe(once);
  });

  it('somebody checked minutes ago keeps the map while the database is silent, but not for long', async () => {
    vi.useFakeTimers();
    try {
      state.users.set('tok-e', 'user-a');
      await requireViewer(req('tok-e'), 'co-1');
      state.silent = true;
      vi.advanceTimersByTime(5 * 60_000);
      const kept = requireViewer(req('tok-e'), 'co-1');
      await vi.advanceTimersByTimeAsync(3000);
      await expect(kept).resolves.toMatchObject({ userId: 'user-a' });
      let settled = false;
      vi.advanceTimersByTime(20 * 60_000);
      void requireViewer(req('tok-e'), 'co-1').then(() => { settled = true; }, () => { settled = true; });
      await vi.advanceTimersByTimeAsync(3000);
      expect(settled).toBe(false); // too long ago: nothing is shown without a new check
    } finally { vi.useRealTimers(); }
  });

  it('a sign-in service that is down is not a bad session: nobody is signed out for it', async () => {
    state.users.set('tok-f', 'user-a'); state.down = true;
    await expect(requireViewer(req('tok-f'), 'co-1')).rejects.toMatchObject({ status: 503 }); // a 401 makes the browser sign out
    state.down = false;
    await expect(requireViewer(req('tok-f'), 'co-1')).resolves.toMatchObject({ userId: 'user-a' });
  });

  it('asks everything it can at the same time: on a slow database the wait comes twice, not four times', async () => {
    vi.useFakeTimers();
    try {
      state.active = false; state.wait = 10_000; // nobody pays here, so every way to have access is looked up
      let body: unknown = null;
      const res = { setHeader: () => res, status: () => res, json: (b: unknown) => { body = b; return res; }, writableEnded: false };
      void status({ ...req('tok-a'), method: 'GET', query: { companyId: 'co-1', accessOnly: '1' } } as never, res as never);
      await vi.advanceTimersByTimeAsync(20_100); // the session, then all the rest
      expect(body).toEqual({ canManage: false, hasAccess: false, subscription: null });
    } finally { vi.useRealTimers(); }
  });
});
