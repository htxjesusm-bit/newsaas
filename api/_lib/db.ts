import { createHash } from 'node:crypto';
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
  if (roles && !roles.includes(data.role)) throw new HttpError(403, 'Your role does not allow this action.');
  return { userId: user.id, email: user.email, companyId, role: data.role };
}

export const BILLING_ROLES = ['owner', 'admin'];

export type AccessReason = 'subscription' | 'exempt' | 'trial' | 'developer';

/**
 * Development-only bypass (migration 0003): true when app_config.developer_access_enabled is on and the user is in
 * developer_access. Both live in the database and only the service role can change them. Any error means no bypass.
 */
/** Last developer-check failure in this server instance (shown on the paywall screen to help diagnose). */
export let lastAccessCheckError: string | null = null;

export async function isDeveloper(userId: string | undefined): Promise<boolean> {
  if (!userId) return false;
  lastAccessCheckError = null;
  const [cfg, dev] = await Promise.all([
    db().from('app_config').select('developer_access_enabled').eq('id', true).maybeSingle(),
    db().from('developer_access').select('user_id').eq('user_id', userId).maybeSingle(),
  ]);
  if (cfg.error || dev.error) {
    lastAccessCheckError = (cfg.error?.message ?? dev.error?.message ?? 'unknown error').slice(0, 160);
    console.error('developer access check failed', lastAccessCheckError);
    return false;
  }
  return cfg.data?.developer_access_enabled === true && Boolean(dev.data);
}

/** The free trial as stored for a company (migration 20261214000005), judged against the server clock. */
export interface TrialState { startedAt: string; endsAt: string; status: 'active' | 'expired'; daysLeft: number }
export const DAY_MS = 86_400_000;
export function trialState(startedAt: string | null | undefined, endsAt: string | null | undefined, now = Date.now()): TrialState | null {
  if (!startedAt || !endsAt) return null;
  const end = Date.parse(endsAt);
  if (!Number.isFinite(end)) return null;
  const left = end - now;
  return { startedAt: new Date(startedAt).toISOString(), endsAt: new Date(end).toISOString(), status: left > 0 ? 'active' : 'expired', daysLeft: left > 0 ? Math.ceil(left / DAY_MS) : 0 };
}

/** The company's exemption and trial dates. Before the trial migration is applied the trial columns are missing:
 * then no trial is reported and access works exactly as before. */
async function companyBilling(companyId: string): Promise<{ exempt: boolean; trialStart: string | null; trialEnd: string | null }> {
  const full = await db().from('companies').select('billing_exempt, trial_started_at, trial_ends_at').eq('id', companyId).maybeSingle();
  if (!full.error) return { exempt: Boolean(full.data?.billing_exempt), trialStart: full.data?.trial_started_at ?? null, trialEnd: full.data?.trial_ends_at ?? null };
  const basic = await db().from('companies').select('billing_exempt').eq('id', companyId).maybeSingle();
  return { exempt: Boolean(basic.data?.billing_exempt), trialStart: null, trialEnd: null };
}

/**
 * Who may use the paid application, mirroring the database's company_has_access(): an active, trialing or
 * grace-period subscription, a billing-exempt company, a free trial that has not ended, or (development only) a
 * listed developer.
 */
export async function companyAccess(companyId: string, userId?: string, now = Date.now()) {
  const [{ data: sub, error }, co] = await Promise.all([
    db().from('subscriptions').select('status, plan, current_period_end').eq('company_id', companyId).maybeSingle(),
    companyBilling(companyId),
  ]);
  if (error) throw new HttpError(500, 'Could not read subscription.');
  const trial = trialState(co.trialStart, co.trialEnd, now);
  let reason: AccessReason | null = null;
  if (sub && (ACTIVE_STATUSES as readonly string[]).includes(sub.status)) reason = 'subscription';
  else if (co.exempt) reason = 'exempt';
  else if (trial?.status === 'active') reason = 'trial';
  else if (await isDeveloper(userId)) reason = 'developer';
  console.info('access', JSON.stringify({ company: companyId.slice(0, 8), user: userId?.slice(0, 8), reason }));
  return { hasAccess: reason !== null, reason, trial, subscription: sub as null | { status: string; plan: string | null; current_period_end: string | null } };
}

/**
 * Member + subscription check for read-only map requests (tiles, catalog, coverage), which a map view makes dozens
 * of. The token is verified once, then membership and access are read together, and the answer is kept for 60 s per
 * token and company on this server instance, so the following requests skip the database round trips. A token that
 * fails, a non-member or an inactive subscription is never cached; changes to roles or billing apply within 60 s.
 */
const viewerCache = new Map<string, { m: Member; until: number }>();
const VIEWER_TTL = 60_000;
export async function requireViewer(req: VercelRequest, companyId: unknown): Promise<Member> {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) throw new HttpError(401, 'Sign in to continue.');
  if (typeof companyId !== 'string' || !companyId) throw new HttpError(400, 'companyId is required.');
  const key = `${createHash('sha256').update(token).digest('base64url')}|${companyId}`;
  const hit = viewerCache.get(key);
  if (hit && hit.until > Date.now()) return hit.m;
  const user = await authUser(req);
  const [mem, access] = await Promise.all([
    db().from('company_members').select('role').eq('user_id', user.id).eq('company_id', companyId).maybeSingle(),
    companyAccess(companyId, user.id),
  ]);
  if (mem.error) throw new HttpError(500, 'Could not verify membership.');
  if (!mem.data) throw new HttpError(403, 'You do not belong to this company.');
  if (!access.hasAccess) throw new HttpError(402, 'An active subscription is required.');
  const m: Member = { userId: user.id, email: user.email, companyId, role: mem.data.role };
  if (viewerCache.size > 2000) viewerCache.delete(viewerCache.keys().next().value!);
  viewerCache.set(key, { m, until: Date.now() + VIEWER_TTL });
  return m;
}

/** Server-side subscription gate: throws 402 unless companyAccess() allows the caller. */
export async function requireActiveSubscription(companyId: string, userId?: string) {
  const a = await companyAccess(companyId, userId);
  if (!a.hasAccess) throw new HttpError(402, a.trial?.status === 'expired' ? 'Your free trial has ended. Choose a plan to continue.' : 'An active subscription is required.');
  return { status: a.subscription?.status ?? a.reason, plan: a.subscription?.plan ?? null, current_period_end: a.subscription?.current_period_end ?? null, access: a.reason };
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

/**
 * Base URL for redirects in emails and Stripe. Uses APP_URL; in production it is required so a forged
 * Host header can never steer a redirect. Preview deployments fall back to Vercel's own deployment URL.
 */
export function appUrl(_req: VercelRequest) {
  const fixed = process.env.APP_URL;
  if (fixed) return fixed.replace(/\/$/, '');
  if (process.env.VERCEL_ENV === 'production') throw new HttpError(503, 'APP_URL is not configured.');
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return 'http://localhost:5173';
}

const hits = new Map<string, number[]>();
/**
 * Best-effort per-instance limiter (serverless instances do not share memory). Production should also
 * enable a Vercel WAF rate-limit rule on /api/* (see docs/DEPLOYMENT.md).
 */
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) throw new HttpError(429, 'Too many requests. Please wait and try again.');
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
}
