-- Removing map field records (gis.captures): who may delete which.
-- Crew members may remove their own field records that have not been approved. Approved records are evidence for
-- map records, so only managers (owner, admin, project manager) may remove them, as they may remove anyone's.
-- Row-level security already limits deletes to the company's field roles; this adds ownership and review state.
create or replace function enforce_capture_delete() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := member_role(old.company_id);
begin
  if old.collection <> 'gis.captures' then return old; end if;
  -- The service role (server jobs, account deletion) is not a member and is not limited here.
  if auth.uid() is null then return old; end if;
  if r in ('owner', 'admin', 'project_manager') then return old; end if;
  if coalesce(old.data->>'review', 'pending') = 'approved' then
    raise exception 'Approved field records can only be removed by a manager' using errcode = '42501';
  end if;
  if coalesce(old.data->>'byUserId', '') <> auth.uid()::text then
    raise exception 'You can only remove field records you captured' using errcode = '42501';
  end if;
  return old;
end $$;

drop trigger if exists capture_delete_rules on company_records;
create trigger capture_delete_rules before delete on company_records
  for each row when (old.collection = 'gis.captures') execute function enforce_capture_delete();
