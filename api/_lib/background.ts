/**
 * Runs work after the response has been sent (Vercel's waitUntil, read from the request context the Vercel Node
 * runtime provides; the same mechanism @vercel/functions uses). Returns false where no such context exists (tests,
 * local runs), so the caller can wait for the work itself.
 */
const CONTEXT = Symbol.for('@vercel/request-context');
type Ctx = { waitUntil?: (p: Promise<unknown>) => void };

export function inBackground(p: Promise<unknown>): boolean {
  const ctx = (globalThis as unknown as Record<symbol, { get?: () => Ctx } | undefined>)[CONTEXT]?.get?.();
  if (typeof ctx?.waitUntil !== 'function') return false;
  ctx.waitUntil(p.catch((e) => console.error('[background]', e instanceof Error ? e.message : e)));
  return true;
}
