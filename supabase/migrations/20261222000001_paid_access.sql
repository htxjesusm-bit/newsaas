-- Create the workspace and its owner without issuing access. Preserve historical billing records.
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

-- Shared by company records and private storage policies. Existing Stripe agreements run to term.
create or replace function company_has_access(cid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from companies where id = cid and billing_exempt)
      or exists (select 1 from subscriptions where company_id = cid and (
           (status = 'active' and (current_period_end is null or current_period_end > now()))
        or (status = 'trialing' and current_period_end > now())
      ))
      or (is_developer(auth.uid()) and exists (select 1 from company_members where company_id = cid and user_id = auth.uid()));
$$;
