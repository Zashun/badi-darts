-- =============================================================================
-- BaDi Darts – Supabase Postgres Schema & Realtime Setup
-- Idempotent migration script: safe to run in Supabase SQL Editor.
-- Access model: Private friends/family app without mandatory login (open RLS).
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 40),
  avatar_color text not null default '#10b981',
  created_at timestamptz not null default now()
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  join_code text not null unique,
  mode text not null check (mode in ('x01', 'cricket', 'around_the_clock')),
  is_single_device boolean not null default true,
  settings jsonb not null default '{}'::jsonb,
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  current_turn_player_id uuid references public.players(id) on delete set null,
  winner_id uuid references public.players(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.match_players (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  turn_order int not null default 0,
  is_host boolean not null default false,
  unique (match_id, player_id)
);

create table if not exists public.throws (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  leg_number int not null default 1 check (leg_number >= 1),
  round_number int not null default 1 check (round_number >= 1),
  player_id uuid not null references public.players(id) on delete cascade,
  dart_index int not null check (dart_index between 1 and 3),
  segment int not null check ((segment between 0 and 20) or segment = 25),
  multiplier int not null check (multiplier between 1 and 3),
  score_value int not null check (score_value between 0 and 60),
  is_bust boolean not null default false,
  is_undone boolean not null default false,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. Indexes (FK columns & hot query paths)
-- -----------------------------------------------------------------------------

create index if not exists matches_created_at_idx on public.matches (created_at desc);
create index if not exists matches_current_turn_player_id_idx on public.matches (current_turn_player_id);
create index if not exists matches_winner_id_idx on public.matches (winner_id);

create index if not exists match_players_match_turn_idx on public.match_players (match_id, turn_order);
create index if not exists match_players_player_id_idx on public.match_players (player_id);

create index if not exists throws_match_created_idx on public.throws (match_id, created_at asc);
create index if not exists throws_player_id_idx on public.throws (player_id);
create index if not exists throws_match_active_idx on public.throws (match_id, created_at asc) where is_undone = false;

-- -----------------------------------------------------------------------------
-- 3. Data API Grants (explicit exposure for anon & authenticated roles)
-- -----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on table public.players to anon, authenticated;
grant select, insert, update, delete on table public.matches to anon, authenticated;
grant select, insert, update, delete on table public.match_players to anon, authenticated;
grant select, insert, update, delete on table public.throws to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Row Level Security (open policies for login-free family/friends usage)
-- -----------------------------------------------------------------------------

alter table public.players enable row level security;
alter table public.matches enable row level security;
alter table public.match_players enable row level security;
alter table public.throws enable row level security;

drop policy if exists "players_public_read" on public.players;
drop policy if exists "players_public_insert" on public.players;
drop policy if exists "players_public_update" on public.players;
drop policy if exists "players_public_delete" on public.players;

create policy "players_public_read" on public.players
  for select to anon, authenticated using (true);
create policy "players_public_insert" on public.players
  for insert to anon, authenticated with check (true);
create policy "players_public_update" on public.players
  for update to anon, authenticated using (true) with check (true);
create policy "players_public_delete" on public.players
  for delete to anon, authenticated using (true);

drop policy if exists "matches_public_read" on public.matches;
drop policy if exists "matches_public_insert" on public.matches;
drop policy if exists "matches_public_update" on public.matches;
drop policy if exists "matches_public_delete" on public.matches;

create policy "matches_public_read" on public.matches
  for select to anon, authenticated using (true);
create policy "matches_public_insert" on public.matches
  for insert to anon, authenticated with check (true);
create policy "matches_public_update" on public.matches
  for update to anon, authenticated using (true) with check (true);
create policy "matches_public_delete" on public.matches
  for delete to anon, authenticated using (true);

drop policy if exists "match_players_public_read" on public.match_players;
drop policy if exists "match_players_public_insert" on public.match_players;
drop policy if exists "match_players_public_update" on public.match_players;
drop policy if exists "match_players_public_delete" on public.match_players;

create policy "match_players_public_read" on public.match_players
  for select to anon, authenticated using (true);
create policy "match_players_public_insert" on public.match_players
  for insert to anon, authenticated with check (true);
create policy "match_players_public_update" on public.match_players
  for update to anon, authenticated using (true) with check (true);
create policy "match_players_public_delete" on public.match_players
  for delete to anon, authenticated using (true);

drop policy if exists "throws_public_read" on public.throws;
drop policy if exists "throws_public_insert" on public.throws;
drop policy if exists "throws_public_update" on public.throws;
drop policy if exists "throws_public_delete" on public.throws;

create policy "throws_public_read" on public.throws
  for select to anon, authenticated using (true);
create policy "throws_public_insert" on public.throws
  for insert to anon, authenticated with check (true);
create policy "throws_public_update" on public.throws
  for update to anon, authenticated using (true) with check (true);
create policy "throws_public_delete" on public.throws
  for delete to anon, authenticated using (true);

-- -----------------------------------------------------------------------------
-- 5. Realtime Publication (matches, match_players, throws)
-- -----------------------------------------------------------------------------

alter table public.matches replica identity full;
alter table public.match_players replica identity full;
alter table public.throws replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'matches'
  ) then
    alter publication supabase_realtime add table public.matches;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'match_players'
  ) then
    alter publication supabase_realtime add table public.match_players;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'throws'
  ) then
    alter publication supabase_realtime add table public.throws;
  end if;
end
$$;
