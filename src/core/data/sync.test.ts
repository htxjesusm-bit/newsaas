import { describe, expect, it, vi } from 'vitest';
import { COLLECTIONS, diff, fromRows, toRows, type Row } from './collections';
import { DEMO_DASHBOARDS } from '@/test/fixtures/demoData';
import { emptyDashboard } from './supabaseRepository';
import { Outbox, RejectedError, type Transport } from './sync';

vi.mock('@/core/auth/supabase', () => ({ sb: () => { throw new Error('no client in tests'); }, supabase: null, authConfigured: false }));

const demo = DEMO_DASHBOARDS['c-lonestar'];

function memStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe('collections', () => {
  it('round-trips every stored collection through rows', () => {
    const back = fromRows(emptyDashboard(), toRows(demo));
    for (const c of COLLECTIONS) expect(c.get(back), c.name).toEqual(c.get(demo));
  });
  it('produces unique keys per collection', () => {
    const seen = new Set<string>();
    for (const r of toRows(demo)) {
      const key = `${r.collection}:${r.id}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });
  it('diff sends only the changed record and detects deletes', () => {
    const p = demo.projects[0];
    const next = { ...demo, projects: [{ ...p, name: 'Renamed' }, ...demo.projects.slice(2)] };
    const d = diff(demo, next);
    expect(d.upserts.map((r) => `${r.collection}:${r.id}`)).toEqual([`projects:${p.id}`]);
    expect(d.deletes).toEqual([{ collection: 'projects', id: demo.projects[1].id }]);
  });
  it('a removed field record is sent as a delete of that record only', () => {
    const cap = (id: string) => ({ id, companyId: 'c1', type: 'note' as const, at: '2026-12-13T10:00:00Z', by: 'Test', note: id });
    const [a, b] = [cap('cap-a'), cap('cap-b')];
    const prev = { ...demo, gis: { ...demo.gis, captures: [a, b] } };
    const next = { ...prev, gis: { ...prev.gis, captures: [b] } };
    const d = diff(prev, next);
    expect(d.deletes).toEqual([{ collection: 'gis.captures', id: 'cap-a' }]);
    expect(d.upserts).toEqual([]);
  });
  it('diff handles nested and map collections', () => {
    const next = { ...demo, finance: { ...demo.finance, retainagePct: { ...demo.finance.retainagePct, p1: 7.5 } } };
    expect(diff(demo, next).upserts).toEqual([{ collection: 'finance.retainagePct', id: 'p1', data: 7.5 }]);
  });
});

describe('outbox', () => {
  const row = (id: string, v = 1): Row => ({ collection: 'projects', id, data: { id, v } });

  it('sends queued changes and clears them', async () => {
    const sent: Row[] = [];
    const t: Transport = { upsert: async (rows) => void sent.push(...rows), remove: async () => {} };
    const s = memStorage();
    const box = new Outbox('k', t, () => {}, () => {}, s);
    box.enqueue({ upserts: [row('a')], deletes: [] });
    await box.flush();
    expect(sent.map((r) => r.id)).toEqual(['a']);
    expect(box.pending).toBe(0);
    expect(s.m.has('k')).toBe(false);
  });

  it('keeps changes while offline, survives a reload, and coalesces edits', async () => {
    const s = memStorage();
    const offline: Transport = { upsert: async () => { throw new TypeError('Failed to fetch'); }, remove: async () => {} };
    const states: string[] = [];
    const box = new Outbox('k', offline, (st) => states.push(st.status), () => {}, s);
    box.enqueue({ upserts: [row('a', 1)], deletes: [] });
    box.enqueue({ upserts: [row('a', 2)], deletes: [] });
    await new Promise((r) => setTimeout(r, 0));
    expect(states).toContain('offline');
    box.dispose();
    const sent: Row[] = [];
    const reloaded = new Outbox('k', { upsert: async (rows) => void sent.push(...rows), remove: async () => {} }, () => {}, () => {}, s);
    expect(reloaded.pending).toBe(1);
    await reloaded.flush();
    expect(sent).toEqual([row('a', 2)]);
  });

  it('isolates a rejected record and reports it without blocking others', async () => {
    const sent: string[] = [];
    const t: Transport = {
      upsert: async (rows) => { if (rows.some((r) => r.id === 'bad')) throw new RejectedError('not allowed'); sent.push(...rows.map((r) => r.id)); },
      remove: async () => {},
    };
    const rejected: string[] = [];
    const box = new Outbox('k', t, () => {}, (_m, rows) => rejected.push(...rows), memStorage());
    box.enqueue({ upserts: [row('ok1'), row('bad'), row('ok2')], deletes: [] });
    await box.flush();
    expect(sent.sort()).toEqual(['ok1', 'ok2']);
    expect(rejected).toEqual(['projects:bad']);
    expect(box.pending).toBe(0);
  });

  it('overlays unsent changes on loaded data', () => {
    const box = new Outbox('k', { upsert: async () => { throw new TypeError('offline'); }, remove: async () => {} }, () => {}, () => {}, memStorage());
    box.enqueue({ upserts: [{ collection: 'projects', id: demo.projects[0].id, data: { ...demo.projects[0], name: 'Offline edit' } }], deletes: [{ collection: 'tasks', id: demo.tasks[0].id }] });
    const merged = box.overlay(demo, emptyDashboard);
    expect(merged.projects.find((p) => p.id === demo.projects[0].id)?.name).toBe('Offline edit');
    expect(merged.tasks.some((t) => t.id === demo.tasks[0].id)).toBe(false);
    box.dispose();
  });
});
