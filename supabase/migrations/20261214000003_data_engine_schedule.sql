-- Runs the data engine's background worker every 10 minutes from the database itself (Supabase pg_cron + pg_net),
-- so data collection keeps going with nobody signed in and independently of the hosting plan's cron limits.
-- The worker call carries a random token that only the database and the server (service role) can read.
-- Where pg_cron or pg_net is not available, this migration only creates the token table. Safe to re-run.

create table if not exists public.gis_worker_config (
  id          boolean primary key default true check (id),
  token       text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  worker_url  text not null default 'https://ractify.vercel.app/api/gis/public?job=worker',
  updated_at  timestamptz not null default now()
);
insert into public.gis_worker_config (id) values (true) on conflict (id) do nothing;
alter table public.gis_worker_config enable row level security;
revoke all on public.gis_worker_config from anon, authenticated;
grant all on public.gis_worker_config to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.unschedule(jobid) from cron.job where jobname = 'ractify-gis-worker';
    perform cron.schedule('ractify-gis-worker', '*/10 * * * *', $job$
      select net.http_post(
        url := (select worker_url from public.gis_worker_config where id),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-token', (select token from public.gis_worker_config where id)),
        body := '{}'::jsonb,
        timeout_milliseconds := 300000)
    $job$);
  end if;
end $$;
