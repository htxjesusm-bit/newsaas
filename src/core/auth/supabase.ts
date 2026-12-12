import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Browser Supabase client (public anon key only; row-level security protects data).
 * "Remember me" decides where the session lives: localStorage (persists) or sessionStorage (ends with the tab).
 * No password is ever stored by this app: Supabase stores only a salted hash server-side.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const authConfigured = Boolean(url && anon);

const REMEMBER_KEY = 'app.remember';
export const setRemember = (v: boolean) => localStorage.setItem(REMEMBER_KEY, v ? '1' : '0');
const remembered = () => localStorage.getItem(REMEMBER_KEY) !== '0';

const storage = {
  getItem: (k: string) => localStorage.getItem(k) ?? sessionStorage.getItem(k),
  setItem: (k: string, v: string) => {
    const [use, other] = remembered() ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
    use.setItem(k, v); other.removeItem(k);
  },
  removeItem: (k: string) => { localStorage.removeItem(k); sessionStorage.removeItem(k); },
};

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
  ? createClient(url as string, anon as string, { auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } })
  : null;

if (supabase && hashSession) {
  void supabase.auth.setSession({ access_token: hashSession.access_token, refresh_token: hashSession.refresh_token });
}

export const sb = (): SupabaseClient => {
  if (!supabase) throw new Error('Authentication is not configured.');
  return supabase;
};
