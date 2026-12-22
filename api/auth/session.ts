import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  REFRESH_PLACEHOLDER, clearCookieHeader, decodeValue, extractRefreshToken, isProxiedOp, readCookie, setCookieHeader,
} from '../_lib/authCookie.js';

/**
 * Same-origin pass-through to Supabase Auth that keeps the refresh token in an HttpOnly cookie (see _lib/authCookie.ts).
 *   POST /api/auth/session?op=token|verify|signup|logout&<Supabase query>  forwards to <SUPABASE_URL>/auth/v1/<op>
 *   POST /api/auth/session?op=clear                                        removes the cookie only
 * Supabase stays the only authentication provider: this function never issues or checks tokens itself.
 */
const FORWARD_HEADERS = ['apikey', 'authorization', 'content-type', 'x-client-info', 'x-supabase-api-version'];

/** Signing out in this browser waits this long for Supabase, then ends here anyway. */
const SIGN_OUT_LIMIT = 5000;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function sameOrigin(req: VercelRequest): boolean {
  // The custom header forces a CORS preflight, which this endpoint never approves, so other sites cannot call it.
  if (one(req.headers['x-ractify-auth']) !== '1') return false;
  const origin = one(req.headers.origin);
  if (!origin) return true;
  const host = one(req.headers['x-forwarded-host']) ?? one(req.headers.host);
  try { return new URL(origin).host === host; } catch { return false; }
}

function isSecure(req: VercelRequest) {
  const host = one(req.headers['x-forwarded-host']) ?? one(req.headers.host) ?? '';
  return !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
}

export default async function session(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); res.status(405).json({ msg: 'Method not allowed.' }); return; }
  if (!sameOrigin(req)) { res.status(403).json({ msg: 'Forbidden.' }); return; }
  const secure = isSecure(req);
  const op = one(req.query.op);

  if (op === 'clear') { res.setHeader('Set-Cookie', clearCookieHeader(secure)); res.status(204).end(); return; }
  if (!isProxiedOp(op)) { res.status(404).json({ msg: 'Unknown operation.' }); return; }

  const base = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '');
  if (!base) { res.status(503).json({ msg: 'Authentication is not configured.' }); return; }

  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(req.query)) if (k !== 'op' && v !== undefined) query.set(k, String(one(v)));
  const qs = query.toString();
  const isRefresh = op === 'token' && query.get('grant_type') === 'refresh_token';
  const here = op === 'logout' && query.get('scope') === 'local', everywhere = op === 'logout' && !here;

  let body: unknown = req.body;
  if (typeof body === 'string' && body) { try { body = JSON.parse(body); } catch { /* forward as is */ } }
  let persist = one(req.headers['x-ractify-remember']) !== '0';

  if (isRefresh && body && typeof body === 'object' && (body as { refresh_token?: unknown }).refresh_token === REFRESH_PLACEHOLDER) {
    const saved = decodeValue(readCookie(one(req.headers.cookie)));
    if (!saved) {
      // Same shape and status as Supabase's own answer, so the client signs out cleanly instead of retrying.
      res.setHeader('Set-Cookie', clearCookieHeader(secure));
      res.status(400).json({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
      return;
    }
    body = { ...(body as object), refresh_token: saved.token };
    persist = saved.persist; // a refresh keeps the choice made at sign-in
  }

  const headers: Record<string, string> = {};
  for (const h of FORWARD_HEADERS) { const v = one(req.headers[h]); if (v) headers[h] = v; }
  if (body !== undefined && body !== '' && !headers['content-type']) headers['content-type'] = 'application/json;charset=UTF-8';

  let upstream: Response, text: string;
  const stop = new AbortController(), timer = here ? setTimeout(() => stop.abort(), SIGN_OUT_LIMIT) : undefined;
  try {
    upstream = await fetch(`${base}/auth/v1/${op}${qs ? `?${qs}` : ''}`, {
      method: 'POST', headers, signal: stop.signal,
      body: body === undefined || body === '' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    text = await upstream.text();
  } catch {
    if (here) res.setHeader('Set-Cookie', clearCookieHeader(secure));
    res.status(502).json({ msg: 'Could not reach the authentication service.' });
    return;
  } finally { clearTimeout(timer); }

  const cookies: string[] = [];
  let out: string = text;
  if (op === 'logout') {
    // Signed out here even if Supabase already ended the session. "Everywhere" that failed ended nothing: the person stays signed in and can try again.
    if (!(everywhere && (upstream.status >= 500 || upstream.status === 429))) cookies.push(clearCookieHeader(secure));
  } else if (text) {
    try {
      const { body: cleaned, token } = extractRefreshToken(JSON.parse(text));
      if (token) cookies.push(setCookieHeader(token, persist, secure));
      out = JSON.stringify(cleaned);
    } catch { /* not JSON: pass through */ }
  }
  // A refresh token Supabase rejected (revoked, expired, signed out everywhere) is useless: drop the cookie.
  // Rate limiting (429) and outages (5xx) keep it, so nobody is signed out by a temporary failure.
  if (isRefresh && [400, 401, 403, 404].includes(upstream.status)) cookies.push(clearCookieHeader(secure));
  if (cookies.length) res.setHeader('Set-Cookie', cookies);

  const ct = upstream.headers.get('content-type');
  if (ct) res.setHeader('Content-Type', ct);
  // On a slow database a refresh can run into the one before it, which is still being saved (409). The browser's library ends the
  // session on that, and on a rate limit (429); after a 503 it keeps the session and asks again.
  res.status(isRefresh && [409, 429].includes(upstream.status) ? 503 : upstream.status);
  if (upstream.status === 204 || !out) res.end(); else res.send(out);
}
