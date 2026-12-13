-- GIS: review rules for field records and audio uploads for voice notes.
-- Run after 20261212000003. Safe to run more than once.

create or replace function enforce_record_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := member_role(new.company_id); old_status text; new_status text; old_review text; new_review text;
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
  -- Field records (gis.captures) change the map only after review: only reviewers may approve or reject them,
  -- or change a decision once made. Crews can still create and edit their own pending records.
  if new.collection = 'gis.captures' and auth.uid() is not null then
    old_review := case when tg_op = 'UPDATE' then old.data->>'review'
      else (select c.data->>'review' from company_records c where c.company_id = new.company_id and c.collection = new.collection and c.id = new.id) end;
    new_review := coalesce(new.data->>'review', 'pending');
    if (new_review in ('approved', 'rejected') or coalesce(old_review, 'pending') in ('approved', 'rejected'))
       and old_review is distinct from new_review
       and coalesce(r, '') not in ('owner', 'admin', 'project_manager') then
      raise exception 'only project managers, admins or owners can review field records' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- Voice notes from the field (recorded as MP4/M4A/WebM/Ogg audio).
update storage.buckets
set allowed_mime_types = (
  select array_agg(distinct t) from unnest(allowed_mime_types || array['audio/mp4','audio/x-m4a','audio/mpeg','audio/webm','audio/ogg','video/webm']) as t)
where id = 'company-files';
