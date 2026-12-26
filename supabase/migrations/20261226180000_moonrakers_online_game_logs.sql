-- The card log of online games between people: missions and where they were
-- flown, assists, and every ship part and crew card seen or bought.
--
-- Only online games have one, so it sits beside public.games and not inside
-- it. No ranking, rating or rollup reads it. It holds seats and cards, never
-- names: who sat where comes from game_participants, whose start_order 0 is
-- the seat in first_seat. Games with AI crew never come here.
--
-- This only adds things: one table and its policies.

create table public.online_game_logs (
  -- Deleting the game deletes its log.
  game_id uuid primary key references public.games(id) on delete cascade,
  first_seat smallint not null check (first_seat between 0 and 4),
  log jsonb not null,
  created_at timestamptz not null default now(),
  constraint online_game_logs_log_check check (
    jsonb_typeof(log) = 'object' and log @> '{"v": 1}'::jsonb
  ),
  constraint online_game_logs_log_size_check check (octet_length(log::text) <= 262144)
);

comment on table public.online_game_logs is
  'Missions, assists and cards of online games. Extra data for its own page only; never read this from rankings, ratings or stats.';

alter table public.online_game_logs enable row level security;

create policy "online_game_logs_select_participants"
on public.online_game_logs
for select
to authenticated
using (
  exists (
    select 1
    from public.game_participants
    where public.game_participants.game_id = public.online_game_logs.game_id
      and public.game_participants.profile_id = (select auth.uid())
  )
);

-- Whoever saved the game saves its log. A deleted account saves neither.
create policy "online_game_logs_insert_host"
on public.online_game_logs
for insert
to authenticated
with check (
  exists (
    select 1
    from public.games
    where public.games.id = public.online_game_logs.game_id
      and public.games.host_profile_id = (select auth.uid())
  )
  and exists (
    select 1
    from public.profiles
    where public.profiles.id = (select auth.uid())
      and public.profiles.deleted_at is null
  )
);

-- New tables start with grants to both API roles. Take them all away, then
-- give signed-in players only what the app does: a saved log never changes.
revoke all on table public.online_game_logs from public, anon, authenticated;
grant select on table public.online_game_logs to authenticated;
grant insert (game_id, first_seat, log) on table public.online_game_logs to authenticated;
