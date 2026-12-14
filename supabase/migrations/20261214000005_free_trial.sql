-- 7-day free trial, started by the database when a customer creates their workspace.
--
-- * The dates live on the company row. Signed-in users may update only name, logo_url and settings (0002), so they
--   cannot change or extend them; only this function and the service role write them.
-- * One trial per person: trial_grants records the (lower-cased) email that received one, so deleting a workspace,
--   creating another or signing up again does not start a second trial. The table has row level security and no
--   policies: browsers cannot read or write it.
-- * Times are timestamptz (UTC); "expired" is decided by the database clock (now()), never the browser's.
-- * Nothing is deleted when a trial ends: company_has_access() simply stops granting access until a subscription
--   (Stripe webhook) or an exemption does.

alter table companies add column if not exists trial_started_at timestamptz;
alter table companies add column if not exists trial_ends_at timestamptz;

create table if not exists trial_grants (
  email text primary key,
  user_id uuid references auth.users(id) on delete set null,
  company_id text references companies(id) on delete set null,
  granted_at timestamptz not null default now()
);
alter table trial_grants enable row level security;
revoke all on trial_grants from anon, authenticated;

-- Same signature and checks as 0002, plus the trial.
create or replace function create_company(p_name text, p_settings jsonb default '{}'::jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); cid text; em text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select lower(email) into em from auth.users where id = uid and email_confirmed_at is not null;
  if em is null then raise exception 'verify your email first'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'company name is required'; end if;
  if (select count(*) from companies where created_by = uid) >= 5 then
    raise exception 'company limit reached; contact support';
  end if;
  insert into companies (name, settings, created_by) values (trim(p_name), coalesce(p_settings, '{}'::jsonb), uid) returning id into cid;
  insert into company_members (company_id, user_id, role) values (cid, uid, 'owner');
  insert into trial_grants (email, user_id, company_id) values (em, uid, cid) on conflict (email) do nothing;
  if found then
    update companies set trial_started_at = now(), trial_ends_at = now() + interval '7 days' where id = cid;
  end if;
  return cid;
end $$;
revoke all on function create_company(text, jsonb) from public;
grant execute on function create_company(text, jsonb) to authenticated;

-- Server-side paywall (replaces the 0003 version, same signature): adds a trial that has not ended.
create or replace function company_has_access(cid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from companies where id = cid and billing_exempt)
      or exists (select 1 from subscriptions where company_id = cid and status in ('active', 'trialing', 'past_due'))
      or exists (select 1 from companies where id = cid and trial_ends_at > now())
      or (is_developer(auth.uid()) and exists (select 1 from company_members where company_id = cid and user_id = auth.uid()));
$$;
