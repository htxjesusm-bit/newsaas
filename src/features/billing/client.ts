import { authConfigured, supabase } from '@/core/auth/supabase';

export { authConfigured, supabase };


export type { PlanKey } from '@/config/plans';
export type Interval = 'month' | 'year';

export interface PlansResponse { prices: Record<string, { amount: number; currency: string }>; missing: string[]; stripeConfigured: boolean; livemode?: boolean }
export interface Payment { id: string; status: string; amount_cents: number; currency: string; description: string | null; hosted_invoice_url: string | null; invoice_pdf: string | null; occurred_at: string }
export interface TrialInfo { startedAt: string; endsAt: string; status: 'active' | 'expired'; daysLeft: number }
export interface StatusResponse {
  role: string; canManage: boolean; hasAccess: boolean; payments: Payment[];
  /** Why access is granted: a paid subscription, a comped company, or the development-only developer bypass. */
  access?: 'subscription' | 'exempt' | 'trial' | 'developer' | null;
  /** The 7-day free trial (dates set by the database at workspace creation), judged on the server clock. */
  trial?: TrialInfo | null;
  /** Server time when this answer was made, so countdowns do not depend on the browser's clock. */
  serverNow?: string;
  /** Diagnostics: server build and any access-check failure. */
  server?: string; accessCheckError?: string | null;
  subscription: null | { status: string; plan: string | null; interval: string | null; cancelAtPeriodEnd: boolean; currentPeriodEnd: string | null };
}

async function token() {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  return data.session?.access_token;
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown; auth?: boolean }): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body) headers['Content-Type'] = 'application/json';
  if (init?.auth !== false) {
    const t = await token();
    if (t) headers.Authorization = `Bearer ${t}`;
  }
  let res: Response;
  try {
    res = await fetch(path, { method: init?.method ?? 'GET', headers, body: init?.body ? JSON.stringify(init.body) : undefined });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  const text = await res.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON (e.g. local dev without functions) */ }
  if (res.status === 401 && init?.auth !== false) await supabase?.auth.signOut();
  if (!res.ok) throw new Error((json as { error?: string } | null)?.error ?? `Request failed (${res.status}). Billing functions may not be running here.`);
  if (json === null) throw new Error('Billing functions are not available in this environment (they run on Vercel).');
  return json as T;
}

/**
 * POST that answers in JSON lines (application/x-ndjson): `onLine` is called with each line as it arrives. A plain
 * JSON answer (an older server) is passed to `onLine` once, whole. Errors as for api().
 */
export async function apiLines(path: string, body: unknown, onLine: (line: unknown) => void, signal?: AbortSignal): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const t = await token();
  if (t) headers.Authorization = `Bearer ${t}`;
  let res: Response;
  try {
    res = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body), signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('The server took too long to answer.');
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('ndjson') || !res.body) {
    const text = await res.text();
    let json: unknown = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
    if (res.status === 401) await supabase?.auth.signOut();
    if (!res.ok) throw new Error((json as { error?: string } | null)?.error ?? `Request failed (${res.status}).`);
    if (json === null) throw new Error('Map data functions are not available in this environment (they run on Vercel).');
    onLine(json);
    return;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (value) buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (line) onLine(JSON.parse(line));
      }
      if (done) break;
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('The server took too long to answer.');
    throw e;
  }
  if (buf.trim()) onLine(JSON.parse(buf));
}

export const money = (cents: number, currency = 'usd') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase(), maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

export { PLANS as PLAN_COPY } from '@/config/plans';

/** True only when access comes from a real Stripe subscription (not a comped company or developer access). */
export const isPaid = (s: Pick<StatusResponse, 'hasAccess' | 'access'> | null | undefined) =>
  Boolean(s && (s.access === undefined ? s.hasAccess : s.access === 'subscription'));
