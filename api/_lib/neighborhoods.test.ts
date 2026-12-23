import { describe, expect, it } from 'vitest';
import { areasOf, cellText, COUNTY_ROWS, INVENTORY_ON, KINDS, neighborhoodReport, parseArea, statusOf, STATUSES } from './neighborhoods';
import { hoodWeek, lineOf, sweepNeighborhoods } from './engine/hoodSweep';
import { allRows } from './engine/jobs';
import type { HoodResult } from './engine/neighborhoods';
import { FIPS } from './usCoverage';

const cell = (level: string, silent = false) => ({ level, silent });
describe('neighborhood inventory', () => {
  it('calls an area mapped only when all six utilities run along its streets', () => {
    expect(statusOf(5, KINDS.map(() => cell('N')))).toBe('mapped');
    expect(statusOf(5, KINDS.map((_, i) => cell(i ? 'N' : 'P')))).toBe('awaiting');
    expect(statusOf(5, KINDS.map((_, i) => cell(i ? 'N' : '?', !i)))).toBe('blocked');
    expect(statusOf(0, KINDS.map(() => cell('-')))).toBe('no_streets');
  });
  it('reads back what it writes, and keeps a silent publisher apart from none found', () => {
    const line = ['0206002', '32.4425', '-86.4668', 10.8, 19, cellText('N', 96, 17, 43, 75), cellText('-', 0, 0, 0, 0), cellText('?', 0, 0, 0, 0), cellText('P?', 30, 2, 9, 0), cellText('o', 0, 0, 0, 27), cellText('S', 0, 0, 1, 0)].join(',');
    const a = parseArea('01001', line);
    expect(a).toMatchObject({ id: '010010206002', km: 10.8, streets: 19, status: 'blocked' });
    expect(a.u[0]).toEqual({ level: 'N', share: 96, streets: 17, lines: 43, points: 75, silent: false });
    expect(a.u.map((c) => [c.level, c.silent])).toEqual([['N', false], ['-', false], ['?', true], ['P', true], ['o', false], ['S', false]]);
    expect(a.u[4].points).toBe(27);
  });
  it('lists every county of the 50 states, DC and Puerto Rico; totals equal the areas themselves', async () => {
    expect(new Set(COUNTY_ROWS.map((r) => r[1])).size).toBe(Object.keys(FIPS).length);
    for (const r of COUNTY_ROWS) if (!r[7]) expect(r[5].reduce((s, v) => s + v, 0)).toBe(r[3]);
    const st = COUNTY_ROWS.find((r) => r[3] > 0)![1], areas = await areasOf(st);
    expect(areas.length).toBe(COUNTY_ROWS.filter((r) => r[1] === st).reduce((s, r) => s + r[3], 0));
    expect(new Set(areas.map((a) => a.id)).size).toBe(areas.length);
  });
  it('reports nation, state and county, with filters', async () => {
    const nation = await neighborhoodReport({}, null); expect(nation.nation.areas).toBe(COUNTY_ROWS.reduce((s, r) => s + r[3], 0));
    const c = COUNTY_ROWS.find((r) => r[3] > 0)!, all = await neighborhoodReport({ state: c[1], county: c[0] }, null) as { total: number; areas: unknown[] };
    expect(all.total).toBe(c[3]); expect(all.areas.length).toBe(Math.min(100, c[3]));
    for (const [i, s] of STATUSES.entries()) expect((await neighborhoodReport({ state: c[1], county: c[0], status: s }, null) as { total: number }).total).toBe(c[5][i]);
  });
});

describe('freshness', () => {
  it('says when each county was measured, and the oldest date for a state', async () => {
    const c = COUNTY_ROWS.find((r) => r[3] > 0)!;
    const st = await neighborhoodReport({ state: c[1] }, null) as { counties: { id: string; oldest: string }[] };
    for (const x of st.counties) expect(x.oldest).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const nation = await neighborhoodReport({}, null) as { states: { state: string; oldest: string }[] };
    expect(nation.states.find((x) => x.state === c[1])!.oldest).toBe(st.counties.map((x) => x.oldest).sort()[0]);
  });
});

/** The few database calls the sweep makes, over plain arrays. */
function fakeDb(sources: { extent: number[]; created_at: string }[], failInsert = false) {
  const jobs: Record<string, unknown>[] = [];
  const from = (table: string) => {
    let rows: Record<string, unknown>[] = table === 'gis_jobs' ? jobs : sources as never; let patch: Record<string, unknown> | null = null;
    const q = { select: () => q, order: () => q, in: () => q, limit: () => q, range: () => q,
      eq: (k: string, v: unknown) => { if (table === 'gis_jobs') rows = rows.filter((r) => r[k] === v); return q; }, gte: (k: string, v: string) => { rows = rows.filter((r) => String(r[k]) >= v); return q; },
      update: (p: Record<string, unknown>) => { patch = p; return q; }, insert: (r: Record<string, unknown>) => { if (!failInsert) jobs.push({ id: jobs.length + 1, ...r }); return Promise.resolve({ error: failInsert ? { message: 'full' } : null }); },
      then: (f: (v: unknown) => unknown) => { if (patch) rows.forEach((r) => Object.assign(r, patch)); return Promise.resolve({ data: rows, error: null }).then(f); } };
    return q;
  };
  return { db: { from } as never, jobs };
}
describe('the worker', () => {
  it('writes a result in the inventory form', () => {
    const u = Object.fromEntries(KINDS.map((k) => [k, { level: 'none', share: 0, lines: 0, points: 0, joined: 0 }])) as unknown as HoodResult['u'];
    u.water = { level: 'network', share: 0.913, lines: 12, points: 4, joined: 1 }; u.gas = { level: 'partial', share: 0.4, lines: 3, points: 0, joined: 1 };
    const r = { id: '010010206002', streets: 7, km: 3.2, full: 1, unanswered: ['gas'], cut: [], u } as unknown as HoodResult;
    const a = parseArea('01001', lineOf({ id: r.id, rings: [], lat: 32.4, lng: -86.4 }, r));
    expect(a).toMatchObject({ id: r.id, km: 3.2, streets: 7, status: 'blocked' }); expect(a.u[0]).toMatchObject({ level: 'N', share: 91, lines: 12, points: 4 }); expect(a.u[3]).toMatchObject({ level: 'P', silent: true });
  });
  it('stops at its deadline and hands over the exact place to resume', async () => {
    const { db } = fakeDb([{ extent: [-180, 15, -179, 16], created_at: '2999-01-01' }]);
    const r = await sweepNeighborhoods({ payload: { cycle: 'w', on: INVENTORY_ON, next: 0, inside: 0, fresh: [[-87, 32, -86, 33]] } } as never, { db, deadline: Date.now() } as never) as { status: string; payload: Record<string, unknown>; result: { of: number } };
    if (r.result.of) { expect(r.status).toBe('continue'); expect(r.payload).toMatchObject({ on: INVENTORY_ON, next: 0, inside: 0, fresh: [[-87, 32, -86, 33]] }); } else expect(r.status).toBe('done');
  });
  // Without an index on the kind, "the newest finished sweep" read the whole job table: 9 to 14 seconds (2026-12-23).
  it('looks for the last finished sweep by its exact names', async () => {
    const asked: [string, string, unknown][] = [];
    const from = (table: string) => {
      const q: Record<string, unknown> = {}; for (const m of ['select', 'eq', 'in', 'gte', 'order', 'limit', 'range']) q[m] = (k: string, v: unknown) => { asked.push([`${table} ${m}`, k, v]); return q; };
      q.then = (f: (v: unknown) => unknown) => Promise.resolve({ data: table === 'gis_jobs' ? [{ created_at: '2027-02-01T00:00:00Z' }, { created_at: '2027-02-09T00:00:00Z' }] : [], error: null }).then(f);
      return q;
    };
    await sweepNeighborhoods({ payload: { cycle: 'w' } } as never, { db: { from } as never, deadline: Date.now() } as never);
    const names = asked.find(([what, k]) => what === 'gis_jobs in' && k === 'dedupe_key')?.[2] as string[];
    expect(names).toContain(`hoods:${hoodWeek(new Date())}`); expect(names).toContain(`hoods:${hoodWeek(new Date(`${INVENTORY_ON}T12:00:00Z`))}`);
    expect(asked.some(([what, k]) => what === 'gis_jobs eq' && k === 'kind')).toBe(false);
    expect(asked.find(([what, k]) => what === 'public_gis_sources gte' && k === 'created_at')?.[2]).toBe('2027-02-09T00:00:00Z'); // the newest of them
  });
});

it('reads every row of a long query, and never takes an error for the end', async () => {
  const rows = Array.from({ length: 2300 }, (_, i) => i);
  expect(await allRows<number>((a, b) => Promise.resolve({ data: rows.slice(a, b + 1), error: null }))).toEqual(rows);
  await expect(allRows(() => Promise.resolve({ data: null, error: { message: 'down' } }))).rejects.toThrow('down');
});
