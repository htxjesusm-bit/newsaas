-- 0002: tenant data persistence, invitations, audit log, private file storage, and security hardening.
-- Safe to re-run. Requires 0001.

-- ---------- Helpers ----------

-- Role of the signed-in user in a company, or null. SECURITY DEFINER so policies can call it without
-- recursive RLS on company_members.
create or replace function member_role(cid text) returns text
language sql stable security definer set search_path = public as $$
  select role from company_members where company_id = cid and user_id = auth.uid();
$$;

-- Comped or internal companies. Only the service role can change this column (see column grants below).
alter table companies add column if not exists billing_exempt boolean not null default false;

-- Server-side paywall: an active, trialing or grace-period subscription, or an exempt company.
create or replace function company_has_access(cid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from companies where id = cid and billing_exempt)
      or exists (select 1 from subscriptions where company_id = cid and status in ('active', 'trialing', 'past_due'));
$$;

-- Which roles may read or write each record collection. MUST match src/core/data/permissions.ts
-- (parity is checked by supabase/tests/rls.test.ts).
create or replace function collection_roles(p_collection text, p_write boolean) returns text[]
language sql immutable as $$
  select case
    when p_collection like 'finance.%' then array['owner','admin','project_manager']
    when not p_write then array['owner','admin','project_manager','engineer','foreman','crew','viewer']
    when p_collection in ('approvals', 'ai.rules', 'staff') then array['owner','admin','project_manager']
    when p_collection like 'fiber.%' or p_collection like 'quality.%' or p_collection in (
      'ops.reports', 'ops.issues', 'ops.logs', 'ops.workOrders', 'gis.captures', 'plans', 'tasks', 'alerts', 'ai.reviews', 'ai.activity'
    ) then array['owner','admin','project_manager','engineer','foreman','crew']
    else array['owner','admin','project_manager','foreman']
  end;
$$;

create or replace function current_user_email() returns text
language sql stable security definer set search_path = public as $$
  select lower(email) from auth.users where id = auth.uid() and email_confirmed_at is not null;
$$;

-- ---------- Company table hardening ----------

-- Admins may change only these columns (not created_by, id or billing_exempt).
revoke update on companies from anon, authenticated;
grant update (name, logo_url, settings) on companies to authenticated;

-- Cap self-service company creation (limits free-trial abuse). Same signature as 0001.
create or replace function create_company(p_name text, p_settings jsonb default '{}'::jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); cid text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from auth.users where id = uid and email_confirmed_at is not null) then
    raise exception 'verify your email first';
  end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'company name is required'; end if;
  if (select count(*) from companies where created_by = uid) >= 5 then
    raise exception 'company limit reached; contact support';
  end if;
  insert into companies (name, settings, created_by) values (trim(p_name), coalesce(p_settings, '{}'::jsonb), uid) returning id into cid;
  insert into company_members (company_id, user_id, role) values (cid, uid, 'owner');
  return cid;
end $$;
revoke all on function create_company(text, jsonb) from public;
grant execute on function create_company(text, jsonb) to authenticated;

-- Members may see their co-members (names come from /api/team; this lets the UI resolve roles).
drop policy if exists "read co-members" on company_members;
create policy "read co-members" on company_members for select to authenticated
  using (member_role(company_id) is not null);

-- ---------- Subscription ordering (webhooks can arrive out of order) ----------
alter table subscriptions add column if not exists event_created bigint not null default 0;

-- ---------- Tenant records ----------

create table if not exists company_records (
  company_id text not null references companies(id) on delete cascade,
  collection text not null check (collection ~ '^[a-z][A-Za-z0-9_.]{1,40}$'),
  id text not null check (char_length(id) between 1 and 200),
  data jsonb not null check (octet_length(data::text) <= 500000),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (company_id, collection, id)
);
create index if not exists company_records_updated on company_records (company_id, updated_at desc);
alter table company_records enable row level security;

drop policy if exists "records read" on company_records;
create policy "records read" on company_records for select to authenticated
  using (member_role(company_id) = any (collection_roles(collection, false)) and company_has_access(company_id));
drop policy if exists "records insert" on company_records;
create policy "records insert" on company_records for insert to authenticated
  with check (member_role(company_id) = any (collection_roles(collection, true)) and company_has_access(company_id));
drop policy if exists "records update" on company_records;
create policy "records update" on company_records for update to authenticated
  using (member_role(company_id) = any (collection_roles(collection, true)) and company_has_access(company_id))
  with check (member_role(company_id) = any (collection_roles(collection, true)) and company_has_access(company_id));
drop policy if exists "records delete" on company_records;
create policy "records delete" on company_records for delete to authenticated
  using (member_role(company_id) = any (collection_roles(collection, true)) and company_has_access(company_id));

-- Integrity and workflow rules the client cannot bypass.
create or replace function enforce_record_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := member_role(new.company_id); old_status text; new_status text;
begin
  -- An embedded companyId must match the row's tenant.
  if new.data ? 'companyId' and new.data->>'companyId' is distinct from new.company_id then
    raise exception 'companyId mismatch' using errcode = '42501';
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then new.created_at := old.created_at; new.created_by := old.created_by; end if;
  -- Only reviewers may approve or return daily reports, or reopen approved ones.
  if new.collection = 'ops.reports' and auth.uid() is not null then
    -- Upserts run the INSERT trigger before conflict detection, so read the stored row in that case.
    old_status := case when tg_op = 'UPDATE' then old.data->>'status'
      else (select c.data->>'status' from company_records c where c.company_id = new.company_id and c.collection = new.collection and c.id = new.id) end;
    new_status := new.data->>'status';
    if new_status in ('approved', 'returned') and old_status is distinct from new_status
       and coalesce(r, '') not in ('owner', 'admin', 'project_manager') then
      raise exception 'only project managers, admins or owners can review daily reports' using errcode = '42501';
    end if;
    if old_status = 'approved' and new_status = 'approved'
       and coalesce(r, '') not in ('owner', 'admin', 'project_manager') then
      raise exception 'approved reports are locked' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists company_records_rules on company_records;
create trigger company_records_rules before insert or update on company_records
  for each row execute function enforce_record_rules();

-- ---------- Audit log ----------

create table if not exists audit_log (
  id bigint generated always as identity primary key,
  company_id text not null references companies(id) on delete cascade,
  actor uuid,
  action text not null,
  collection text,
  record_id text,
  summary text,
  at timestamptz not null default now()
);
create index if not exists audit_log_company on audit_log (company_id, at desc);
alter table audit_log enable row level security;
drop policy if exists "audit read" on audit_log;
create policy "audit read" on audit_log for select to authenticated
  using (member_role(company_id) in ('owner', 'admin', 'project_manager'));
-- No insert/update/delete policies: rows are written only by the trigger below (append-only for clients).

create or replace function audit_records() returns trigger
language plpgsql security definer set search_path = public as $$
declare rec company_records := coalesce(new, old);
begin
  -- Skip when the company itself is being deleted (cascade); its audit rows go with it.
  if not exists (select 1 from companies where id = rec.company_id) then return null; end if;
  insert into audit_log (company_id, actor, action, collection, record_id, summary)
  values (rec.company_id, auth.uid(), lower(tg_op), rec.collection, rec.id,
    left(coalesce(rec.data->>'name', rec.data->>'title', rec.data->>'code', rec.data->>'description', rec.data->>'text', ''), 160));
  return null;
end $$;
drop trigger if exists company_records_audit on company_records;
create trigger company_records_audit after insert or update or delete on company_records
  for each row execute function audit_records();

-- ---------- Invitations (consent-based joining) ----------

create table if not exists company_invitations (
  id uuid primary key default gen_random_uuid(),
  company_id text not null references companies(id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  role text not null check (role in ('owner','admin','project_manager','engineer','foreman','crew','viewer')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null
);
create unique index if not exists company_invitations_open on company_invitations (company_id, email) where accepted_at is null;
alter table company_invitations enable row level security;
drop policy if exists "invitations read" on company_invitations;
create policy "invitations read" on company_invitations for select to authenticated
  using (is_company_admin(company_id) or email = current_user_email());
-- Writes: service role (/api/team) and the functions below only.

-- Pending invitations for the signed-in, verified user, with the company name.
create or replace function my_invitations() returns table (id uuid, company_id text, company_name text, role text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, i.company_id, c.name, i.role, i.expires_at
  from company_invitations i join companies c on c.id = i.company_id
  where i.email = current_user_email() and i.accepted_at is null and i.expires_at > now();
$$;
revoke all on function my_invitations() from public;
grant execute on function my_invitations() to authenticated;

create or replace function accept_invitation(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare inv company_invitations; em text := current_user_email();
begin
  if auth.uid() is null or em is null then raise exception 'verify your email first'; end if;
  select * into inv from company_invitations where id = p_id for update;
  if inv.id is null or inv.email <> em or inv.accepted_at is not null or inv.expires_at <= now() then
    raise exception 'invitation not found or expired';
  end if;
  insert into company_members (company_id, user_id, role) values (inv.company_id, auth.uid(), inv.role)
    on conflict (company_id, user_id) do nothing;
  update company_invitations set accepted_at = now(), accepted_by = auth.uid() where id = p_id;
  return inv.company_id;
end $$;
revoke all on function accept_invitation(uuid) from public;
grant execute on function accept_invitation(uuid) to authenticated;

create or replace function decline_invitation(p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from company_invitations where id = p_id and email = current_user_email() and accepted_at is null;
$$;
revoke all on function decline_invitation(uuid) from public;
grant execute on function decline_invitation(uuid) to authenticated;

-- ---------- Storage ----------

-- Company files: private; folder 1 = company id. 25 MB per file; common field and office types only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('company-files', 'company-files', false, 26214400, array[
  'image/png','image/jpeg','image/webp','image/heic','image/heif','application/pdf','text/csv','text/plain',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword',
  'application/vnd.google-earth.kml+xml','application/vnd.google-earth.kmz','application/geo+json','application/json',
  'application/zip','application/octet-stream','video/mp4','video/quicktime'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

update storage.buckets set file_size_limit = 2000000, allowed_mime_types = array['image/png','image/jpeg','image/webp'] where id = 'company-logos';

drop policy if exists "company files read" on storage.objects;
create policy "company files read" on storage.objects for select to authenticated
  using (bucket_id = 'company-files' and member_role((storage.foldername(name))[1]) is not null
         and company_has_access((storage.foldername(name))[1]));
drop policy if exists "company files upload" on storage.objects;
create policy "company files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'company-files'
              and member_role((storage.foldername(name))[1]) in ('owner','admin','project_manager','engineer','foreman','crew')
              and company_has_access((storage.foldername(name))[1]));
drop policy if exists "company files delete" on storage.objects;
create policy "company files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'company-files' and member_role((storage.foldername(name))[1]) in ('owner','admin','project_manager'));
drop policy if exists "admins delete logos" on storage.objects;
create policy "admins delete logos" on storage.objects for delete to authenticated
  using (bucket_id = 'company-logos' and is_company_admin((storage.foldername(name))[1]));
