import { authConfigured, supabase } from '@/core/auth/supabase';

export { authConfigured, supabase };


export type PlanKey = 'starter' | 'professional' | 'enterprise';
export type Interval = 'month' | 'year';

export interface PlansResponse { prices: Record<string, { amount: number; currency: string }>; missing: string[]; stripeConfigured: boolean }
export interface Payment { id: string; status: string; amount_cents: number; currency: string; description: string | null; hosted_invoice_url: string | null; invoice_pdf: string | null; occurred_at: string }
export interface StatusResponse {
  role: string; canManage: boolean; hasAccess: boolean; payments: Payment[];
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

export const money = (cents: number, currency = 'usd') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase(), maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

/** Marketing copy only. Edit freely: plan limits are NOT enforced by this list. Prices always come from Stripe. */
export const PLAN_COPY: { key: PlanKey; name: string; blurb: string; features: string[] }[] = [
  { key: 'starter', name: 'Starter', blurb: 'For small crews getting organized.', features: ['Company dashboard', 'Projects & planning', 'Mapping workspace', 'Fiber records'] },
  { key: 'professional', name: 'Professional', blurb: 'For growing contractors running multiple crews.', features: ['Everything in Starter', 'Field operations & daily reports', 'Workforce & resources', 'Role-based permissions'] },
  { key: 'enterprise', name: 'Enterprise', blurb: 'For multi-division operations.', features: ['Everything in Professional', 'Multiple company workspaces', 'Priority onboarding'] },
];
