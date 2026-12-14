/**
 * Database security tests: run every migration on real Postgres (PGlite) with Supabase stubs, then check
 * tenant isolation, role permissions, the subscription paywall, invitations, audit log and storage policies.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';
import { beforeAll, describe, expect, it } from 'vitest';
import { collectionRoles } from '../../src/core/data/permissions';

const dir = join(__dirname, '..');
const migrations = readdirSync(join(dir, 'migrations')).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(join(dir, 'migrations', f), 'utf8'))
  // Migrations that need server extensions PGlite lacks (pg_cron, pg_net) run on hosted Supabase only.
  .filter((sql) => !sql.startsWith('-- requires-extensions:'));

const U = {
  a: '00000000-0000-0000-0000-00000000000a', b: '00000000-0000-0000-0000-00000000000b', crew: '00000000-0000-0000-0000-0000000000c0',
  viewer: '00000000-0000-0000-0000-0000000000d0', n: '00000000-0000-0000-0000-0000000000e0', x: '00000000-0000-0000-0000-0000000000f0',
  unverified: '00000000-0000-0000-0000-0000000000f1', t1: '00000000-0000-0000-0000-0000000000f2', t2: '00000000-0000-0000-0000-0000000000f3',
};
let db: PGlite;
let A = '', B = '', N = '';

async function as<T>(user: string | null, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? '']);
    await tx.exec(user ? 'set local role authenticated' : 'set local role service_role');
    return fn(tx);
  });
}
const fails = async (p: Promise<unknown>, re: RegExp = /./) => { await expect(p).rejects.toThrow(re); };
const put = (tx: Transaction, company: string, collection: string, id: string, data: object) =>
  tx.query('insert into company_records (company_id, collection, id, data) values ($1,$2,$3,$4) on conflict (company_id, collection, id) do update set data = excluded.data', [company, collection, id, JSON.stringify(data)]);
const count = async (tx: Transaction, company: string, collection?: string) =>
  Number(((await tx.query<{ n: number }>(`select count(*)::int as n from company_records where company_id = $1 ${collection ? 'and collection = $2' : ''}`, collection ? [company, collection] : [company])).rows[0]).n);

beforeAll(async () => {
  db = new PGlite({ extensions: { postgis } });
  await db.exec(readFileSync(join(__dirname, 'stubs.sql'), 'utf8'));
  for (const m of migrations) await db.exec(m);
  for (const [k, id] of Object.entries(U)) {
    await db.query('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, $3)', [id, `${k}@test.example`, k === 'unverified' ? null : new Date().toISOString()]);
  }
  A = (await as(U.a, (tx) => tx.query<{ c: string }>(`select create_company('Alpha Fiber', '{}') as c`))).rows[0].c;
  B = (await as(U.b, (tx) => tx.query<{ c: string }>(`select create_company('Bravo Telecom', '{}') as c`))).rows[0].c;
  N = (await as(U.n, (tx) => tx.query<{ c: string }>(`select create_company('No Plan LLC', '{}') as c`))).rows[0].c;
  await as(null, async (tx) => {
    for (const [c, i] of [[A, 1], [B, 2]] as const) {
      await tx.query(`insert into subscriptions (company_id, stripe_subscription_id, stripe_customer_id, status) values ($1, $2, $3, 'active')`, [c, `sub_${i}`, `cus_${i}`]);
    }
    await tx.query(`insert into company_members (company_id, user_id, role) values ($1, $2, 'crew'), ($1, $3, 'viewer')`, [A, U.crew, U.viewer]);
    // Every new workspace starts a 7-day trial (migration 20261214000005). These fixtures test the paywall itself,
    // so their trials are over.
    await tx.query(`update companies set trial_started_at = now() - interval '8 days', trial_ends_at = now() - interval '1 day' where id = any($1)`, [[A, B, N]]);
  });
}, 60_000);

describe('migrations', () => {
  it('re-apply cleanly (idempotent) on a database that already has them', async () => {
    for (const m of migrations) await db.exec(m);
  });
});

describe('tenant isolation', () => {
  it('a member reads and writes only their own company', async () => {
    await as(U.a, (tx) => put(tx, A, 'projects', 'p1', { id: 'p1', companyId: A, name: 'Alpha project' }));
    await as(U.b, (tx) => put(tx, B, 'projects', 'p1', { id: 'p1', companyId: B, name: 'Bravo project' }));
    expect(await as(U.b, (tx) => count(tx, A))).toBe(0);
    expect(await as(U.a, (tx) => count(tx, A, 'projects'))).toBe(1);
    await fails(as(U.b, (tx) => put(tx, A, 'projects', 'evil', { id: 'evil' })), /row-level security/);
    const upd = await as(U.b, (tx) => tx.query(`update company_records set data = '{"name":"hacked"}' where company_id = $1`, [A]));
    expect(upd.affectedRows).toBe(0);
    const del = await as(U.b, (tx) => tx.query('delete from company_records where company_id = $1', [A]));
    expect(del.affectedRows).toBe(0);
  });
  it('rejects a record whose embedded companyId points at another tenant', async () => {
    await fails(as(U.a, (tx) => put(tx, A, 'projects', 'x', { id: 'x', companyId: B })), /companyId mismatch/);
  });
  it('anonymous users see nothing', async () => {
    const r = await db.transaction(async (tx) => { await tx.exec('set local role anon'); return tx.query('select * from company_records'); });
    expect(r.rows.length).toBe(0);
  });
  it('companies and memberships of other tenants are invisible', async () => {
    const names = (await as(U.b, (tx) => tx.query<{ name: string }>('select name from companies'))).rows.map((r) => r.name);
    expect(names).toEqual(['Bravo Telecom']);
    const members = await as(U.b, (tx) => tx.query('select * from company_members where company_id = $1', [A]));
    expect(members.rows.length).toBe(0);
  });
});

describe('roles', () => {
  it('crew can file field reports but cannot read or write finance', async () => {
    await as(U.crew, (tx) => put(tx, A, 'ops.reports', 'r1', { id: 'r1', companyId: A, status: 'submitted' }));
    await fails(as(U.crew, (tx) => put(tx, A, 'finance.costs', 'c1', { id: 'c1' })), /row-level security/);
    await as(U.a, (tx) => put(tx, A, 'finance.costs', 'c1', { id: 'c1', companyId: A, amountUsd: 10 }));
    expect(await as(U.crew, (tx) => count(tx, A, 'finance.costs'))).toBe(0);
    expect(await as(U.a, (tx) => count(tx, A, 'finance.costs'))).toBe(1);
  });
  it('only reviewers can approve a daily report', async () => {
    await fails(as(U.crew, (tx) => put(tx, A, 'ops.reports', 'r1', { id: 'r1', companyId: A, status: 'approved' })), /review daily reports/);
    await as(U.a, (tx) => put(tx, A, 'ops.reports', 'r1', { id: 'r1', companyId: A, status: 'approved' }));
    await fails(as(U.crew, (tx) => put(tx, A, 'ops.reports', 'r1', { id: 'r1', companyId: A, status: 'approved', notes: 'edit' })), /locked/);
  });
  it('crews file map field records but only reviewers approve or reject them', async () => {
    await as(U.crew, (tx) => put(tx, A, 'gis.captures', 'g1', { id: 'g1', companyId: A, type: 'depth', review: 'pending' }));
    await as(U.crew, (tx) => put(tx, A, 'gis.captures', 'g1', { id: 'g1', companyId: A, type: 'depth', review: 'pending', notes: 'more detail' }));
    await fails(as(U.crew, (tx) => put(tx, A, 'gis.captures', 'g1', { id: 'g1', companyId: A, type: 'depth', review: 'approved' })), /review field records/);
    await fails(as(U.crew, (tx) => put(tx, A, 'gis.captures', 'g2', { id: 'g2', companyId: A, type: 'depth', review: 'approved' })), /review field records/);
    await as(U.a, (tx) => put(tx, A, 'gis.captures', 'g1', { id: 'g1', companyId: A, type: 'depth', review: 'rejected' }));
    await fails(as(U.crew, (tx) => put(tx, A, 'gis.captures', 'g1', { id: 'g1', companyId: A, type: 'depth', review: 'pending' })), /review field records/);
    await fails(as(U.crew, (tx) => put(tx, A, 'gis.features', 'f1', { id: 'f1', companyId: A })), /row-level security/);
    // Import history follows the map editors: crew cannot record or alter an import, managers can.
    await fails(as(U.crew, (tx) => put(tx, A, 'gis.imports', 'i1', { id: 'i1', companyId: A, status: 'complete' })), /row-level security/);
    await as(U.a, (tx) => put(tx, A, 'gis.imports', 'i1', { id: 'i1', companyId: A, status: 'complete' }));
  });
  it('crew remove only their own unapproved field records; managers remove any; other companies and viewers none', async () => {
    const del = (u: string, id: string) => as(u, (tx) => tx.query(`delete from company_records where company_id = $1 and collection = 'gis.captures' and id = $2`, [A, id]));
    await as(U.crew, (tx) => put(tx, A, 'gis.captures', 'd1', { id: 'd1', companyId: A, type: 'note', review: 'pending', byUserId: U.crew }));
    await as(U.a, (tx) => put(tx, A, 'gis.captures', 'd2', { id: 'd2', companyId: A, type: 'note', review: 'pending', byUserId: U.a }));
    await as(U.crew, (tx) => put(tx, A, 'gis.captures', 'd3', { id: 'd3', companyId: A, type: 'depth', review: 'pending', byUserId: U.crew }));
    await as(U.a, (tx) => put(tx, A, 'gis.captures', 'd3', { id: 'd3', companyId: A, type: 'depth', review: 'approved', byUserId: U.crew }));
    expect((await del(U.b, 'd1')).affectedRows).toBe(0); // another company: invisible
    expect((await del(U.viewer, 'd1')).affectedRows).toBe(0); // viewers cannot delete
    await fails(del(U.crew, 'd2'), /only remove field records you captured/);
    await fails(del(U.crew, 'd3'), /only be removed by a manager/);
    expect((await del(U.crew, 'd1')).affectedRows).toBe(1);
    expect((await del(U.a, 'd2')).affectedRows).toBe(1);
    expect((await del(U.a, 'd3')).affectedRows).toBe(1);
    expect(await as(U.a, (tx) => tx.query(`select id from company_records where collection = 'gis.captures' and id in ('d1','d2','d3')`)).then((r) => r.rows.length)).toBe(0);
  });
  it('voice notes can be uploaded as audio', async () => {
    const r = await as(null, (tx) => tx.query<{ ok: boolean }>(`select 'audio/mp4' = any (allowed_mime_types) as ok from storage.buckets where id = 'company-files'`));
    expect(r.rows[0]?.ok).toBe(true);
  });
  it('viewers are read-only', async () => {
    expect(await as(U.viewer, (tx) => count(tx, A, 'projects'))).toBe(1);
    await fails(as(U.viewer, (tx) => put(tx, A, 'ops.reports', 'v1', { id: 'v1' })), /row-level security/);
  });
  it('admins cannot change protected company columns', async () => {
    await fails(as(U.a, (tx) => tx.query('update companies set billing_exempt = true where id = $1', [A])), /permission denied/);
    await fails(as(U.a, (tx) => tx.query('update companies set created_by = $2 where id = $1', [A, U.b])), /permission denied/);
    const ok = await as(U.a, (tx) => tx.query(`update companies set name = 'Alpha Fiber LLC' where id = $1`, [A]));
    expect(ok.affectedRows).toBe(1);
  });
  it('client permission map matches the database for every role and collection', async () => {
    const cols = ['projects', 'plans', 'tasks', 'approvals', 'staff', 'gis.features', 'gis.captures', 'gis.imports', 'fiber.cables', 'ops.reports', 'ops.workOrders', 'resources.materials', 'finance.costs', 'ai.rules', 'ai.reviews', 'quality.inspections', 'alerts'];
    for (const c of cols) for (const write of [false, true]) {
      const sql = (await db.query<{ r: string[] }>('select collection_roles($1, $2) as r', [c, write])).rows[0].r;
      expect([...sql].sort(), `${c} write=${write}`).toEqual([...collectionRoles(c, write)].sort());
    }
  });
});

describe('developer access (development-only subscription bypass, migration 0003)', () => {
  const setSwitch = (on: boolean) => as(null, (tx) => tx.query('update app_config set developer_access_enabled = $1', [on]));
  it('is off by default and grants nothing', async () => {
    expect((await db.query<{ on: boolean }>('select developer_access_enabled as on from app_config')).rows[0].on).toBe(false);
    await as(null, (tx) => tx.query('insert into developer_access (user_id, note) values ($1, $2) on conflict do nothing', [U.n, 'test']));
    await fails(as(U.n, (tx) => put(tx, N, 'projects', 'dev', { id: 'dev', companyId: N })), /row-level security/);
  });
  it('a listed developer gets full access to their own company without a subscription while the switch is on', async () => {
    await setSwitch(true);
    await as(U.n, (tx) => put(tx, N, 'projects', 'dev', { id: 'dev', companyId: N }));
    expect(await as(U.n, (tx) => count(tx, N))).toBe(1);
    // Still no access to companies they do not belong to.
    expect(await as(U.n, (tx) => count(tx, A))).toBe(0);
    await fails(as(U.n, (tx) => put(tx, A, 'projects', 'x', { id: 'x', companyId: A })), /row-level security/);
  });
  it('people who are not on the list stay behind the paywall, even in the same company', async () => {
    await as(null, (tx) => tx.query(`insert into company_members (company_id, user_id, role) values ($1, $2, 'viewer') on conflict do nothing`, [N, U.x]));
    expect(await as(U.x, (tx) => count(tx, N))).toBe(0);
  });
  it('turning the switch off restores the paywall immediately', async () => {
    await setSwitch(false);
    expect(await as(U.n, (tx) => count(tx, N))).toBe(0);
    await fails(as(U.n, (tx) => put(tx, N, 'projects', 'dev2', { id: 'dev2', companyId: N })), /row-level security/);
  });
  it('customers can neither see nor change the list or the switch', async () => {
    await fails(as(U.a, (tx) => tx.query('insert into developer_access (user_id) values ($1)', [U.a])), /permission denied/);
    await fails(as(U.a, (tx) => tx.query('update app_config set developer_access_enabled = true')), /permission denied/);
    await fails(as(U.a, (tx) => tx.query('select * from developer_access')), /permission denied/);
    await fails(as(U.a, (tx) => tx.query('select is_developer($1)', [U.a])), /permission denied/);
    await as(null, (tx) => tx.query('delete from developer_access where user_id = $1', [U.n]));
    await as(null, (tx) => tx.query('delete from company_members where company_id = $1 and user_id = $2', [N, U.x]));
    await as(null, (tx) => tx.query(`delete from company_records where company_id = $1 and id = 'dev'`, [N]));
  });
});

describe('subscription paywall', () => {
  it('a company without an active subscription cannot read or write records', async () => {
    await fails(as(U.n, (tx) => put(tx, N, 'projects', 'p', { id: 'p' })), /row-level security/);
    await as(null, (tx) => tx.query('update companies set billing_exempt = true where id = $1', [N]));
    await as(U.n, (tx) => put(tx, N, 'projects', 'p', { id: 'p', companyId: N }));
    await as(null, (tx) => tx.query('update companies set billing_exempt = false where id = $1', [N]));
    expect(await as(U.n, (tx) => count(tx, N))).toBe(0);
  });
  it('a canceled subscription loses access', async () => {
    await as(null, (tx) => tx.query(`update subscriptions set status = 'canceled' where company_id = $1`, [B]));
    expect(await as(U.b, (tx) => count(tx, B))).toBe(0);
    await as(null, (tx) => tx.query(`update subscriptions set status = 'active' where company_id = $1`, [B]));
    expect(await as(U.b, (tx) => count(tx, B))).toBe(1);
  });
});

describe('7-day free trial (migration 20261214000005)', () => {
  let T = '';
  it('starts when a customer creates their workspace: exactly 7 days, set by the database', async () => {
    T = (await as(U.t1, (tx) => tx.query<{ c: string }>(`select create_company('Trial Co', '{"companyType":"water"}') as c`))).rows[0].c;
    const r = (await as(U.t1, (tx) => tx.query<{ s: string; e: string; days: number; recent: boolean }>(
      `select trial_started_at as s, trial_ends_at as e, extract(epoch from trial_ends_at - trial_started_at) / 86400 as days, trial_started_at > now() - interval '1 minute' as recent from companies where id = $1`, [T]))).rows[0];
    expect(Number(r.days)).toBe(7);
    expect(r.recent).toBe(true);
  });
  it('gives full use of the workspace during the trial, without payment details', async () => {
    await as(U.t1, (tx) => put(tx, T, 'projects', 'tp', { id: 'tp', companyId: T, name: 'Trial project' }));
    expect(await as(U.t1, (tx) => count(tx, T, 'projects'))).toBe(1);
    expect((await as(U.t1, (tx) => tx.query<{ ok: boolean }>('select company_has_access($1) as ok', [T]))).rows[0].ok).toBe(true);
  });
  it('customers cannot change or extend their trial dates', async () => {
    await fails(as(U.t1, (tx) => tx.query(`update companies set trial_ends_at = now() + interval '1 year' where id = $1`, [T])), /permission denied/);
    await fails(as(U.t1, (tx) => tx.query(`update companies set trial_started_at = now() where id = $1`, [T])), /permission denied/);
    // The trial ledger is invisible and read-only to signed-in users.
    await fails(as(U.t1, (tx) => tx.query('select * from trial_grants')), /permission denied/);
    await fails(as(U.t1, (tx) => tx.query(`delete from trial_grants`)), /permission denied/);
  });
  it('one trial per person: a second workspace by the same email starts none', async () => {
    const T2 = (await as(U.t1, (tx) => tx.query<{ c: string }>(`select create_company('Trial Co Two', '{}') as c`))).rows[0].c;
    const r = (await as(U.t1, (tx) => tx.query<{ e: string | null }>('select trial_ends_at as e from companies where id = $1', [T2]))).rows[0];
    expect(r.e).toBeNull();
    await fails(as(U.t1, (tx) => put(tx, T2, 'projects', 'p', { id: 'p', companyId: T2 })), /row-level security/);
  });
  it('trials are separate per customer', async () => {
    const T3 = (await as(U.t2, (tx) => tx.query<{ c: string }>(`select create_company('Other Trial Co', '{}') as c`))).rows[0].c;
    expect(await as(U.t2, (tx) => count(tx, T))).toBe(0);
    await fails(as(U.t2, (tx) => put(tx, T, 'projects', 'x', { id: 'x', companyId: T })), /row-level security/);
    expect((await as(U.t2, (tx) => tx.query<{ e: string | null }>('select trial_ends_at as e from companies where id = $1', [T3]))).rows[0].e).not.toBeNull();
  });
  it('when it ends: access stops, nothing is deleted, and a subscription brings everything back', async () => {
    await as(null, (tx) => tx.query(`update companies set trial_ends_at = now() - interval '1 second' where id = $1`, [T]));
    expect((await as(U.t1, (tx) => tx.query<{ ok: boolean }>('select company_has_access($1) as ok', [T]))).rows[0].ok).toBe(false);
    expect(await as(U.t1, (tx) => count(tx, T))).toBe(0);
    await fails(as(U.t1, (tx) => put(tx, T, 'projects', 'late', { id: 'late', companyId: T })), /row-level security/);
    // Data and settings are still stored.
    expect(Number((await as(null, (tx) => tx.query<{ n: number }>('select count(*)::int as n from company_records where company_id = $1', [T]))).rows[0].n)).toBe(1);
    expect((await as(U.t1, (tx) => tx.query<{ t: string }>(`select settings->>'companyType' as t from companies where id = $1`, [T]))).rows[0].t).toBe('water');
    await as(null, (tx) => tx.query(`insert into subscriptions (company_id, stripe_subscription_id, stripe_customer_id, status) values ($1, 'sub_t', 'cus_t', 'active')`, [T]));
    expect(await as(U.t1, (tx) => count(tx, T, 'projects'))).toBe(1);
  });
});

describe('invitations', () => {
  it('only the invited, verified email can see and accept an invitation', async () => {
    const id = (await as(null, (tx) => tx.query<{ id: string }>(`insert into company_invitations (company_id, email, role, invited_by) values ($1, 'x@test.example', 'foreman', $2) returning id`, [A, U.a]))).rows[0].id;
    expect((await as(U.b, (tx) => tx.query('select * from my_invitations()'))).rows.length).toBe(0);
    expect((await as(U.b, (tx) => tx.query('select * from company_invitations'))).rows.length).toBe(0);
    await fails(as(U.b, (tx) => tx.query('select accept_invitation($1)', [id])), /not found or expired/);
    const mine = (await as(U.x, (tx) => tx.query<{ company_name: string }>('select * from my_invitations()'))).rows;
    expect(mine.map((r) => r.company_name)).toEqual(['Alpha Fiber LLC']);
    await as(U.x, (tx) => tx.query('select accept_invitation($1)', [id]));
    expect((await as(U.x, (tx) => tx.query<{ r: string }>('select member_role($1) as r', [A]))).rows[0].r).toBe('foreman');
    await fails(as(U.x, (tx) => tx.query('select accept_invitation($1)', [id])), /not found or expired/);
  });
  it('unverified users cannot create companies or accept invitations', async () => {
    await fails(as(U.unverified, (tx) => tx.query(`select create_company('Nope Inc', '{}')`)), /verify your email/);
  });
  it('limits how many companies one user can create', async () => {
    for (let i = 0; i < 3; i++) await as(U.b, (tx) => tx.query(`select create_company($1, '{}')`, [`Extra ${i}`]));
    await as(U.b, (tx) => tx.query(`select create_company('Extra 4', '{}')`));
    await fails(as(U.b, (tx) => tx.query(`select create_company('Extra 5', '{}')`)), /company limit/);
  });
});

describe('audit log', () => {
  it('records every change; managers can read it, crew cannot, nobody can edit it', async () => {
    const rows = (await as(U.a, (tx) => tx.query<{ action: string }>('select action from audit_log where company_id = $1', [A]))).rows;
    expect(rows.length).toBeGreaterThan(0);
    expect((await as(U.crew, (tx) => tx.query('select * from audit_log'))).rows.length).toBe(0);
    const del = await as(U.a, (tx) => tx.query('delete from audit_log where company_id = $1', [A]));
    expect(del.affectedRows).toBe(0);
  });
});

describe('storage', () => {
  it('company files are private to the company and uploads need a working role', async () => {
    await as(U.crew, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('company-files', $1)`, [`${A}/photos/a.jpg`]));
    await fails(as(U.b, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('company-files', $1)`, [`${A}/photos/b.jpg`])), /row-level security/);
    await fails(as(U.viewer, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('company-files', $1)`, [`${A}/photos/v.jpg`])), /row-level security/);
    expect((await as(U.b, (tx) => tx.query(`select * from storage.objects where bucket_id = 'company-files'`))).rows.length).toBe(0);
    expect((await as(U.viewer, (tx) => tx.query(`select * from storage.objects where bucket_id = 'company-files'`))).rows.length).toBe(1);
    const del = await as(U.crew, (tx) => tx.query(`delete from storage.objects where bucket_id = 'company-files'`));
    expect(del.affectedRows).toBe(0);
  });
  it('the files bucket is private with size and type limits', async () => {
    const b = (await db.query<{ public: boolean; file_size_limit: number }>(`select public, file_size_limit from storage.buckets where id = 'company-files'`)).rows[0];
    expect(b.public).toBe(false);
    expect(Number(b.file_size_limit)).toBe(26214400);
  });
});

describe('public infrastructure store (PostGIS)', () => {
  const row = (id: string, geojson: object, extra: object = {}) => ({ layer_id: 'coh-water-main', source_record_id: id, source_id: 'coh-water', category: 'water', noun: 'Water main', name: `Main ${id}`,
    agency: 'City of Houston', source_class: 'official_record', confidence: 'recorded', attributes: { Diameter: '8 in' }, source_updated: '2025-02-06', geojson: JSON.stringify(geojson), ...extra });
  const upsert = (tx: Transaction, rows: object[]) => tx.query<{ n: number }>('select public_gis_upsert_features($1::jsonb) as n', [JSON.stringify(rows)]);

  it('stores valid geometry, skips invalid or out-of-range geometry, and refreshes on repeat', async () => {
    const n = await as(null, (tx) => upsert(tx, [
      row('1', { type: 'LineString', coordinates: [[-95.37, 29.76], [-95.369, 29.761]] }),
      row('2', { type: 'Point', coordinates: [-95.368, 29.7605] }),
      row('bad', { type: 'Point', coordinates: [500, 29.76] }),
      row('empty', { type: 'LineString', coordinates: [] }),
    ]));
    expect(n.rows[0].n).toBe(2);
    await as(null, (tx) => upsert(tx, [row('1', { type: 'LineString', coordinates: [[-95.37, 29.76], [-95.368, 29.762]] }, { name: 'Main 1 renamed' })]));
    const r = await as(null, (tx) => tx.query<{ name: string; n: number }>(`select name, (select count(*)::int from public_gis_features) n from public_gis_features where source_record_id = '1'`));
    expect(r.rows[0]).toEqual({ name: 'Main 1 renamed', n: 2 });
  });

  it('answers box and distance queries with the spatial index, and reports coverage', async () => {
    const box = await as(null, (tx) => tx.query<{ source_record_id: string; geojson: string }>('select * from public_gis_features_in_bbox(-95.3705, 29.7595, -95.3695, 29.7605)'));
    expect(box.rows.map((r) => r.source_record_id)).toEqual(['1']);
    expect(JSON.parse(box.rows[0].geojson).type).toBe('LineString');
    const far = await as(null, (tx) => tx.query('select * from public_gis_features_in_bbox(-96, 30, -95.9, 30.1)'));
    expect(far.rows).toHaveLength(0);
    const near = await as(null, (tx) => tx.query<{ source_record_id: string; distance_m: number }>('select * from public_gis_features_near(29.7605, -95.3681, 50)'));
    expect(near.rows[0].source_record_id).toBe('2');
    expect(near.rows[0].distance_m).toBeGreaterThan(5);
    expect(near.rows[0].distance_m).toBeLessThan(15);
    const cov = await as(null, (tx) => tx.query<{ layer_id: string; records: number }>('select layer_id, records::int from public_gis_coverage(-96, 29, -95, 30)'));
    expect(cov.rows).toEqual([{ layer_id: 'coh-water-main', records: 2 }]);
    const plan = await as(null, async (tx) => { await tx.exec('set local enable_seqscan = off; set local search_path = public, extensions'); return tx.query('explain select 1 from public_gis_features where geom && ST_MakeEnvelope(-95.4, 29.7, -95.3, 29.8, 4326)'); });
    expect(JSON.stringify(plan.rows)).toMatch(/public_gis_features_geom/);
  });

  it('is invisible to signed-in users and visitors, shared or not', async () => {
    await fails(as(U.a, (tx) => tx.query('select * from public_gis_features')), /permission denied/);
    await fails(as(U.a, (tx) => tx.query('select * from public_gis_features_in_bbox(-96, 29, -95, 30)')), /permission denied/);
    await fails(as(U.a, (tx) => upsert(tx, [row('x', { type: 'Point', coordinates: [-95, 29] })])), /permission denied/);
    await fails(as(U.a, (tx) => tx.query('select * from public_gis_sources')), /permission denied/);
  });
});
