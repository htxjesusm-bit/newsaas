/**
 * Refresh-token cookie for "Keep me signed in".
 *
 * Supabase normally leaves the long-lived refresh token in localStorage, where any injected script could read it.
 * Instead, every Supabase Auth call that returns a session passes through /api/auth/session. The server puts the
 * refresh token in an HttpOnly, Secure, SameSite=Strict cookie scoped to /api/auth, and hands the browser only a
 * placeholder (REFRESH_PLACEHOLDER). When the browser refreshes, the server swaps the placeholder back for the cookie.
 * The short-lived access token (about an hour) stays with the browser, as Supabase's data APIs and RLS need it.
 */

/** Must match REFRESH_PLACEHOLDER in src/core/auth/supabase.ts. */
export const REFRESH_PLACEHOLDER = 'httponly-cookie';
export const COOKIE_NAME = 'ractify_rt';
export const COOKIE_PATH = '/api/auth';
/** "Keep me signed in": the cookie lives this long and is renewed on every refresh (Chrome caps cookies at 400 days). */
export const PERSIST_SECONDS = 180 * 24 * 60 * 60;

/** Supabase Auth endpoints (under /auth/v1/) whose responses can carry a session, plus logout. */
export const PROXIED_OPS = ['token', 'verify', 'signup', 'logout'] as const;
export type ProxiedOp = (typeof PROXIED_OPS)[number];
export const isProxiedOp = (op: unknown): op is ProxiedOp => typeof op === 'string' && (PROXIED_OPS as readonly string[]).includes(op);

export function readCookie(header: string | undefined, name = COOKIE_NAME): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      const v = part.slice(i + 1).trim();
      try { return decodeURIComponent(v) || null; } catch { return null; }
    }
  }
  return null;
}

/** The cookie value is "<1|0>.<refresh token>": the flag remembers whether the user chose to stay signed in. */
export function encodeValue(token: string, persist: boolean) { return `${persist ? '1' : '0'}.${token}`; }
export function decodeValue(v: string | null): { token: string; persist: boolean } | null {
  if (!v || v.length < 3 || v[1] !== '.' || (v[0] !== '0' && v[0] !== '1')) return null;
  const token = v.slice(2);
  return token ? { token, persist: v[0] === '1' } : null;
}

export function setCookieHeader(token: string, persist: boolean, secure: boolean): string {
  const parts = [`${COOKIE_NAME}=${encodeURIComponent(encodeValue(token, persist))}`, `Path=${COOKIE_PATH}`, 'HttpOnly', 'SameSite=Strict'];
  if (secure) parts.push('Secure');
  // Without Max-Age it is a session cookie: it ends when the browser closes ("Keep me signed in" unticked).
  if (persist) parts.push(`Max-Age=${PERSIST_SECONDS}`);
  return parts.join('; ');
}

export function clearCookieHeader(secure: boolean): string {
  return [`${COOKIE_NAME}=`, `Path=${COOKIE_PATH}`, 'HttpOnly', 'SameSite=Strict', ...(secure ? ['Secure'] : []), 'Max-Age=0'].join('; ');
}

/**
 * Takes the refresh token out of a Supabase Auth response body. Sessions arrive at the top level
 * (token, verify, signup with confirmations off) or, from some endpoints, under `session`.
 */
export function extractRefreshToken(body: unknown): { body: unknown; token: string | null } {
  if (!body || typeof body !== 'object') return { body, token: null };
  const b = { ...(body as Record<string, unknown>) };
  if (typeof b.refresh_token === 'string' && b.refresh_token && b.refresh_token !== REFRESH_PLACEHOLDER) {
    const token = b.refresh_token;
    b.refresh_token = REFRESH_PLACEHOLDER;
    return { body: b, token };
  }
  const s = b.session;
  if (s && typeof s === 'object' && typeof (s as Record<string, unknown>).refresh_token === 'string') {
    const token = (s as Record<string, unknown>).refresh_token as string;
    if (token && token !== REFRESH_PLACEHOLDER) {
      b.session = { ...(s as Record<string, unknown>), refresh_token: REFRESH_PLACEHOLDER };
      return { body: b, token };
    }
  }
  return { body: b, token: null };
}
