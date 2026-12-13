-- Public infrastructure data store (PostGIS). Public records (city, state, federal GIS, OpenStreetMap, discovered
-- public layers) are shared by every company, so they are stored once, never per tenant. Only the server
-- (service role) reads or writes these tables: RLS is on and nothing is granted to signed-in users or visitors.
-- Safe to re-run.

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
grant usage on schema extensions to service_role;

-- Catalog of sources and layers: the curated registry and layers found by discovery, with their health.
create table if not exists public.public_gis_sources (
  layer_id      text primary key,
  source_id     text not null,
  kind          text not null check (kind in ('registry', 'discovered')),
  url           text,
  title         text,
  provider      text,
  category      text,
  geometry_type text,
  crs           text,                 -- coordinate system the publisher stores (e.g. EPSG:2278); records are served in EPSG:4326
  extent        jsonb,                -- [west, south, east, north] in WGS 84 when the service states it
  license       text,
  attribution   text,
  last_edit     timestamptz,          -- publisher's last data edit, when the service reports it
  status        text not null default 'unknown' check (status in ('ok', 'degraded', 'down', 'unknown')),
  last_checked  timestamptz,
  last_ok       timestamptz,
  last_error    text,
  consecutive_failures integer not null default 0,
  record_count  bigint,
  meta          jsonb not null default '{}'::jsonb,
  updated_at    timestamptz not null default now()
);

-- Areas searched for public layers (0.2° cells), so a search is not repeated every visit.
create table if not exists public.public_gis_discovery_cells (
  cell        text primary key,
  searched_at timestamptz not null default now(),
  layer_ids   text[] not null default '{}'
);

-- Normalized public records with geometry in WGS 84 (EPSG:4326).
create table if not exists public.public_gis_features (
  layer_id         text not null,
  source_record_id text not null,
  source_id        text not null,
  category         text not null,      -- Ractify layer: water, sewer, storm, gas, pipeline, electric, telecom, pole, utility …
  noun             text,
  name             text,
  label            text,
  owner            text,
  agency           text not null,      -- publisher
  source_url       text,
  source_class     text not null check (source_class in ('official_record', 'regional_dataset', 'community', 'discovered')),
  confidence       text not null check (confidence in ('recorded', 'estimated', 'unknown')),
  license          text,
  attributes       jsonb not null default '{}'::jsonb,
  installed        text,
  source_updated   date,
  first_seen       timestamptz not null default now(),
  retrieved_at     timestamptz not null default now(),
  geom             extensions.geometry(Geometry, 4326) not null,
  primary key (layer_id, source_record_id)
);
create index if not exists public_gis_features_geom on public.public_gis_features using gist (geom);
create index if not exists public_gis_features_category on public.public_gis_features (category);
create index if not exists public_gis_features_retrieved on public.public_gis_features (retrieved_at);

alter table public.public_gis_sources enable row level security;
alter table public.public_gis_discovery_cells enable row level security;
alter table public.public_gis_features enable row level security;
revoke all on public.public_gis_sources, public.public_gis_discovery_cells, public.public_gis_features from anon, authenticated;

-- Insert or refresh records. rows: [{ layer_id, source_record_id, source_id, category, noun, name, label, owner, agency,
-- source_url, source_class, confidence, license, attributes, installed, source_updated, geojson }]. Invalid or empty
-- geometries are skipped, never stored; self-intersections are repaired with ST_MakeValid. Returns rows stored.
create or replace function public.public_gis_upsert_features(rows jsonb)
returns integer language plpgsql security invoker set search_path = public, extensions as $$
declare n integer;
begin
  with src as (
    select r, ST_SetSRID(ST_GeomFromGeoJSON(r->>'geojson'), 4326) as g
    from jsonb_array_elements(rows) r
    where r ? 'geojson' and r->>'layer_id' is not null and r->>'source_record_id' is not null
  ), ok as (
    select r, case when ST_IsValid(g) then g else ST_MakeValid(g) end as g from src
    where g is not null and not ST_IsEmpty(g)
      and ST_XMin(g) >= -180 and ST_XMax(g) <= 180 and ST_YMin(g) >= -90 and ST_YMax(g) <= 90
  )
  insert into public_gis_features as f (layer_id, source_record_id, source_id, category, noun, name, label, owner, agency, source_url,
    source_class, confidence, license, attributes, installed, source_updated, retrieved_at, geom)
  select r->>'layer_id', r->>'source_record_id', r->>'source_id', r->>'category', r->>'noun', r->>'name', r->>'label', r->>'owner',
    coalesce(r->>'agency', 'Unknown publisher'), r->>'source_url', r->>'source_class', r->>'confidence', r->>'license',
    coalesce(r->'attributes', '{}'::jsonb), r->>'installed', nullif(r->>'source_updated', '')::date, now(), g
  from ok
  on conflict (layer_id, source_record_id) do update set
    category = excluded.category, noun = excluded.noun, name = excluded.name, label = excluded.label, owner = excluded.owner,
    agency = excluded.agency, source_url = excluded.source_url, source_class = excluded.source_class, confidence = excluded.confidence,
    license = excluded.license, attributes = excluded.attributes, installed = excluded.installed, source_updated = excluded.source_updated,
    retrieved_at = now(), geom = excluded.geom;
  get diagnostics n = row_count;
  return n;
end $$;

-- Records intersecting a box, optionally limited to some layers. Geometry is returned as GeoJSON (6 decimals).
create or replace function public.public_gis_features_in_bbox(west float8, south float8, east float8, north float8, layers text[] default null, max_rows integer default 5000)
returns table (layer_id text, source_record_id text, category text, noun text, name text, label text, owner text, agency text,
  source_class text, confidence text, attributes jsonb, retrieved_at timestamptz, geojson text)
language sql stable security invoker set search_path = public, extensions as $$
  select f.layer_id, f.source_record_id, f.category, f.noun, f.name, f.label, f.owner, f.agency, f.source_class, f.confidence,
         f.attributes, f.retrieved_at, ST_AsGeoJSON(f.geom, 6)
  from public_gis_features f
  where f.geom && ST_MakeEnvelope(west, south, east, north, 4326)
    and ST_Intersects(f.geom, ST_MakeEnvelope(west, south, east, north, 4326))
    and (layers is null or f.layer_id = any(layers))
  limit least(greatest(max_rows, 1), 20000)
$$;

-- Records within radius_m of a point, nearest first, with the distance PostGIS measures on the ellipsoid.
create or replace function public.public_gis_features_near(lat float8, lng float8, radius_m float8, max_rows integer default 60)
returns table (layer_id text, source_record_id text, category text, noun text, name text, agency text, source_class text, distance_m float8)
language sql stable security invoker set search_path = public, extensions as $$
  select f.layer_id, f.source_record_id, f.category, f.noun, f.name, f.agency, f.source_class,
         ST_Distance(f.geom::geography, ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography)
  from public_gis_features f
  where ST_DWithin(f.geom::geography, ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography, least(radius_m, 2000))
  order by 8
  limit least(greatest(max_rows, 1), 500)
$$;

-- What is stored for an area, per layer: how many records and when they were last retrieved (coverage tracking).
create or replace function public.public_gis_coverage(west float8, south float8, east float8, north float8)
returns table (layer_id text, category text, records bigint, last_retrieved timestamptz)
language sql stable security invoker set search_path = public, extensions as $$
  select f.layer_id, min(f.category), count(*), max(f.retrieved_at)
  from public_gis_features f
  where f.geom && ST_MakeEnvelope(west, south, east, north, 4326)
  group by f.layer_id
$$;

revoke execute on function public.public_gis_upsert_features(jsonb) from public, anon, authenticated;
revoke execute on function public.public_gis_features_in_bbox(float8, float8, float8, float8, text[], integer) from public, anon, authenticated;
revoke execute on function public.public_gis_features_near(float8, float8, float8, integer) from public, anon, authenticated;
revoke execute on function public.public_gis_coverage(float8, float8, float8, float8) from public, anon, authenticated;
grant execute on function public.public_gis_upsert_features(jsonb) to service_role;
grant execute on function public.public_gis_features_in_bbox(float8, float8, float8, float8, text[], integer) to service_role;
grant execute on function public.public_gis_features_near(float8, float8, float8, integer) to service_role;
grant execute on function public.public_gis_coverage(float8, float8, float8, float8) to service_role;
grant all on public.public_gis_sources, public.public_gis_discovery_cells, public.public_gis_features to service_role;
