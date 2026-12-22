import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Browser Supabase client (public anon key only; row-level security protects data).
 *
 * "Keep me signed in" (default on): the session survives closing the browser and restarting the computer, and the
 * access token is refreshed automatically before it expires. Unticked, it ends when the browser closes.
 *
 * The long-lived refresh token never touches browser storage. Supabase Auth calls that return a session go through
 * /api/auth/session (same origin), which keeps the refresh token in an HttpOnly, Secure, SameSite=Strict cookie and
 * gives the browser only REFRESH_PLACEHOLDER. Storage holds the short-lived access token and the user profile.
 * No password is ever stored by this app: Supabase stores only a salted hash server-side.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const authConfigured = Boolean(url && anon);

/** Must match REFRESH_PLACEHOLDER in api/_lib/authCookie.ts. */
export const REFRESH_PLACEHOLDER = 'httponly-cookie';
/** Off only for plain `vite` development without the /api functions (set VITE_AUTH_COOKIE=off). */
export const cookieMode = import.meta.env.VITE_AUTH_COOKIE !== 'off';
const PROXY = '/api/auth/session';
const PROXIED_OPS = new Set(['token', 'verify', 'signup', 'logout']);

const REMEMBER_KEY = 'app.remember';
export const setRemember = (v: boolean) => localStorage.setItem(REMEMBER_KEY, v ? '1' : '0');
export const remembered = () => localStorage.getItem(REMEMBER_KEY) !== '0';

/** Replaces any real refresh token in a stored session with the placeholder (the cookie holds the real one). */
export function stripRefreshToken(value: string): string {
  if (!cookieMode || !value.includes('refresh_token')) return value;
  try {
    const o = JSON.parse(value) as Record<string, unknown>;
    if (o && typeof o === 'object' && typeof o.refresh_token === 'string' && o.refresh_token !== REFRESH_PLACEHOLDER) {
      return JSON.stringify({ ...o, refresh_token: REFRESH_PLACEHOLDER });
    }
  } catch { /* not a session */ }
  return value;
}

const storage = {
  getItem: (k: string) => localStorage.getItem(k) ?? sessionStorage.getItem(k),
  setItem: (k: string, v: string) => {
    const [use, other] = remembered() ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
    use.setItem(k, stripRefreshToken(v)); other.removeItem(k);
  },
  removeItem: (k: string) => { localStorage.removeItem(k); sessionStorage.removeItem(k); },
};

const proxyHeaders = (init?: HeadersInit) => {
  const h = new Headers(init);
  h.set('x-ractify-auth', '1');
  h.set('x-ractify-remember', remembered() ? '1' : '0');
  return h;
};

/** Sends Supabase Auth calls that create, refresh or end a session through the same-origin cookie endpoint. */
export function authProxyUrl(href: string): string | null {
  if (!cookieMode || !url || !href.startsWith(`${url.replace(/\/$/, '')}/auth/v1/`)) return null;
  const u = new URL(href);
  const op = u.pathname.split('/').pop() ?? '';
  if (!PROXIED_OPS.has(op)) return null;
  const q = new URLSearchParams(u.search);
  q.set('op', op);
  return `${PROXY}?${q.toString()}`;
}

/**
 * How long opening the app waits for one answer. Without a limit, a busy database kept the loading screen up for good.
 * It ends in an AbortError, which the Supabase clients report at once instead of asking three more times.
 */
export const ANSWER_LIMIT = 30_000;
export function answerLimit(ms = ANSWER_LIMIT): AbortSignal {
  const c = new AbortController();
  setTimeout(() => c.abort(new DOMException('The server took too long to answer (timeout).', 'AbortError')), ms);
  return c.signal;
}
/** Reads, and renewing the session. Changes are left alone: the outbox retries them, and uploads can take long. */
const isLimited = (href: string, method: string) =>
  (/\/(rest|auth)\/v1\//.test(href) && /^(GET|HEAD)$/i.test(method)) || href.includes('grant_type=refresh_token');

const authFetch: typeof fetch = (input, init) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const proxied = authProxyUrl(href);
  if (href.includes('/auth/v1/token?') && new URL(href).searchParams.get('grant_type') === 'password') {
    const deadline = AbortSignal.timeout(80_000);
    const signal = init?.signal;
    init = { ...init, signal: signal && AbortSignal.any ? AbortSignal.any([signal, deadline]) : deadline };
  }
  if (isLimited(href, init?.method ?? 'GET')) {
    const signal = init?.signal;
    init = { ...init, signal: signal && AbortSignal.any ? AbortSignal.any([signal, answerLimit()]) : answerLimit() };
  }
  if (!proxied) return fetch(input, init);
  return fetch(proxied, { ...init, headers: proxyHeaders(init?.headers), credentials: 'same-origin' });
};

/** True when this browser holds a saved session (used to tell "your session ended" apart from never signed in). */
export const hasStoredSession = () =>
  typeof window !== 'undefined' && [localStorage, sessionStorage].some((st) => Object.keys(st).some((k) => /^sb-.*-auth-token$/.test(k)));

/** Removes the refresh-token cookie even when Supabase could not be told (offline, token already gone). */
export async function clearAuthCookie() {
  if (!cookieMode) return;
  try { await fetch(`${PROXY}?op=clear`, { method: 'POST', headers: proxyHeaders(), credentials: 'same-origin' }); } catch { /* offline */ }
}

/**
 * Links created by the server (team invitations) and Supabase's default email templates can return tokens in the
 * URL hash (#access_token=...&refresh_token=...&type=invite). The PKCE client rejects that format, so take those
 * tokens out of the URL before the client starts, then hand them to it explicitly.
 */
function takeHashSession(): { access_token: string; refresh_token: string; type: string } | null {
  if (typeof window === 'undefined' || !window.location.hash.includes('access_token=')) return null;
  const h = new URLSearchParams(window.location.hash.slice(1));
  const access_token = h.get('access_token'), refresh_token = h.get('refresh_token');
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return access_token && refresh_token ? { access_token, refresh_token, type: h.get('type') ?? '' } : null;
}

/** Error returned by an email link (expired, already used, …), from the query string or hash. Read once at startup. */
export const linkError: string | null = (() => {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search), h = new URLSearchParams(window.location.hash.slice(1));
  const d = q.get('error_description') ?? h.get('error_description');
  return d ? d.replace(/\+/g, ' ') : null;
})();

const hashSession = authConfigured ? takeHashSession() : null;

export const supabase: SupabaseClient | null = authConfigured
  ? createClient(url as string, anon as string, {
    auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
    global: { fetch: authFetch },
  })
  : null;

if (supabase && hashSession) {
  // Exchanging the link's refresh token (rather than setSession) sends it through the cookie endpoint.
  void (cookieMode
    ? supabase.auth.refreshSession({ refresh_token: hashSession.refresh_token })
    : supabase.auth.setSession({ access_token: hashSession.access_token, refresh_token: hashSession.refresh_token }));
} else if (supabase && cookieMode) {
  // One-time move for sessions saved before the cookie existed: trade the stored refresh token for the cookie.
  const key = Object.keys(localStorage).concat(Object.keys(sessionStorage)).find((k) => /^sb-.*-auth-token$/.test(k));
  const raw = key ? storage.getItem(key) : null;
  try {
    const legacy = raw ? (JSON.parse(raw) as { refresh_token?: string }).refresh_token : undefined;
    if (legacy && legacy !== REFRESH_PLACEHOLDER) void supabase.auth.refreshSession({ refresh_token: legacy });
  } catch { /* ignore */ }
}

export const sb = (): SupabaseClient => {
  if (!supabase) throw new Error('Authentication is not configured.');
  return supabase;
};
