import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Browser Supabase client (public anon key only; row-level security protects data).
 * "Remember me" decides where the session lives: localStorage (persists) or sessionStorage (ends with the tab).
 * No password is ever stored by this app: Supabase stores only a salted hash server-side.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const authConfigured = Boolean(url && anon);

const REMEMBER_KEY = 'fiberops.remember';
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

export const supabase: SupabaseClient | null = authConfigured
  ? createClient(url as string, anon as string, { auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } })
  : null;

export const sb = (): SupabaseClient => {
  if (!supabase) throw new Error('Authentication is not configured.');
  return supabase;
};
