import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiLines } from './client';
import { getTiles, putTile } from '@/features/mapping/tileStore';

/** A streamed answer, sent in chunks that split lines, with a pause between chunks. */
function streamed(chunks: string[], gap = 20) {
  const enc = new TextEncoder();
  return new Response(new ReadableStream({
    async start(c) { for (const ch of chunks) { c.enqueue(enc.encode(ch)); await new Promise((r) => setTimeout(r, gap)); } c.close(); },
  }), { headers: { 'content-type': 'application/x-ndjson; charset=utf-8' } });
}

describe('streamed map answers', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('hands on each line as it arrives, even when a line is split across chunks', async () => {
    vi.stubGlobal('fetch', async () => streamed(['{"id":"a","r":{"rec', 'ords":[],"truncated":false,"fetchedAt":"2026-12-14T00:00:00Z"}}\n{"id":"b"', ',"r":{"records":[1],"truncated":false,"fetchedAt":"2026-12-14T00:00:00Z"}}\n', '{"done":true}\n']));
    const got: { line: unknown; at: number }[] = []; const t0 = Date.now();
    await apiLines('/api/gis/public', { action: 'tile' }, (line) => got.push({ line, at: Date.now() - t0 }));
    expect(got.map((g) => (g.line as { id?: string; done?: boolean }).id ?? 'done')).toEqual(['a', 'b', 'done']);
    expect(got[0].at).toBeLessThan(got[2].at); // the first layer came before the stream ended
  });

  it('accepts a plain JSON answer (older server) and reports errors with the server message', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ results: { a: { records: [], truncated: false, fetchedAt: 'x' } } }));
    const got: unknown[] = [];
    await apiLines('/api/gis/public', {}, (l) => got.push(l));
    expect(got).toEqual([{ results: { a: { records: [], truncated: false, fetchedAt: 'x' } } }]);
    vi.stubGlobal('fetch', async () => Response.json({ error: 'An active subscription is required.' }, { status: 402 }));
    await expect(apiLines('/api/gis/public', {}, () => {})).rejects.toThrow('An active subscription is required.');
  });

  it('gives up on an answer that never comes when asked to', async () => {
    vi.stubGlobal('fetch', (_u: string, init: RequestInit) => new Promise((_r, reject) => init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))));
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 30);
    await expect(apiLines('/api/gis/public', {}, () => {}, ctl.signal)).rejects.toThrow('took too long');
  });

  it('the browser tile copy steps aside where storage is unavailable', async () => {
    expect((await getTiles(['coh-water-main|16/1/2'])).size).toBe(0);
    expect(() => putTile('coh-water-main|16/1/2', { records: [], truncated: false, fetchedAt: new Date().toISOString() }, false)).not.toThrow();
  });
});
