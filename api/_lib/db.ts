import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { HttpError } from './stripe.js';
import { ACTIVE_STATUSES } from './plans.js';

let admin: SupabaseClient | null = null;

/** Service-role client: bypasses RLS, so every query must be scoped by company_id in code. Server only. */
export function db(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new HttpError(503, 'Billing database is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).');
  admin ??= createClient(url, key, { auth: { persistSession: false } });
  return admin;
}

export async function authUser(req: VercelRequest) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) throw new HttpError(401, 'Sign in to continue.');
  const { data, error } = await db().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Your session is invalid or expired. Sign in again.');
  return data.user;
}

export type Member = { userId: string; email?: string; companyId: string; role: string };

/** Verifies the caller belongs to the company. Membership is read from the database, never from the request. */
export async function requireMember(req: VercelRequest, companyId: unknown, roles?: string[]): Promise<Member> {
  const user = await authUser(req);
  if (typeof companyId !== 'string' || !companyId) throw new HttpError(400, 'companyId is required.');
  const { data, error } = await db().from('company_members').select('role').eq('user_id', user.id).eq('company_id', companyId).maybeSingle();
  if (error) throw new HttpError(500, 'Could not verify membership.');
  if (!data) throw new HttpError(403, 'You do not belong to this company.');
  if (roles && !roles.includes(data.role)) throw new HttpError(403, 'Only company owners and admins can manage billing.');
  return { userId: user.id, email: user.email, companyId, role: data.role };
}

export const BILLING_ROLES = ['owner', 'admin'];

/** Server-side subscription gate: throws 402 unless the company has an active, trialing or grace-period subscription. */
export async function requireActiveSubscription(companyId: string) {
  const { data, error } = await db().from('subscriptions').select('status, plan, current_period_end').eq('company_id', companyId).maybeSingle();
  if (error) throw new HttpError(500, 'Could not read subscription.');
  if (!data || !(ACTIVE_STATUSES as readonly string[]).includes(data.status)) throw new HttpError(402, 'An active subscription is required.');
  return data;
}

type Handler = (req: VercelRequest, res: VercelResponse) => Promise<unknown>;

export function handler(methods: string[], fn: Handler) {
  return async (req: VercelRequest, res: VercelResponse) => {
    try {
      if (!methods.includes(req.method ?? '')) {
        res.setHeader('Allow', methods.join(', '));
        throw new HttpError(405, 'Method not allowed.');
      }
      res.setHeader('Cache-Control', 'no-store');
      const out = await fn(req, res);
      if (!res.writableEnded) res.status(200).json(out ?? {});
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      res.status(status).json({ error: e instanceof HttpError ? e.message : 'Unexpected server error.' });
    }
  };
}

export function appUrl(req: VercelRequest) {
  const fixed = process.env.APP_URL;
  if (fixed) return fixed.replace(/\/$/, '');
  const host = req.headers['x-forwarded-host'] ?? req.headers.host;
  return `https://${host}`;
}
