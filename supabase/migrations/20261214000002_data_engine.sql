-- Infrastructure data engine: nationwide source catalog with review, versioned public records with evidence fields,
-- a background job queue, record matching across sources (conflation), and platform administrators.
-- Builds on 20261213000006_public_gis_store.sql. Server only: RLS on, nothing granted to visitors or signed-in users.
-- Safe to re-run.

-- ---------------------------------------------------------------- platform administrators
-- Ractify staff who run the data operations center. Not a company role: company owners are NOT platform admins.
create table if not exists public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  note       text,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;
grant all on public.platform_admins to service_role;
-- The accounts on the developer list (the Ractify owner) start as administrators.
insert into public.platform_admins (user_id, note)
select user_id, 'Seeded from developer_access' from public.developer_access on conflict (user_id) do nothing;

-- ---------------------------------------------------------------- source catalog
alter table public.public_gis_sources
  add column if not exists review_status    text not null default 'pending',
  add column if not exists utility_types    text[] not null default '{}',
  add column if not exists data_format      text,                 -- arcgis_feature, arcgis_map, wfs, geojson, shapefile, geopackage, kml, kmz, csv, gpx, other
  add column if not exists auth_required    boolean not null default false,
  add column if not exists refresh_hours    integer not null default 168,
  add column if not exists completeness     text,                 -- what inspection found, e.g. "12,400 records; diameter on 96%"
  add column if not exists states           text[] not null default '{}',
  add column if not exists license_status   text not null default 'unreviewed',
  add column if not exists evidence_class   text,                 -- class given to records of this source (see public_gis_features)
  add column if not exists discovered_via   text,                 -- arcgis_hub, data_gov, registry, admin
  add column if not exists fields           text[],
  add column if not exists inspection       jsonb not null default '{}'::jsonb,
  add column if not exists harvest          jsonb not null default '{}'::jsonb,  -- cursor of a harvest in progress
  add column if not exists last_harvest_at  timestamptz,
  add column if not exists harvested_records bigint,
  add column if not exists review_note      text,
  add column if not exists reviewed_by      uuid,
  add column if not exists reviewed_at      timestamptz,
  add column if not exists created_at       timestamptz not null default now();

do $$ begin
  alter table public.public_gis_sources add constraint public_gis_sources_review_chk check (review_status in ('pending', 'approved', 'rejected', 'disabled'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.public_gis_sources add constraint public_gis_sources_license_chk check (license_status in ('public_domain', 'open_license', 'terms_of_use', 'unreviewed', 'restricted'));
exception when duplicate_object then null; end $$;
-- Curated registry entries were reviewed when they were added.
update public.public_gis_sources set review_status = 'approved', discovered_via = coalesce(discovered_via, 'registry') where kind = 'registry' and review_status = 'pending';
create index if not exists public_gis_sources_review on public.public_gis_sources (review_status, kind);
create index if not exists public_gis_sources_states on public.public_gis_sources using gin (states);

-- ---------------------------------------------------------------- records: evidence and versions
alter table public.public_gis_features
  add column if not exists evidence_class      text not null default 'official_record',
  add column if not exists verification_method text,   -- as stated by the source (e.g. a city data-source code); null when not stated
  add column if not exists positional_accuracy text,   -- as stated by the source; null when not stated
  add column if not exists source_crs          text,
  add column if not exists review_status       text not null default 'unreviewed',
  add column if not exists content_hash        text,
  add column if not exists version             integer not null default 1,
  add column if not exists removed_at          timestamptz,
  add column if not exists processed_at        timestamptz not null default now();
do $$ begin
  -- What kind of record this is. Never "independently_verified" from a public source: that needs field evidence.
  alter table public.public_gis_features add constraint public_gis_features_evidence_chk check (evidence_class in (
    'official_record', 'digitized_drawing', 'customer_record', 'field_collected', 'independently_verified', 'ai_inferred', 'unverified_observation'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.public_gis_features add constraint public_gis_features_review_chk check (review_status in ('unreviewed', 'accepted', 'flagged', 'rejected'));
exception when duplicate_object then null; end $$;
create index if not exists public_gis_features_layer_seen on public.public_gis_features (layer_id, retrieved_at);

-- Earlier states of records: kept when a publisher changes or removes a record, never overwritten.
create table if not exists public.public_gis_feature_versions (
  layer_id         text not null,
  source_record_id text not null,
  version          integer not null,
  change           text not null check (change in ('updated', 'removed')),
  attributes       jsonb not null,
  content_hash     text,
  geom             extensions.geometry(Geometry, 4326) not null,
  valid_from       timestamptz not null,
  valid_to         timestamptz not null default now(),
  primary key (layer_id, source_record_id, version)
);
alter table public.public_gis_feature_versions enable row level security;
revoke all on public.public_gis_feature_versions from anon, authenticated;
grant all on public.public_gis_feature_versions to service_role;

-- Insert or refresh records (same input as before, plus optional evidence_class, verification_method,
-- positional_accuracy and source_crs). A record whose attributes or geometry changed gets a new version and its
-- previous state is kept in public_gis_feature_versions. Every record seen is stamped retrieved_at = now() and
-- restored if it had been marked removed. Invalid or empty geometries are skipped. Returns rows written.
create or replace function public.public_gis_upsert_features(rows jsonb)
returns integer language plpgsql security invoker set search_path = public, extensions as $$
declare n integer;
begin
  create temporary table if not exists _gis_in (
    layer_id text, source_record_id text, source_id text, category text, noun text, name text, label text, owner text, agency text,
    source_url text, source_class text, confidence text, license text, attributes jsonb, installed text, source_updated date,
    evidence_class text, verification_method text, positional_accuracy text, source_crs text, geom geometry, content_hash text
  ) on commit drop;
  truncate _gis_in;
  insert into _gis_in
  select r->>'layer_id', r->>'source_record_id', r->>'source_id', r->>'category', r->>'noun', r->>'name', r->>'label', r->>'owner',
    coalesce(r->>'agency', 'Unknown publisher'), r->>'source_url', r->>'source_class', r->>'confidence', r->>'license',
    coalesce(r->'attributes', '{}'::jsonb), r->>'installed', nullif(r->>'source_updated', '')::date,
    coalesce(nullif(r->>'evidence_class', ''), case r->>'source_class' when 'community' then 'unverified_observation' when 'discovered' then 'unverified_observation' else 'official_record' end),
    nullif(r->>'verification_method', ''), nullif(r->>'positional_accuracy', ''), nullif(r->>'source_crs', ''),
    g, md5(coalesce(r->'attributes', '{}'::jsonb)::text || encode(ST_AsBinary(g), 'hex'))
  from (
    select r, case when ST_IsValid(g0) then g0 else ST_MakeValid(g0) end as g
    from (
      select r, ST_SetSRID(ST_GeomFromGeoJSON(r->>'geojson'), 4326) as g0
      from jsonb_array_elements(rows) r
      where r ? 'geojson' and r->>'layer_id' is not null and r->>'source_record_id' is not null
    ) a
    where g0 is not null and not ST_IsEmpty(g0)
      and ST_XMin(g0) >= -180 and ST_XMax(g0) <= 180 and ST_YMin(g0) >= -90 and ST_YMax(g0) <= 90
  ) b;

  -- Keep the previous state of records that changed.
  insert into public_gis_feature_versions (layer_id, source_record_id, version, change, attributes, content_hash, geom, valid_from)
  select f.layer_id, f.source_record_id, f.version, 'updated', f.attributes, f.content_hash, f.geom, f.processed_at
  from public_gis_features f join _gis_in i on i.layer_id = f.layer_id and i.source_record_id = f.source_record_id
  where f.content_hash is not null and f.content_hash <> i.content_hash
  on conflict do nothing;

  insert into public_gis_features as f (layer_id, source_record_id, source_id, category, noun, name, label, owner, agency, source_url,
    source_class, confidence, license, attributes, installed, source_updated, retrieved_at, geom,
    evidence_class, verification_method, positional_accuracy, source_crs, content_hash, version, processed_at, removed_at)
  select layer_id, source_record_id, source_id, category, noun, name, label, owner, agency, source_url, source_class, confidence, license,
    attributes, installed, source_updated, now(), geom, evidence_class, verification_method, positional_accuracy, source_crs, content_hash, 1, now(), null
  from _gis_in
  on conflict (layer_id, source_record_id) do update set
    category = excluded.category, noun = excluded.noun, name = excluded.name, label = excluded.label, owner = excluded.owner,
    agency = excluded.agency, source_url = excluded.source_url, source_class = excluded.source_class, confidence = excluded.confidence,
    license = excluded.license, attributes = excluded.attributes, installed = excluded.installed, source_updated = excluded.source_updated,
    evidence_class = excluded.evidence_class, verification_method = excluded.verification_method,
    positional_accuracy = excluded.positional_accuracy, source_crs = coalesce(excluded.source_crs, f.source_crs),
    retrieved_at = now(), geom = excluded.geom, removed_at = null,
    version = case when f.content_hash is distinct from excluded.content_hash and f.content_hash is not null then f.version + 1 else f.version end,
    processed_at = case when f.content_hash is distinct from excluded.content_hash then now() else f.processed_at end,
    content_hash = excluded.content_hash;
  get diagnostics n = row_count;
  return n;
end $$;

-- After a COMPLETE harvest of a layer, records the publisher no longer serves are marked removed (kept, with a
-- version entry), never deleted. Returns how many were marked.
create or replace function public.public_gis_mark_removed(layer text, harvest_started timestamptz)
returns integer language plpgsql security invoker set search_path = public, extensions as $$
declare n integer;
begin
  insert into public_gis_feature_versions (layer_id, source_record_id, version, change, attributes, content_hash, geom, valid_from)
  select f.layer_id, f.source_record_id, f.version, 'removed', f.attributes, f.content_hash, f.geom, f.processed_at
  from public_gis_features f where f.layer_id = layer and f.removed_at is null and f.retrieved_at < harvest_started
  on conflict do nothing;
  update public_gis_features set removed_at = now(), version = version + 1
  where layer_id = layer and removed_at is null and retrieved_at < harvest_started;
  get diagnostics n = row_count;
  return n;
end $$;

-- Records in a box for the map, with evidence fields. Removed records are excluded.
create or replace function public.public_gis_store_tile(west float8, south float8, east float8, north float8, layers text[], max_rows integer default 4000)
returns table (layer_id text, source_record_id text, category text, noun text, name text, label text, owner text, agency text, source_url text,
  source_class text, confidence text, evidence_class text, verification_method text, positional_accuracy text, source_crs text,
  attributes jsonb, source_updated date, retrieved_at timestamptz, version integer, geojson text)
language sql stable security invoker set search_path = public, extensions as $$
  select f.layer_id, f.source_record_id, f.category, f.noun, f.name, f.label, f.owner, f.agency, f.source_url, f.source_class, f.confidence,
         f.evidence_class, f.verification_method, f.positional_accuracy, f.source_crs, f.attributes, f.source_updated, f.retrieved_at, f.version,
         ST_AsGeoJSON(f.geom, 6)
  from public_gis_features f
  where f.layer_id = any(layers) and f.removed_at is null
    and f.geom && ST_MakeEnvelope(west, south, east, north, 4326)
    and ST_Intersects(f.geom, ST_MakeEnvelope(west, south, east, north, 4326))
  limit least(greatest(max_rows, 1), 20000)
$$;

-- Earlier versions keep the old in_bbox / near / coverage contracts, now without removed records.
create or replace function public.public_gis_features_in_bbox(west float8, south float8, east float8, north float8, layers text[] default null, max_rows integer default 5000)
returns table (layer_id text, source_record_id text, category text, noun text, name text, label text, owner text, agency text,
  source_class text, confidence text, attributes jsonb, retrieved_at timestamptz, geojson text)
language sql stable security invoker set search_path = public, extensions as $$
  select f.layer_id, f.source_record_id, f.category, f.noun, f.name, f.label, f.owner, f.agency, f.source_class, f.confidence,
         f.attributes, f.retrieved_at, ST_AsGeoJSON(f.geom, 6)
  from public_gis_features f
  where f.removed_at is null and f.geom && ST_MakeEnvelope(west, south, east, north, 4326)
    and ST_Intersects(f.geom, ST_MakeEnvelope(west, south, east, north, 4326))
    and (layers is null or f.layer_id = any(layers))
  limit least(greatest(max_rows, 1), 20000)
$$;
create or replace function public.public_gis_features_near(lat float8, lng float8, radius_m float8, max_rows integer default 60)
returns table (layer_id text, source_record_id text, category text, noun text, name text, agency text, source_class text, distance_m float8)
language sql stable security invoker set search_path = public, extensions as $$
  select f.layer_id, f.source_record_id, f.category, f.noun, f.name, f.agency, f.source_class,
         ST_Distance(f.geom::geography, ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography)
  from public_gis_features f
  where f.removed_at is null and ST_DWithin(f.geom::geography, ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography, least(radius_m, 2000))
  order by 8
  limit least(greatest(max_rows, 1), 500)
$$;
create or replace function public.public_gis_coverage(west float8, south float8, east float8, north float8)
returns table (layer_id text, category text, records bigint, last_retrieved timestamptz)
language sql stable security invoker set search_path = public, extensions as $$
  select f.layer_id, min(f.category), count(*), max(f.retrieved_at)
  from public_gis_features f
  where f.removed_at is null and f.geom && ST_MakeEnvelope(west, south, east, north, 4326)
  group by f.layer_id
$$;

-- ---------------------------------------------------------------- background jobs
create table if not exists public.gis_jobs (
  id           bigserial primary key,
  kind         text not null,
  dedupe_key   text,
  payload      jsonb not null default '{}'::jsonb,
  status       text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed', 'cancelled')),
  priority     smallint not null default 5,     -- lower runs first
  attempts     integer not null default 0,
  max_attempts integer not null default 4,
  run_after    timestamptz not null default now(),
  locked_until timestamptz,
  started_at   timestamptz,
  finished_at  timestamptz,
  result       jsonb,
  error        text,
  created_by   text,
  created_at   timestamptz not null default now()
);
-- A job with the same key is not queued twice while one is waiting or running.
create unique index if not exists gis_jobs_open_key on public.gis_jobs (dedupe_key) where status in ('queued', 'running');
create index if not exists gis_jobs_due on public.gis_jobs (status, priority, run_after);
create index if not exists gis_jobs_recent on public.gis_jobs (finished_at desc);
create index if not exists gis_jobs_key on public.gis_jobs (dedupe_key);
alter table public.gis_jobs enable row level security;
revoke all on public.gis_jobs from anon, authenticated;
grant all on public.gis_jobs to service_role;
grant usage, select on sequence public.gis_jobs_id_seq to service_role;

-- Queues a job unless one with the same key is waiting or running. Returns the job id, or null when skipped.
create or replace function public.gis_enqueue(job_kind text, key text, job_payload jsonb default '{}'::jsonb, job_priority integer default 5, after timestamptz default now(), by_whom text default null)
returns bigint language plpgsql security invoker set search_path = public as $$
declare jid bigint;
begin
  insert into gis_jobs (kind, dedupe_key, payload, priority, run_after, created_by)
  values (job_kind, key, coalesce(job_payload, '{}'::jsonb), job_priority, coalesce(after, now()), by_whom)
  on conflict (dedupe_key) where status in ('queued', 'running') do nothing
  returning id into jid;
  return jid;
end $$;

-- Claims up to n due jobs for one worker (rows locked with SKIP LOCKED, so parallel workers never share a job).
-- A running job whose lease ran out (worker crashed or timed out) is claimed again.
create or replace function public.gis_claim_jobs(n integer, lease_seconds integer default 300)
returns setof public.gis_jobs language sql security invoker set search_path = public as $$
  update gis_jobs j set status = 'running', attempts = j.attempts + 1, started_at = now(), locked_until = now() + make_interval(secs => lease_seconds)
  where j.id in (
    select id from gis_jobs
    where (status = 'queued' and run_after <= now()) or (status = 'running' and locked_until < now())
    order by priority, run_after
    limit greatest(n, 0)
    for update skip locked
  )
  returning j.*
$$;

-- ---------------------------------------------------------------- record matching (conflation)
-- Pairs of records from different source layers that may describe the same asset. Source records are never
-- changed or deleted by matching; a match is a separate, reviewable statement with its measurements.
create table if not exists public.gis_feature_matches (
  id            bigserial primary key,
  a_layer       text not null,
  a_id          text not null,
  b_layer       text not null,
  b_id          text not null,
  category      text not null,
  relation      text not null check (relation in ('same_asset_probable', 'partial_overlap', 'parallel_nearby', 'attribute_conflict')),
  distance_m    double precision,
  hausdorff_m   double precision,
  overlap_ratio double precision,
  attr_agree    jsonb not null default '{}'::jsonb,
  attr_conflict jsonb not null default '{}'::jsonb,
  newer_side    text check (newer_side in ('a', 'b')),
  score         real,
  method        text not null default 'rules' check (method in ('rules', 'ai_suggested', 'human')),
  status        text not null default 'proposed' check (status in ('proposed', 'confirmed', 'rejected')),
  ai_note       text,
  reviewed_by   uuid,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (a_layer, a_id, b_layer, b_id)
);
create index if not exists gis_feature_matches_a on public.gis_feature_matches (a_layer, a_id);
create index if not exists gis_feature_matches_b on public.gis_feature_matches (b_layer, b_id);
create index if not exists gis_feature_matches_status on public.gis_feature_matches (status, relation);
alter table public.gis_feature_matches enable row level security;
revoke all on public.gis_feature_matches from anon, authenticated;
grant all on public.gis_feature_matches to service_role;
grant usage, select on sequence public.gis_feature_matches_id_seq to service_role;

-- Candidate pairs in a box: same utility category (gas and pipeline compared together), different source layers,
-- within tolerance. Distances are in meters on a local equirectangular scale (accurate to well under 1% at these
-- distances). Lines: Hausdorff distance and the share of the shorter line within buffer_m of the other.
drop function if exists public.gis_match_candidates(float8, float8, float8, float8, float8, integer);
create or replace function public.gis_match_candidates(west float8, south float8, east float8, north float8, buffer_m float8 default 12, max_pairs integer default 2000)
returns table (a_layer text, a_id text, b_layer text, b_id text, category text, geometry text, distance_m float8, hausdorff_m float8, overlap_ratio float8,
  a_length_m float8, b_length_m float8,
  a_attributes jsonb, b_attributes jsonb, a_updated date, b_updated date, a_class text, b_class text, a_agency text, b_agency text)
language sql stable security invoker set search_path = public, extensions as $$
  with box as (select ST_MakeEnvelope(west, south, east, north, 4326) as g, cos(radians((south + north) / 2)) as k),
  f as (
    select x.*, case when x.category = 'pipeline' then 'gas' else x.category end as cat,
           ST_Scale(x.geom, (select k from box) * 111320, 110540) as m
    from public_gis_features x
    where x.removed_at is null and x.geom && (select g from box)
  )
  select a.layer_id, a.source_record_id, b.layer_id, b.source_record_id, a.category, ST_GeometryType(a.geom),
    ST_Distance(a.m, b.m),
    case when ST_Dimension(a.geom) = 1 and ST_Dimension(b.geom) = 1 then ST_HausdorffDistance(a.m, b.m) end,
    case when ST_Dimension(a.geom) = 1 and ST_Dimension(b.geom) = 1 and least(ST_Length(a.m), ST_Length(b.m)) > 0 then
      least(1.0, ST_Length(ST_Intersection(case when ST_Length(a.m) <= ST_Length(b.m) then a.m else b.m end,
                                           ST_Buffer(case when ST_Length(a.m) <= ST_Length(b.m) then b.m else a.m end, buffer_m))) / least(ST_Length(a.m), ST_Length(b.m))) end,
    ST_Length(a.m), ST_Length(b.m),
    a.attributes, b.attributes, a.source_updated, b.source_updated, a.source_class, b.source_class, a.agency, b.agency
  from f a join f b
    on a.cat = b.cat and a.layer_id < b.layer_id and ST_Dimension(a.geom) = ST_Dimension(b.geom)
   and ST_DWithin(a.m, b.m, case when ST_Dimension(a.geom) = 0 then least(buffer_m, 8) else buffer_m end)
  limit least(greatest(max_pairs, 1), 10000)
$$;

-- ---------------------------------------------------------------- operations summary
create or replace function public.gis_ops_summary()
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'sources', (select jsonb_build_object(
        'total', count(*),
        'approved', count(*) filter (where review_status = 'approved'),
        'pending', count(*) filter (where review_status = 'pending'),
        'rejected', count(*) filter (where review_status = 'rejected'),
        'disabled', count(*) filter (where review_status = 'disabled'),
        'active', count(*) filter (where review_status = 'approved' and status in ('ok', 'degraded')),
        'down', count(*) filter (where status = 'down'),
        'harvested', count(*) filter (where last_harvest_at is not null),
        'licenseUnreviewed', count(*) filter (where license_status = 'unreviewed'),
        'licenseRestricted', count(*) filter (where license_status = 'restricted')) from public_gis_sources),
    'byState', coalesce((select jsonb_object_agg(st, n) from (select unnest(states) st, count(*) n from public_gis_sources where review_status <> 'rejected' group by 1) s), '{}'::jsonb),
    'byCategory', coalesce((select jsonb_object_agg(coalesce(category, 'unclassified'), n) from (select category, count(*) n from public_gis_sources where review_status <> 'rejected' group by 1) s), '{}'::jsonb),
    'features', (select jsonb_build_object('total', count(*), 'removed', count(*) filter (where removed_at is not null),
        'changedLast7d', count(*) filter (where processed_at > now() - interval '7 days' and version > 1)) from public_gis_features),
    'featuresByCategory', coalesce((select jsonb_object_agg(category, n) from (select category, count(*) n from public_gis_features where removed_at is null group by 1) s), '{}'::jsonb),
    'featuresByEvidence', coalesce((select jsonb_object_agg(evidence_class, n) from (select evidence_class, count(*) n from public_gis_features where removed_at is null group by 1) s), '{}'::jsonb),
    'jobs', (select jsonb_build_object(
        'queued', count(*) filter (where status = 'queued'),
        'running', count(*) filter (where status = 'running'),
        'failed24h', count(*) filter (where status = 'failed' and finished_at > now() - interval '24 hours'),
        'done24h', count(*) filter (where status = 'done' and finished_at > now() - interval '24 hours'),
        'lastFinished', max(finished_at)) from gis_jobs),
    'matches', (select jsonb_object_agg(relation || ':' || status, n) from (select relation, status, count(*) n from gis_feature_matches group by 1, 2) s)
  )
$$;

revoke execute on function public.public_gis_upsert_features(jsonb) from public, anon, authenticated;
revoke execute on function public.public_gis_mark_removed(text, timestamptz) from public, anon, authenticated;
revoke execute on function public.public_gis_store_tile(float8, float8, float8, float8, text[], integer) from public, anon, authenticated;
revoke execute on function public.public_gis_features_in_bbox(float8, float8, float8, float8, text[], integer) from public, anon, authenticated;
revoke execute on function public.public_gis_features_near(float8, float8, float8, integer) from public, anon, authenticated;
revoke execute on function public.public_gis_coverage(float8, float8, float8, float8) from public, anon, authenticated;
revoke execute on function public.gis_enqueue(text, text, jsonb, integer, timestamptz, text) from public, anon, authenticated;
revoke execute on function public.gis_claim_jobs(integer, integer) from public, anon, authenticated;
revoke execute on function public.gis_match_candidates(float8, float8, float8, float8, float8, integer) from public, anon, authenticated;
revoke execute on function public.gis_ops_summary() from public, anon, authenticated;
grant execute on function public.public_gis_upsert_features(jsonb) to service_role;
grant execute on function public.public_gis_mark_removed(text, timestamptz) to service_role;
grant execute on function public.public_gis_store_tile(float8, float8, float8, float8, text[], integer) to service_role;
grant execute on function public.public_gis_features_in_bbox(float8, float8, float8, float8, text[], integer) to service_role;
grant execute on function public.public_gis_features_near(float8, float8, float8, integer) to service_role;
grant execute on function public.public_gis_coverage(float8, float8, float8, float8) to service_role;
grant execute on function public.gis_enqueue(text, text, jsonb, integer, timestamptz, text) to service_role;
grant execute on function public.gis_claim_jobs(integer, integer) to service_role;
grant execute on function public.gis_match_candidates(float8, float8, float8, float8, float8, integer) to service_role;
grant execute on function public.gis_ops_summary() to service_role;
