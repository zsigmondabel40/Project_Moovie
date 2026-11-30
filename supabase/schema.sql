-- The Mentalist fan guide: database for accounts.
-- Paste this whole file into Supabase > SQL Editor and press Run.
-- It is safe to run more than once.
--
-- Accounts themselves (email, hashed password, confirmation) live in
-- Supabase Auth (auth.users). These tables only hold what a signed-in
-- person saves, and Row Level Security makes sure each person can read
-- and change only their own rows.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.episode_ratings (
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  episode_id  integer     not null,             -- TVmaze episode id
  stars       smallint    not null check (stars between 1 and 5),
  updated_at  timestamptz not null default now(),
  primary key (user_id, episode_id)
);

create table if not exists public.watched_episodes (
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  episode_id  integer     not null,
  watched_at  timestamptz not null default now(),
  primary key (user_id, episode_id)
);

create table if not exists public.game_scores (
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  level       text        not null check (level in ('easy', 'medium', 'hard')),
  best        smallint    not null check (best between 0 and 10),
  updated_at  timestamptz not null default now(),
  primary key (user_id, level)
);

-- ---------------------------------------------------------------------------
-- Row Level Security: signed-in users see and change only their own rows.
-- Visitors who are not signed in (the "anon" role) get no access at all.
-- ---------------------------------------------------------------------------

alter table public.episode_ratings  enable row level security;
alter table public.watched_episodes enable row level security;
alter table public.game_scores      enable row level security;

revoke all on public.episode_ratings, public.watched_episodes, public.game_scores from anon;
grant select, insert, update, delete
  on public.episode_ratings, public.watched_episodes, public.game_scores to authenticated;

drop policy if exists "own ratings" on public.episode_ratings;
create policy "own ratings" on public.episode_ratings
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own watched" on public.watched_episodes;
create policy "own watched" on public.watched_episodes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own scores" on public.game_scores;
create policy "own scores" on public.game_scores
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Community ratings: everyone may read the average per episode, but never
-- who gave which rating. The function runs with the owner's rights so it
-- can count all rows, and returns only the totals.
-- ---------------------------------------------------------------------------

create or replace function public.fan_ratings()
returns table (episode_id integer, average numeric, votes integer)
language sql
stable
security definer
set search_path = ''
as $$
  select r.episode_id,
         round(avg(r.stars)::numeric, 1) as average,
         count(*)::integer               as votes
  from public.episode_ratings as r
  group by r.episode_id;
$$;

revoke all on function public.fan_ratings() from public;
grant execute on function public.fan_ratings() to anon, authenticated;
