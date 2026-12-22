import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  PERSIST_SECONDS, REFRESH_PLACEHOLDER, clearCookieHeader, decodeValue, encodeValue, extractRefreshToken, readCookie, setCookieHeader,
} from '../_lib/authCookie.js';
import session from './session.js';

describe('refresh-token cookie helpers', () => {
  it('builds a persistent HttpOnly, Secure, SameSite=Strict cookie scoped to /api/auth', () => {
    const c = setCookieHeader('rt-1', true, true);
    expect(c).toContain('ractify_rt=1.rt-1');
    expect(c).toContain('HttpOnly'); expect(c).toContain('Secure'); expect(c).toContain('SameSite=Strict');
    expect(c).toContain('Path=/api/auth'); expect(c).toContain(`Max-Age=${PERSIST_SECONDS}`);
  });
  it('makes a browser-session cookie when "Keep me signed in" is off', () => {
    const c = setCookieHeader('rt-1', false, true);
    expect(c).toContain('ractify_rt=0.rt-1');
    expect(c).not.toContain('Max-Age');
  });
  it('clears the cookie', () => expect(clearCookieHeader(true)).toContain('Max-Age=0'));
  it('round-trips the value and rejects junk', () => {
    expect(decodeValue(encodeValue('abc', true))).toEqual({ token: 'abc', persist: true });
    expect(decodeValue(encodeValue('abc', false))).toEqual({ token: 'abc', persist: false });
    for (const bad of [null, '', 'x', '2.abc', '1.', 'abc']) expect(decodeValue(bad)).toBeNull();
  });
  it('reads the cookie from a header with others', () => {
    expect(readCookie('a=1; ractify_rt=1.tok%3D; b=2')).toBe('1.tok=');
    expect(readCookie('a=1')).toBeNull();
    expect(readCookie(undefined)).toBeNull();
  });
  it('takes the refresh token out of top-level and nested sessions', () => {
    expect(extractRefreshToken({ access_token: 'a', refresh_token: 'r' })).toEqual({ body: { access_token: 'a', refresh_token: REFRESH_PLACEHOLDER }, token: 'r' });
    expect(extractRefreshToken({ user: {}, session: { refresh_token: 'r' } })).toEqual({ body: { user: {}, session: { refresh_token: REFRESH_PLACEHOLDER } }, token: 'r' });
    expect(extractRefreshToken({ id: 'user' }).token).toBeNull();
  });
});

function call(opts: { query: Record<string, string>; body?: unknown; headers?: Record<string, string>; method?: string }) {
  const out = { status: 0, headers: {} as Record<string, unknown>, body: undefined as unknown };
  const res = {
    setHeader: (k: string, v: unknown) => { out.headers[k.toLowerCase()] = v; return res; },
    status: (s: number) => { out.status = s; return res; },
    json: (b: unknown) => { out.body = b; return res; },
    send: (b: string) => { out.body = JSON.parse(b); return res; },
    end: () => res,
  };
  const req = {
    method: opts.method ?? 'POST', query: opts.query, body: opts.body,
    headers: { host: 'ractify.vercel.app', 'x-ractify-auth': '1', apikey: 'anon', ...opts.headers },
  };
  return session(req as unknown as VercelRequest, res as unknown as VercelResponse).then(() => out);
}

describe('/api/auth/session', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  const upstream = (status: number, body: unknown) => {
    const f = vi.fn(async (_url: string, _init?: RequestInit) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', f);
    vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
    return f;
  };

  it('rejects calls without the same-origin header or from another origin', async () => {
    expect((await call({ query: { op: 'token' }, headers: { 'x-ractify-auth': '' } })).status).toBe(403);
    expect((await call({ query: { op: 'token' }, headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await call({ query: { op: 'token' }, method: 'GET' })).status).toBe(405);
    expect((await call({ query: { op: 'admin' } })).status).toBe(404);
  });

  it('sign-in: sets the cookie and returns only the placeholder', async () => {
    const f = upstream(200, { access_token: 'at', refresh_token: 'rt-secret', expires_at: 1 });
    const r = await call({ query: { op: 'token', grant_type: 'password' }, body: { email: 'a@b.co', password: 'pw' }, headers: { 'x-ractify-remember': '1' } });
    expect(f.mock.calls[0][0]).toBe('https://proj.supabase.co/auth/v1/token?grant_type=password');
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toContain('rt-secret');
    expect((r.body as { refresh_token: string }).refresh_token).toBe(REFRESH_PLACEHOLDER);
    expect(String(r.headers['set-cookie'])).toContain('ractify_rt=1.rt-secret');
    expect(String(r.headers['set-cookie'])).toContain('Max-Age=');
  });

  it('refresh: swaps the placeholder for the cookie and keeps the original choice', async () => {
    const f = upstream(200, { access_token: 'at2', refresh_token: 'rt-2' });
    const r = await call({
      query: { op: 'token', grant_type: 'refresh_token' }, body: { refresh_token: REFRESH_PLACEHOLDER },
      headers: { cookie: 'ractify_rt=0.rt-1', 'x-ractify-remember': '1' },
    });
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ refresh_token: 'rt-1' });
    expect(String(r.headers['set-cookie'])).toContain('ractify_rt=0.rt-2');
    expect(String(r.headers['set-cookie'])).not.toContain('Max-Age');
  });

  it('refresh without a cookie: a clean 400 so the browser signs out', async () => {
    const f = upstream(200, {});
    const r = await call({ query: { op: 'token', grant_type: 'refresh_token' }, body: { refresh_token: REFRESH_PLACEHOLDER } });
    expect(f).not.toHaveBeenCalled();
    expect(r.status).toBe(400);
    expect((r.body as { error_code: string }).error_code).toBe('refresh_token_not_found');
  });

  it('revoked refresh token: drops the cookie; rate limiting keeps it', async () => {
    upstream(400, { error_code: 'refresh_token_already_used' });
    const r = await call({ query: { op: 'token', grant_type: 'refresh_token' }, body: { refresh_token: REFRESH_PLACEHOLDER }, headers: { cookie: 'ractify_rt=1.old' } });
    expect(String(r.headers['set-cookie'])).toContain('Max-Age=0');
    upstream(429, { error_code: 'over_request_rate_limit' });
    const r2 = await call({ query: { op: 'token', grant_type: 'refresh_token' }, body: { refresh_token: REFRESH_PLACEHOLDER }, headers: { cookie: 'ractify_rt=1.old' } });
    expect(r2.headers['set-cookie']).toBeUndefined();
  });

  it('refresh that runs into another one still being saved, or a rate limit: told as an outage, so the browser keeps the session', async () => {
    for (const [status, error_code] of [[409, 'conflict'], [429, 'over_request_rate_limit']] as const) {
      upstream(status, { error_code });
      const r = await call({ query: { op: 'token', grant_type: 'refresh_token' }, body: { refresh_token: REFRESH_PLACEHOLDER }, headers: { cookie: 'ractify_rt=1.old' } });
      expect(r.status).toBe(503);
      expect(r.headers['set-cookie']).toBeUndefined();
    }
    upstream(429, { error_code: 'over_request_rate_limit' }); // signing in with a password still hears about too many attempts
    expect((await call({ query: { op: 'token', grant_type: 'password' }, body: {} })).status).toBe(429);
  });

  it('logout: forwards to Supabase and always clears the cookie', async () => {
    const f = upstream(204, undefined);
    const r = await call({ query: { op: 'logout', scope: 'global' }, headers: { authorization: 'Bearer at', cookie: 'ractify_rt=1.rt' } });
    expect(f.mock.calls[0][0]).toBe('https://proj.supabase.co/auth/v1/logout?scope=global');
    expect((f.mock.calls[0][1]?.headers as Record<string, string>).authorization).toBe('Bearer at');
    expect(r.status).toBe(204);
    expect(String(r.headers['set-cookie'])).toContain('Max-Age=0');
  });

  it('signing out here does not wait for a slow service: the cookie is gone within 5 s', async () => {
    vi.useFakeTimers();
    try {
      vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
      vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => new Promise((_, no) => init?.signal?.addEventListener('abort', () => no(init.signal!.reason))));
      let r: Awaited<ReturnType<typeof call>> | undefined;
      void call({ query: { op: 'logout', scope: 'local' }, headers: { authorization: 'Bearer at', cookie: 'ractify_rt=1.rt' } }).then((x) => { r = x; });
      await vi.advanceTimersByTimeAsync(5100);
      expect(r?.status).toBe(502);
      expect(String(r?.headers['set-cookie'])).toContain('Max-Age=0');
    } finally { vi.useRealTimers(); }
  });

  it('signing out everywhere that failed ended nothing: the cookie stays, so it can be tried again', async () => {
    for (const status of [504, 429]) {
      upstream(status, { msg: 'x' });
      const r = await call({ query: { op: 'logout', scope: 'global' }, headers: { authorization: 'Bearer at', cookie: 'ractify_rt=1.rt' } });
      expect(r.status).toBe(status);
      expect(r.headers['set-cookie']).toBeUndefined();
    }
    upstream(504, { msg: 'x' }); // here only: signed out whatever the service says
    expect(String((await call({ query: { op: 'logout', scope: 'local' }, headers: { cookie: 'ractify_rt=1.rt' } })).headers['set-cookie'])).toContain('Max-Age=0');
  });
});
