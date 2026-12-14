-- requires-extensions: pg_cron, pg_net (hosted Supabase only; the local PGlite test database skips this file)
-- Makes sure pg_cron and pg_net are enabled, so the data engine's worker schedule (20261214000003) can run.
-- 20261214000003 enables them only when they are available; this migration requires them, and schedules the
-- worker if that migration had skipped it. Safe to re-run.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from cron.job where jobname = 'ractify-gis-worker') then
    perform cron.schedule('ractify-gis-worker', '*/10 * * * *', $job$
      select net.http_post(
        url := (select worker_url from public.gis_worker_config where id),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-token', (select token from public.gis_worker_config where id)),
        body := '{}'::jsonb,
        timeout_milliseconds := 300000)
    $job$);
  end if;
end $$;
