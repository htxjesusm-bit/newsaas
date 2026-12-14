-- GIS Cloud connection per company: the company's own GIS Cloud API key and the layers it shows on the Ractify map.
-- Server only: RLS is on and no policies are granted, so signed-in users (and the browser) can never read the key.
-- The server checks the caller's role (owner / admin to change, any member to view the map) before using it.
create table if not exists public.gis_cloud_connections (
  company_id   text        primary key references companies(id) on delete cascade,
  api_key      text        not null check (length(api_key) between 16 and 128),
  -- Layers chosen for the map: [{ id, mapId, mapName, title, layer, noun, geometry, enabled }]
  layers       jsonb       not null default '[]'::jsonb,
  connected_by uuid,
  connected_at timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- Last request outcome, shown to admins in Data sources.
  last_ok_at   timestamptz,
  last_error   text,
  last_error_at timestamptz
);
alter table public.gis_cloud_connections enable row level security;
revoke all on public.gis_cloud_connections from anon, authenticated;
comment on table public.gis_cloud_connections is 'Per-company GIS Cloud API key and map layers. Server only; never exposed to clients.';
