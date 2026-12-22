import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The subscription check, asked ahead of time and shared with the screen that needs it. */
describe('subscription check asked ahead', () => {
  let answers: { hasAccess: boolean }[], calls: number;
  beforeEach(() => {
    vi.resetModules(); vi.useFakeTimers(); calls = 0;
    vi.stubGlobal('fetch', async () => { const a = answers[Math.min(calls++, answers.length - 1)]; return Response.json(a); });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('a yes waits for a slow start and is used by the screen without asking again', async () => {
    answers = [{ hasAccess: true }];
    const { primeAccess, takeAccess } = await import('./client');
    primeAccess('c1');
    await vi.advanceTimersByTimeAsync(20_000); // the company's records take 20 s
    expect((await takeAccess('c1')).hasAccess).toBe(true);
    expect(calls).toBe(1);
  });

  it('a no is never kept: a payment made in the meantime is seen', async () => {
    answers = [{ hasAccess: false }, { hasAccess: true }];
    const { primeAccess, takeAccess } = await import('./client');
    primeAccess('c1');
    await vi.advanceTimersByTimeAsync(5000);
    expect((await takeAccess('c1')).hasAccess).toBe(true);
    expect(calls).toBe(2);
  });

  it('once used, a yes is asked for again at the next check', async () => {
    answers = [{ hasAccess: true }, { hasAccess: false }];
    const { primeAccess, takeAccess } = await import('./client');
    primeAccess('c1');
    await vi.advanceTimersByTimeAsync(10);
    expect((await takeAccess('c1')).hasAccess).toBe(true);
    await vi.advanceTimersByTimeAsync(2500);
    expect((await takeAccess('c1')).hasAccess).toBe(false); // the subscription ended
  });

  it('another company never gets this one\'s answer', async () => {
    answers = [{ hasAccess: true }, { hasAccess: false }];
    const { primeAccess, takeAccess } = await import('./client');
    primeAccess('c1');
    await vi.advanceTimersByTimeAsync(10);
    expect((await takeAccess('c2')).hasAccess).toBe(false);
  });
});
