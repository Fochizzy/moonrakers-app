-- Online games played with AI crew, kept apart from every other game.
--
-- They are for the player's own page only and must never count in rankings,
-- ratings, history or stats. So they get a table of their own rather than a
-- flag on public.games: no function, view, trigger or policy that reads games
-- can pick one up by leaving out a filter, and nothing else may read this
-- table. Friends in such a game are only names inside the result.
--
-- This only adds things: one table, its policies, its deleted-account guard,
-- and a trigger on public.profiles that empties it when an account is deleted.

create table public.ai_crew_games (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on update cascade on delete cascade,
  -- The online table's own id for the game. Logging it twice keeps one row.
  game_id uuid not null,
  -- Which seat in the result was the owner's.
  seat smallint not null check (seat between 0 and 4),
  result jsonb not null,
  created_at timestamptz not null default now(),
  constraint ai_crew_games_profile_game_key unique (profile_id, game_id),
  constraint ai_crew_games_result_check check (
    jsonb_typeof(result) = 'object'
    and result @> '{"kind": "moonrakers-table-result", "v": 1}'::jsonb
    and lower(result ->> 'gameId') is not distinct from game_id::text
  ),
  constraint ai_crew_games_result_size_check check (octet_length(result::text) <= 262144)
);

comment on table public.ai_crew_games is
  'Online games with AI crew, for their owner''s page only. Never read this from rankings, ratings, history or stats.';

alter table public.ai_crew_games enable row level security;

create policy "ai_crew_games_select_self"
on public.ai_crew_games
for select
to authenticated
using ((select auth.uid()) = profile_id);

create policy "ai_crew_games_insert_self"
on public.ai_crew_games
for insert
to authenticated
with check ((select auth.uid()) = profile_id);

create policy "ai_crew_games_delete_self"
on public.ai_crew_games
for delete
to authenticated
using ((select auth.uid()) = profile_id);

-- New tables start with grants to both API roles. Take them all away, then
-- give signed-in players only what the page does: a saved game never changes.
revoke all on table public.ai_crew_games from public, anon, authenticated;
grant select, delete on table public.ai_crew_games to authenticated;
grant insert (profile_id, game_id, seat, result) on table public.ai_crew_games to authenticated;

-- A deleted account's token stays valid for up to an hour; see
-- 20261212061817_moonrakers_deleted_account_write_guard.sql.
create trigger refuse_deleted_owner
before insert or update of profile_id on public.ai_crew_games
for each row execute function private.refuse_deleted_profile_id();

-- delete_my_profile keeps the profile row as a tombstone, so the foreign key
-- does not remove these. The deletion sets deleted_at in its own transaction
-- while it holds the lock that refuse_deleted_owner waits on, so no game can
-- slip in behind this.
create function private.remove_deleted_profile_ai_crew_games()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.ai_crew_games
  where public.ai_crew_games.profile_id = new.id;
  return null;
end;
$$;

revoke all on function private.remove_deleted_profile_ai_crew_games() from public, anon, authenticated;

create trigger remove_deleted_profile_ai_crew_games
after update of deleted_at on public.profiles
for each row
when (old.deleted_at is null and new.deleted_at is not null)
execute function private.remove_deleted_profile_ai_crew_games();
