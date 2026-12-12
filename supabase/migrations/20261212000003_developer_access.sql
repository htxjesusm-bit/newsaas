-- 0003: development-only subscription bypass for named developer accounts. Safe to re-run. Requires 0002.
--
-- While Ractify is being built, accounts listed in developer_access get full access to every company they
-- belong to, with or without a subscription. Sign-in, roles and company isolation still apply: a developer
-- only reaches companies they are a member of, with the permissions of their role there.
--
-- ONE SWITCH, before launch:   update app_config set developer_access_enabled = false;
-- (or untick the box in Supabase -> Table editor -> app_config). Every subscription check, in the
-- database, the API and the app, reads this same switch, so turning it off restores the paywall at once.
--
-- Customers can never turn this on: both tables have row-level security with no policies and no grants,
-- so only the service role (Supabase dashboard, SQL editor, server code) can read or change them.

create table if not exists developer_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists app_config (
  id boolean primary key default true check (id), -- exactly one row
  developer_access_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into app_config (id) values (true) on conflict (id) do nothing;

alter table developer_access enable row level security;
alter table app_config enable row level security;
revoke all on developer_access from anon, authenticated;
revoke all on app_config from anon, authenticated;

-- True when the switch is on and the user is on the developer list.
create or replace function is_developer(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select developer_access_enabled from app_config where id), false)
     and exists (select 1 from developer_access where user_id = uid);
$$;
revoke all on function is_developer(uuid) from public, anon, authenticated;
grant execute on function is_developer(uuid) to service_role;

-- Server-side paywall (replaces the 0002 version, same signature): an active, trialing or grace-period
-- subscription, an exempt company, or (development only) a listed developer who is a member of the company.
create or replace function company_has_access(cid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from companies where id = cid and billing_exempt)
      or exists (select 1 from subscriptions where company_id = cid and status in ('active', 'trialing', 'past_due'))
      or (is_developer(auth.uid()) and exists (select 1 from company_members where company_id = cid and user_id = auth.uid()));
$$;
