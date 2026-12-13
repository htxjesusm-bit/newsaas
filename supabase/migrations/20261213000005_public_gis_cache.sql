-- Shared cache of public reference records (city, state and federal GIS, OpenStreetMap), one row per source layer and
-- map tile. The same public data serves every company, so it is stored once, never per tenant. Only the server
-- (service role) reads or writes it: RLS is on and no policies are granted to signed-in users.
create table if not exists public.public_gis_tiles (
  layer_id     text        not null,
  z            smallint    not null check (z between 0 and 22),
  x            integer     not null,
  y            integer     not null,
  records      jsonb       not null default '[]'::jsonb,
  record_count integer     not null default 0,
  truncated    boolean     not null default false,
  fetched_at   timestamptz not null default now(),
  west  double precision not null,
  south double precision not null,
  east  double precision not null,
  north double precision not null,
  primary key (layer_id, z, x, y)
);
create index if not exists public_gis_tiles_bbox on public.public_gis_tiles (west, east, south, north);
create index if not exists public_gis_tiles_age on public.public_gis_tiles (fetched_at);
alter table public.public_gis_tiles enable row level security;
revoke all on public.public_gis_tiles from anon, authenticated;
comment on table public.public_gis_tiles is 'Cached public reference GIS records by source layer and tile. Server only. Publisher licenses and attribution are kept in the app source registry.';
