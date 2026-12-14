-- Research agent audit log: one row per research question (who, when, which tools with which arguments, which
-- sources, token use, errors). Written only by the server (service role). Owners and admins can read their own
-- company's rows; nobody else can read or write through the API. Also used for the per-company daily limit.
create table if not exists ai_research_log (
  id bigint generated always as identity primary key,
  company_id text not null,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  question text not null,
  model text,
  focus text,
  ms integer,
  error text,
  tools jsonb not null default '[]'::jsonb,
  sources jsonb not null default '[]'::jsonb,
  result_count integer not null default 0,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0
);
create index if not exists ai_research_log_company_time on ai_research_log (company_id, created_at desc);

alter table ai_research_log enable row level security;
drop policy if exists ai_research_log_read on ai_research_log;
create policy ai_research_log_read on ai_research_log for select
  using (member_role(company_id) = any (array['owner', 'admin']));
revoke insert, update, delete on ai_research_log from anon, authenticated;
