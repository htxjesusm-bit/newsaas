import { answerLimit, authConfigured, supabase } from '@/core/auth/supabase';

export { authConfigured, supabase };


export type { PlanKey } from '@/config/plans';
export type Interval = 'month' | 'year';

export interface PlansResponse { prices: Record<string, { amount: number; currency: string }>; missing: string[]; stripeConfigured: boolean; livemode?: boolean }
export interface Payment { id: string; status: string; amount_cents: number; currency: string; description: string | null; hosted_invoice_url: string | null; invoice_pdf: string | null; occurred_at: string }
export interface StatusResponse {
  role: string; canManage: boolean; hasAccess: boolean; payments: Payment[];
  /** Why access is granted: a paid subscription, a comped company, or the development-only developer bypass. */
  access?: 'subscription' | 'exempt' | 'developer' | null;
  subscription: null | { status: string; plan: string | null; interval: string | null; cancelAtPeriodEnd: boolean; currentPeriodEnd: string | null };
}

async function token() {
  const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
  return data.session?.access_token;
}

/**
 * The server says this session is over. It ends in this browser at once and only here: ending it "everywhere" (the default)
 * waits for the sign-in service first, which on a slow day kept the loading screen up, and signs out the person's other devices.
 */
const endSession = async () => { await supabase?.auth.signOut({ scope: 'local' }); };

export async function api<T>(path: string, init?: { method?: string; body?: unknown; auth?: boolean }): Promise<T> {
  const headers: Record<string, string> = {};
  if (init?.body) headers['Content-Type'] = 'application/json';
  if (init?.auth !== false) {
    const t = await token();
    if (t) headers.Authorization = `Bearer ${t}`;
  }
  let res: Response;
  try {
    res = await fetch(path, { method: init?.method ?? 'GET', headers, body: init?.body ? JSON.stringify(init.body) : undefined, ...(!init?.method || init.method === 'GET' ? { signal: answerLimit() } : {}) });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  const text = await res.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON (e.g. local dev without functions) */ }
  if (res.status === 401 && init?.auth !== false) await endSession();
  if (!res.ok) throw new Error((json as { error?: string } | null)?.error ?? `Request failed (${res.status}). Please try again.`);
  if (json === null) throw new Error('Billing is temporarily unavailable. Please try again.');
  return json as T;
}

/**
 * The subscription check. It is asked while the company's records still load (`primeAccess`), and the screen that needs
 * it (`takeAccess`) shares that question, so opening the app does not wait for one after the other. An answer is shared
 * only while it is on its way and for a moment after: later checks (a payment just made, a retry) always ask again.
 */
const SHARED_FOR = 2000;
/** A "yes" that came before the rest of the app is kept until the map opens. A "no" is not: a payment may change it at any moment. */
const KEPT_FOR = 45_000;
interface Asked { companyId: string; answer: Promise<StatusResponse>; until: number }
let asking: Asked | null = null;
supabase?.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') asking = null; }); // never for whoever signs in next
function ask(companyId: string): Asked {
  if (asking?.companyId === companyId && Date.now() < asking.until) return asking;
  const answer = api<StatusResponse>(`/api/billing/status?companyId=${encodeURIComponent(companyId)}&accessOnly=1`);
  const mine: Asked = { companyId, answer, until: Infinity };
  answer.then((a) => { mine.until = Date.now() + (a.hasAccess ? KEPT_FOR : SHARED_FOR); }, () => { if (asking === mine) asking = null; });
  asking = mine;
  return mine;
}
export function takeAccess(companyId: string): Promise<StatusResponse> {
  const mine = ask(companyId);
  mine.answer.then(() => { mine.until = Math.min(mine.until, Date.now() + SHARED_FOR); }, () => {});
  return mine.answer;
}
/** Asks ahead of time; a failure is reported by the screen that needs the answer. */
export const primeAccess = (companyId: string) => { ask(companyId).answer.catch(() => {}); };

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
    if (res.status === 401) await endSession();
    if (!res.ok) throw new Error((json as { error?: string } | null)?.error ?? `Request failed (${res.status}).`);
    if (json === null) throw new Error('Map data is temporarily unavailable. Please try again.');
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
  Boolean(s?.hasAccess && s.access === 'subscription');
