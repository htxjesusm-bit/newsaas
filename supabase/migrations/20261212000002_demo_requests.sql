-- Demo requests from the public landing page. Visitors may only INSERT (no read, update or delete);
-- the team reads them in the Supabase dashboard (Table editor -> demo_requests) or with the service role.
create table if not exists public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 2 and 120),
  company text not null check (char_length(company) between 2 and 160),
  email text not null check (char_length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'),
  industry text not null check (industry in ('Fiber optic', 'Telecommunications', 'Underground construction', 'Utility', 'Engineering', 'Other')),
  crew_size text not null check (crew_size in ('1–5 people', '6–15 people', '16–50 people', '51–200 people', 'More than 200')),
  message text check (message is null or char_length(message) <= 2000),
  source text not null default 'landing' check (char_length(source) <= 40)
);

alter table public.demo_requests enable row level security;
revoke all on public.demo_requests from anon, authenticated;
grant insert on public.demo_requests to anon, authenticated;

drop policy if exists "Visitors can submit demo requests" on public.demo_requests;
create policy "Visitors can submit demo requests" on public.demo_requests
  for insert to anon, authenticated with check (true);
