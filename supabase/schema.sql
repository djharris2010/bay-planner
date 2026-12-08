-- Bay Planner database (Supabase / Postgres). Run once in the Supabase SQL editor.
-- Every row belongs to the signed-in user (user_id defaults to auth.uid()). Row level security lets a user
-- read and write only their own rows. Crew sharing comes later as a separate table and policy.
-- The site's anon key can only reach rows through these policies. The spot finder (GitHub Actions) reads with the
-- service key, kept as a repository secret, and publishes only per-type counts and thumbs-down suggestion ids.

create table if not exists public.spots (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.feedback (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  spot_id text not null,
  data jsonb not null,
  at timestamptz not null,
  primary key (user_id, id)
);

create table if not exists public.results (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  data jsonb not null,
  deleted boolean not null default false,
  at timestamptz not null,
  primary key (user_id, id)
);

alter table public.spots enable row level security;
alter table public.feedback enable row level security;
alter table public.results enable row level security;

do $$
declare t text;
begin
  foreach t in array array['spots', 'feedback', 'results'] loop
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- Table access for signed-in users (RLS above still limits them to their own rows). Newer Supabase projects can
-- leave new tables unexposed to the API; these grants make it explicit. Signed-out visitors (anon) get nothing.
grant select, insert, update, delete on public.spots, public.feedback, public.results to authenticated;
revoke all on public.spots, public.feedback, public.results from anon;
