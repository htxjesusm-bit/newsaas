/**
 * Data engine SQL on real Postgres + PostGIS (PGlite): record versions, removal marking, the job queue and
 * match candidates between sources.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';
import { beforeAll, describe, expect, it } from 'vitest';

const dir = join(__dirname, '..');
let db: PGlite;
const row = (layer: string, id: string, cat: string, coords: number[][], attrs: object = {}, extra: object = {}) => ({
  layer_id: layer, source_record_id: id, source_id: layer, category: cat, noun: 'Main', name: `${layer} ${id}`, agency: 'Test agency',
  source_class: 'official_record', confidence: 'recorded', attributes: attrs, geojson: JSON.stringify({ type: 'LineString', coordinates: coords }), ...extra,
});
const upsert = async (rows: object[]) => Number((await db.query<{ n: number }>('select public_gis_upsert_features($1::jsonb) as n', [JSON.stringify(rows)])).rows[0].n);

beforeAll(async () => {
  db = new PGlite({ extensions: { postgis } });
  await db.exec(readFileSync(join(__dirname, 'stubs.sql'), 'utf8'));
  for (const f of readdirSync(join(dir, 'migrations')).filter((x) => x.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(dir, 'migrations', f), 'utf8');
    if (!sql.startsWith('-- requires-extensions:')) await db.exec(sql); // pg_cron / pg_net: hosted Supabase only
  }
}, 60_000);

describe('versioned public records', () => {
  it('keeps the previous state when a publisher changes a record, and not when nothing changed', async () => {
    const line = [[-95.37, 29.76], [-95.369, 29.761]];
    expect(await upsert([row('L1', '1', 'water', line, { Diameter: '8 in' })])).toBe(1);
    await upsert([row('L1', '1', 'water', line, { Diameter: '8 in' })]);
    let r = (await db.query<{ version: number; evidence_class: string }>(`select version, evidence_class from public_gis_features where layer_id = 'L1'`)).rows[0];
    expect(r).toEqual({ version: 1, evidence_class: 'official_record' });
    await upsert([row('L1', '1', 'water', line, { Diameter: '12 in' })]);
    r = (await db.query<{ version: number; evidence_class: string }>(`select version, evidence_class from public_gis_features where layer_id = 'L1'`)).rows[0];
    expect(r.version).toBe(2);
    const v = (await db.query<{ change: string; attributes: { Diameter: string } }>(`select change, attributes from public_gis_feature_versions where layer_id = 'L1'`)).rows;
    expect(v).toEqual([{ change: 'updated', attributes: { Diameter: '8 in' } }]);
  });

  it('community and discovered records are unverified observations unless told otherwise', async () => {
    await upsert([row('OSM', '9', 'electric', [[-95, 29], [-95.001, 29.001]], {}, { source_class: 'community' })]);
    const r = (await db.query<{ evidence_class: string }>(`select evidence_class from public_gis_features where layer_id = 'OSM'`)).rows[0];
    expect(r.evidence_class).toBe('unverified_observation');
  });

  it('marks records missing from a complete harvest as removed, keeps them, and restores them when they return', async () => {
    const line = [[-95.2, 29.7], [-95.199, 29.701]];
    await upsert([row('L2', 'a', 'sewer', line), row('L2', 'b', 'sewer', line)]);
    const started = (await db.query<{ t: string }>('select (clock_timestamp() + interval \'1 second\')::text as t')).rows[0].t;
    await new Promise((r) => setTimeout(r, 1100));
    await upsert([row('L2', 'a', 'sewer', line)]);
    expect(Number((await db.query<{ n: number }>('select public_gis_mark_removed($1, $2::timestamptz) as n', ['L2', started])).rows[0].n)).toBe(1);
    const tile = (await db.query<{ source_record_id: string }>(`select source_record_id from public_gis_store_tile(-96, 29, -95, 30, array['L2'])`)).rows.map((x) => x.source_record_id);
    expect(tile).toEqual(['a']);
    expect((await db.query(`select 1 from public_gis_feature_versions where layer_id = 'L2' and change = 'removed'`)).rows).toHaveLength(1);
    await upsert([row('L2', 'b', 'sewer', line)]);
    expect((await db.query(`select 1 from public_gis_features where layer_id = 'L2' and removed_at is null`)).rows).toHaveLength(2);
  });
});

describe('job queue', () => {
  it('does not queue the same job twice while it is waiting, and claims each job once', async () => {
    const a = (await db.query<{ id: number | null }>(`select gis_enqueue('inspect_layer', 'k1', '{"u":1}') as id`)).rows[0].id;
    const b = (await db.query<{ id: number | null }>(`select gis_enqueue('inspect_layer', 'k1', '{"u":1}') as id`)).rows[0].id;
    expect(a).not.toBeNull(); expect(b).toBeNull();
    const first = (await db.query<{ id: number; attempts: number }>('select id, attempts from gis_claim_jobs(5, 60)')).rows;
    expect(first.map((j) => j.id)).toContain(Number(a)); expect(first[0].attempts).toBe(1);
    expect((await db.query('select id from gis_claim_jobs(5, 60)')).rows).toHaveLength(0);
    await db.query(`update gis_jobs set status = 'done' where id = $1`, [a]);
    expect((await db.query<{ id: number | null }>(`select gis_enqueue('inspect_layer', 'k1') as id`)).rows[0].id).not.toBeNull();
  });

  it('reclaims a job whose worker lease ran out', async () => {
    const id = (await db.query<{ id: number }>(`select gis_enqueue('probe_sources', 'lease') as id`)).rows[0].id;
    await db.query(`update gis_jobs set status = 'running', locked_until = now() - interval '1 minute' where id = $1`, [id]);
    expect((await db.query<{ id: number }>('select id from gis_claim_jobs(50, 60)')).rows.map((r) => Number(r.id))).toContain(Number(id));
  });
});

describe('match candidates', () => {
  it('pairs the same main published by two sources and leaves other utilities alone', async () => {
    const base = [[-95.5, 29.5], [-95.499, 29.5]];
    const shifted = [[-95.5, 29.50002], [-95.499, 29.50002]]; // about 2 m north
    await upsert([row('CITY', '1', 'water', base, { Diameter: '8 in' }), row('HUB', '7', 'water', shifted, { Diameter: '12 in' }), row('GASCO', '3', 'gas', base)]);
    const pairs = (await db.query<{ a_layer: string; b_layer: string; hausdorff_m: number; overlap_ratio: number }>(`select * from gis_match_candidates(-95.6, 29.4, -95.4, 29.6)`)).rows;
    expect(pairs).toHaveLength(1);
    expect([pairs[0].a_layer, pairs[0].b_layer]).toEqual(['CITY', 'HUB']);
    expect(pairs[0].hausdorff_m).toBeGreaterThan(1.5); expect(pairs[0].hausdorff_m).toBeLessThan(3);
    expect(pairs[0].overlap_ratio).toBeGreaterThan(0.95);
  });

  it('summarizes operations', async () => {
    const s = (await db.query<{ s: { features: { total: number }; jobs: { queued: number } } }>('select gis_ops_summary() as s')).rows[0].s;
    expect(s.features.total).toBeGreaterThan(0);
    expect(typeof s.jobs.queued).toBe('number');
  });
});
