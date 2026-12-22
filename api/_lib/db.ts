import { createHash } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { HttpError } from './stripe.js';
import { ACTIVE_STATUSES } from './plans.js';
import { answerWithin } from './dbLimit.js';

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
  // A 401 signs the browser out, so only the sign-in service saying "no" may cause one: not an outage, an unreadable answer or a rate limit.
  if (error && (error.name === 'AuthRetryableFetchError' || error.name === 'AuthUnknownError' || error.status === 429)) throw new HttpError(503, 'Could not check your session. Please try again in a minute.');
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

export type AccessReason = 'subscription' | 'exempt' | 'developer';

/**
 * Development-only bypass (migration 0003): true when app_config.developer_access_enabled is on and the user is in
 * developer_access. Both live in the database and only the service role can change them. Tables that are not there mean
 * no bypass; a check that could not be made is an error (never access, and never "you have not paid" either).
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
    if (/does not exist|schema cache/i.test(lastAccessCheckError)) return false;
    throw new HttpError(503, 'Unable to verify billing. Please try again.');
  }
  return cfg.data?.developer_access_enabled === true && Boolean(dev.data);
}

// Only server-managed billing rows can authorize a workspace. Legacy agreements must have an end date.
export async function companyAccess(companyId: string, userId?: string, now = Date.now()) {
  const developer = isDeveloper(userId); // asked at the same time, used only when nothing else grants access
  developer.catch(() => {});
  const [{ data: sub, error }, co] = await Promise.all([
    db().from('subscriptions').select('status, plan, current_period_end').eq('company_id', companyId).maybeSingle(),
    db().from('companies').select('billing_exempt').eq('id', companyId).maybeSingle(),
  ]);
  if (error) throw new HttpError(500, 'Could not read subscription.');
  if (co.error) throw new HttpError(503, 'Unable to verify billing. Please try again.');
  let reason: AccessReason | null = null;
  const validUntil = sub?.current_period_end ? Date.parse(sub.current_period_end) : sub?.status === 'active' ? Infinity : 0;
  if (sub && validUntil > now && (ACTIVE_STATUSES as readonly string[]).includes(sub.status)) reason = 'subscription';
  else if (co.data?.billing_exempt === true) reason = 'exempt';
  else if (await developer) reason = 'developer';
  console.info('access', JSON.stringify({ company: companyId.slice(0, 8), user: userId?.slice(0, 8), reason }));
  return { hasAccess: reason !== null, reason, validUntil, subscription: sub as null | { status: string; plan: string | null; current_period_end: string | null } };
}

/**
 * Who is asking, and what their company may use. Once the session is verified, membership and access are read at the same
 * time: asked one after the other on a slow database, a single check took more than two minutes (2026-12-22).
 */
export async function memberAccess(req: VercelRequest, companyId: unknown) {
  const user = await authUser(req);
  if (typeof companyId !== 'string' || !companyId) throw new HttpError(400, 'companyId is required.');
  const [mem, access] = await Promise.all([
    db().from('company_members').select('role').eq('user_id', user.id).eq('company_id', companyId).maybeSingle(),
    companyAccess(companyId, user.id),
  ]);
  if (mem.error) throw new HttpError(500, 'Could not verify membership.');
  if (!mem.data) throw new HttpError(403, 'You do not belong to this company.');
  const m: Member = { userId: user.id, email: user.email, companyId, role: mem.data.role };
  return { m, access };
}

/**
 * Member + subscription check for read-only map requests (tiles, catalog, coverage), which a map view makes dozens
 * of. Requests that arrive together share one check, and the answer is kept for 60 s per token and company on this server
 * instance, so the following requests skip the database round trips. A token that fails, a non-member or an inactive
 * subscription is never cached; changes to roles or billing apply within 60 s.
 * While the database does not answer, the last good answer stands in for up to 15 minutes (never past the end of the
 * session or the paid period), so a map of public records does not go blank for somebody who was just using it.
 */
const viewerCache = new Map<string, { m: Member; until: number; keep: number }>();
const viewerAsking = new Map<string, { at: number; answer: Promise<Member> }>();
const VIEWER_TTL = 60_000, VIEWER_KEEP = 15 * 60_000, VIEWER_LIMIT = 20_000;

/** When a verified session token runs out (from the token itself). */
const tokenEnds = (token: string) => {
  try { const { exp } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()); return typeof exp === 'number' ? exp * 1000 : Infinity; } catch { return Infinity; }
};

async function checkViewer(req: VercelRequest, companyId: string, token: string, key: string): Promise<Member> {
  try {
    const { m, access } = await memberAccess(req, companyId);
    if (!access.hasAccess) throw new HttpError(402, 'An active subscription is required.');
    const now = Date.now(), ends = Math.min(tokenEnds(token), access.reason === 'subscription' ? access.validUntil : Infinity);
    if (viewerCache.size > 2000) viewerCache.delete(viewerCache.keys().next().value!);
    viewerCache.set(key, { m, until: Math.min(now + VIEWER_TTL, ends), keep: Math.min(now + VIEWER_KEEP, ends) });
    return m;
  } catch (e) {
    if (e instanceof HttpError && e.status < 500) viewerCache.delete(key); // refused: an earlier answer no longer counts
    throw e;
  }
}

export async function requireViewer(req: VercelRequest, companyId: unknown): Promise<Member> {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) throw new HttpError(401, 'Sign in to continue.');
  if (typeof companyId !== 'string' || !companyId) throw new HttpError(400, 'companyId is required.');
  const key = `${createHash('sha256').update(token).digest('base64url')}|${companyId}`;
  const hit = viewerCache.get(key);
  if (hit && hit.until > Date.now()) return hit.m;
  let ask = viewerAsking.get(key);
  if (!ask || Date.now() - ask.at >= VIEWER_LIMIT) {
    const mine = ask = { at: Date.now(), answer: checkViewer(req, companyId, token, key) };
    viewerAsking.set(key, mine);
    const done = () => { if (viewerAsking.get(key) === mine) viewerAsking.delete(key); };
    mine.answer.then(done, done);
  }
  const known = hit && hit.keep > Date.now() ? hit : null;
  try {
    const m = await answerWithin(ask.answer, known ? undefined : VIEWER_LIMIT);
    if (m !== 'slow') return m;
  } catch (e) {
    if (!known || !(e instanceof HttpError) || e.status < 500) throw e;
  }
  if (!known) throw new HttpError(503, 'Ractify is taking too long to answer. Please try again in a minute.');
  known.until = Math.min(Date.now() + 10_000, known.keep); // the rest of this map view does not wait again
  return known.m;
}

/** Server-side subscription gate: throws 402 unless companyAccess() allows the caller. */
export async function requireActiveSubscription(companyId: string, userId?: string) {
  const a = await companyAccess(companyId, userId);
  if (!a.hasAccess) throw new HttpError(402, 'An active subscription is required.');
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
