-- Automated tables use UUIDv8 with a reserved prefix. Real Table IDs are
-- UUIDv4. These fingerprints also exclude the six pre-marker smoke tests
-- without listing live replay identifiers in the companion repository.
create function private.is_automated_table_game(game_key uuid)
returns boolean language sql immutable strict parallel safe set search_path = ''
as $test$
  select game_key::text like '74657374-____-8%' or md5(game_key::text) in (
    '63d6b3cfcd4c69c66918934b2de1c354',
    '40c0c213b502c8e6ec5c5248bc8b4831',
    'e4a5f6a01f5141e6b8e6e1bb8b6fc941',
    'ccc65a1772329d96e8372278fc40dca0',
    'f7f2f63a84c687e5091213e2a3e6bb7d',
    '0cf60fdf95c622f4721e65a096dea11b'
  );
$test$;
revoke all on function private.is_automated_table_game(uuid) from public,anon;
grant execute on function private.is_automated_table_game(uuid) to authenticated,service_role;

-- Guard the base rows used by manual saves, automatic imports, ratings,
-- AI crew history and seat-only reports, even if an older client retries.
alter table public.games add constraint games_exclude_automation
  check (not private.is_automated_table_game(client_game_id));
alter table public.ai_crew_games add constraint crew_exclude_automation
  check (not private.is_automated_table_game(game_id));
alter table private.table_statistics_games add constraint statistics_exclude_automation
  check (not private.is_automated_table_game(game_id));
alter table private.flight_score_ledgers add constraint ledgers_exclude_automation
  check (not private.is_automated_table_game(game_id));

-- The optional weekly index predates the stats importer. Retain the original
-- test observations separately so existing report queries also exclude them.
do $isolate$
begin
  if to_regclass('private.online_review_turns') is not null then
    lock table private.online_review_turns in share row exclusive mode;
    create table private.automated_review_archive (like private.online_review_turns including all);
    alter table private.automated_review_archive enable row level security;
    revoke all on table private.automated_review_archive from public, anon, authenticated, service_role;
    with moved as (
      delete from private.online_review_turns
      where private.is_automated_table_game(game_id) returning *
    )
    insert into private.automated_review_archive select * from moved;
    alter table private.online_review_turns add constraint review_exclude_automation
      check (not private.is_automated_table_game(game_id));
  end if;
end $isolate$;
