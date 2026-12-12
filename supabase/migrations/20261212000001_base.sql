-- 0001 base: the original schema.sql, made re-runnable (safe on databases where schema.sql was already applied).
-- FiberOps SaaS billing schema (Supabase / Postgres). Run once in the Supabase SQL editor.
-- This is the SaaS owner's subscription billing only. It is unrelated to contractors' job costing.

create table if not exists companies (
  id text primary key default gen_random_uuid()::text,
  name text not null check (char_length(name) between 2 and 120),
  logo_url text,
  settings jsonb not null default '{}'::jsonb,   -- location, timezone, units
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '',
  last_name text not null default '',
  business_name text not null default '',
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists company_members (
  company_id text not null references companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','project_manager','engineer','foreman','crew','viewer')),
  primary key (company_id, user_id)
);
create index if not exists company_members_user on company_members (user_id);

create table if not exists billing_customers (
  company_id text primary key,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists subscriptions (
  company_id text primary key,
  stripe_subscription_id text not null unique,
  stripe_customer_id text not null,
  status text not null,
  plan text,
  billing_interval text,
  price_id text,
  cancel_at_period_end boolean not null default false,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists payment_events (
  id text primary key,                 -- Stripe invoice id
  company_id text,
  stripe_customer_id text not null,
  status text not null,                -- paid | failed | open | void ...
  amount_cents bigint not null,
  currency text not null,
  description text,
  hosted_invoice_url text,
  invoice_pdf text,
  occurred_at timestamptz not null default now()
);
create index if not exists payment_events_company on payment_events (company_id, occurred_at desc);

-- Idempotency: each Stripe event is processed once.
create table if not exists stripe_events (
  id text primary key,
  type text not null,
  processed_at timestamptz not null default now()
);

-- RLS: browsers (anon key) may read only their own company's rows. Writes happen only via the service role in /api.
alter table companies enable row level security;
alter table profiles enable row level security;
alter table company_members enable row level security;
alter table billing_customers enable row level security;
alter table subscriptions enable row level security;
alter table payment_events enable row level security;
alter table stripe_events enable row level security;

drop policy if exists "read own membership" on company_members;
create policy "read own membership" on company_members for select using (user_id = auth.uid());
drop policy if exists "read own subscription" on subscriptions;
create policy "read own subscription" on subscriptions for select
  using (company_id in (select company_id from company_members where user_id = auth.uid()));
drop policy if exists "read own payments" on payment_events;
create policy "read own payments" on payment_events for select
  using (company_id in (select company_id from company_members where user_id = auth.uid()));
-- billing_customers and stripe_events have no policies: service role only.

-- ===== Accounts, onboarding and tenant isolation =====

-- Profile row is created from sign-up metadata by a trigger, so the browser never writes membership/roles.
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (user_id, first_name, last_name, business_name, terms_accepted_at)
  values (new.id,
    coalesce(left(new.raw_user_meta_data->>'first_name', 80), ''),
    coalesce(left(new.raw_user_meta_data->>'last_name', 80), ''),
    coalesce(left(new.raw_user_meta_data->>'business_name', 120), ''),
    nullif(new.raw_user_meta_data->>'terms_accepted_at', '')::timestamptz)
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Company creation is atomic and only allowed for verified emails. The creator becomes owner.
create or replace function create_company(p_name text, p_settings jsonb default '{}'::jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); cid text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from auth.users where id = uid and email_confirmed_at is not null) then
    raise exception 'verify your email first';
  end if;
  insert into companies (name, settings, created_by) values (trim(p_name), coalesce(p_settings, '{}'::jsonb), uid) returning id into cid;
  insert into company_members (company_id, user_id, role) values (cid, uid, 'owner');
  return cid;
end $$;
revoke all on function create_company(text, jsonb) from public;
grant execute on function create_company(text, jsonb) to authenticated;

create or replace function is_company_admin(cid text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from company_members where company_id = cid and user_id = auth.uid() and role in ('owner','admin'));
$$;

drop policy if exists "read own companies" on companies;
create policy "read own companies" on companies for select
  using (id in (select company_id from company_members where user_id = auth.uid()));
drop policy if exists "admins update company" on companies;
create policy "admins update company" on companies for update
  using (is_company_admin(id)) with check (is_company_admin(id));
drop policy if exists "read own profile" on profiles;
create policy "read own profile" on profiles for select using (user_id = auth.uid());
drop policy if exists "update own profile" on profiles;
create policy "update own profile" on profiles for update using (user_id = auth.uid()) with check (user_id = auth.uid());
-- No insert/delete policies on companies, company_members or profiles: only create_company(), the trigger and the service-role /api/team functions write them.

-- Company logos: public-read bucket, writes limited to a folder named after a company the user administers.
insert into storage.buckets (id, name, public) values ('company-logos', 'company-logos', true) on conflict (id) do nothing;
drop policy if exists "admins upload logos" on storage.objects;
create policy "admins upload logos" on storage.objects for insert to authenticated
  with check (bucket_id = 'company-logos' and is_company_admin((storage.foldername(name))[1]));
drop policy if exists "admins replace logos" on storage.objects;
create policy "admins replace logos" on storage.objects for update to authenticated
  using (bucket_id = 'company-logos' and is_company_admin((storage.foldername(name))[1]));
