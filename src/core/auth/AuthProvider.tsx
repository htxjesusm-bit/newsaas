import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isAuthRetryableFetchError, type Session, type User as SbUser } from '@supabase/supabase-js';
import { authConfigured, clearAuthCookie, hasStoredSession, setRemember, supabase } from './supabase';
import { clearLocalCompanyData } from '@/core/data/sync';

/** `unavailable`: there is a saved session, but the sign-in service did not answer, so it could not be renewed. */
type Status = 'local' | 'loading' | 'signed_out' | 'signed_in' | 'unavailable';

interface AuthValue {
  status: Status;
  user: SbUser | null;
  session: Session | null;
  verified: boolean;
  /** Set when a session ended without the user pressing Sign out (expired or revoked). */
  expired: boolean;
  /** Returns what went wrong when signing out everywhere got no answer: then nobody is signed out and nothing is cleared. */
  signOut: (scope?: 'local' | 'global') => Promise<string | null>;
  signIn: (email: string, password: string, remember: boolean) => Promise<string | null>;
}

const Ctx = createContext<AuthValue | null>(null);
export const useAuth = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>');
  return v;
};

export function friendlyAuthError(message: string, code?: string): string {
  const m = message.toLowerCase();
  if (code === 'email_not_confirmed' || m.includes('not confirmed')) return 'Please verify your email first. Check your inbox, or resend the verification email.';
  if (m.includes('invalid login') || code === 'invalid_credentials') return 'Incorrect email or password.';
  if (m.includes('rate limit') || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') return 'Too many attempts. Wait a few minutes and try again.';
  if (m.includes('same password')) return 'Choose a password different from your current one.';
  if (m.includes('timeout') || m.includes('timed out') || m.includes('aborted')) return 'Sign-in timed out. Please try again.';
  if (m.includes('fetch') || m.includes('network')) return 'Could not reach the server. Check your connection and try again.';
  return 'Something went wrong. Please try again.';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<Status>(authConfigured ? 'loading' : 'local');
  const [expired, setExpired] = useState(false);
  const manual = useRef(false);
  // A saved session that fails to restore (revoked elsewhere, password changed) counts as "ended", not "never signed in".
  const had = useRef(authConfigured && hasStoredSession());

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data, error }) => {
      // Not answered is not signed out: the session is kept, and it is renewed as soon as the service answers.
      if (!data.session && error && isAuthRetryableFetchError(error) && hasStoredSession()) { setStatus('unavailable'); return; }
      if (data.session) had.current = true;
      else if (had.current) { setExpired(true); had.current = false; }
      setSession(data.session);
      setStatus(data.session ? 'signed_in' : 'signed_out');
    }).catch(() => setStatus(hasStoredSession() ? 'unavailable' : 'signed_out'));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'INITIAL_SESSION') return; // answered by getSession above, which also says why there is none
      setSession(s);
      setStatus(s ? 'signed_in' : 'signed_out');
      if (s) { had.current = true; setExpired(false); }
      if (event === 'SIGNED_OUT') {
        if (had.current && !manual.current) setExpired(true);
        had.current = false; manual.current = false;
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const signOut = useCallback(async (scope: 'local' | 'global' = 'local') => {
    manual.current = true;
    // Supabase revokes the session server-side ('global' revokes every device); the cookie endpoint drops the
    // refresh-token cookie. Clearing again covers the offline case, where Supabase could not be reached.
    const { error } = (await supabase?.auth.signOut({ scope })) ?? {};
    if (error && scope === 'global') { manual.current = false; return 'The sign-in service did not answer, so nobody was signed out. Please try again in a minute.'; }
    await clearAuthCookie();
    sessionStorage.clear();
    clearLocalCompanyData(); // shared devices: no company data left behind after sign-out
    manual.current = false;
    setExpired(false);
    return null;
  }, []);

  const signIn = useCallback(async (email: string, password: string, remember: boolean) => {
    if (!supabase) return 'Authentication is not configured.';
    setRemember(remember);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error && (error.status ?? 0) >= 500) return 'The sign-in service is temporarily unavailable. Please try again in a few minutes.';
    return error ? friendlyAuthError(error.message, error.code) : null;
  }, []);

  const value = useMemo<AuthValue>(() => ({
    status, session, user: session?.user ?? null,
    verified: Boolean(session?.user?.email_confirmed_at),
    expired, signOut, signIn,
  }), [status, session, expired, signOut, signIn]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const VISITOR: AuthValue = { status: 'signed_out', user: null, session: null, verified: false, expired: false, signOut: async () => null, signIn: async () => null };
/** Everyone is a signed-out visitor here: for the public pages written as plain HTML at build time (src/prerender.tsx). */
export const VisitorAuth = ({ children }: { children: ReactNode }) => <Ctx.Provider value={VISITOR}>{children}</Ctx.Provider>;
