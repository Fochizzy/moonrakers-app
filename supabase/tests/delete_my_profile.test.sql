-- Run with psql -v ON_ERROR_STOP=1 against a disposable database with the app migrations.
begin;

create function pg_temp.assert_delete(condition boolean, detail text)
returns void language plpgsql as $$
begin
  if condition is distinct from true then
    raise exception '%', detail;
  end if;
end;
$$;

-- Several checks below (chart-setup defaults, the empty state) only hold when
-- the test's profiles are the only ones, so refuse to run anywhere else.
do $$
begin
  if exists (
    select 1 from public.profiles
    where id::text not like '1000000a-0000-4000-8000-0000000000__'
  ) then
    raise exception 'delete_my_profile.test.sql needs a disposable database with no other profiles';
  end if;
end;
$$;

select set_config('app.skip_rollup_trigger', 'true', true);

-- 21 deletes their account; 22 is a teammate whose data must survive untouched.
-- 22 and 24 delete at the end to exercise the tombstone-name fallbacks.
insert into auth.users (id, email) values
  ('1000000a-0000-4000-8000-000000000021', 'delete-me@example.invalid'),
  ('1000000a-0000-4000-8000-000000000022', 'delete-mate@example.invalid'),
  ('1000000a-0000-4000-8000-000000000024', 'delete-third@example.invalid');
insert into public.profiles (id, player_name, display_name, favorite_color, assigned_card_art_index) values
  ('1000000a-0000-4000-8000-000000000021', 'DeleteMe', 'DeleteMe', 'red', 3),
  ('1000000a-0000-4000-8000-000000000022', 'DeleteMate', 'DeleteMate', 'blue', 4),
  ('1000000a-0000-4000-8000-000000000024', 'DeleteThird', 'DeleteThird', null, null);
insert into public.profiles (id, player_name, is_guest, created_by) values
  ('1000000a-0000-4000-8000-000000000023', 'DeleteGuest', true, '1000000a-0000-4000-8000-000000000021');
-- An active profile already showing 24's full-id tombstone name in another case.
insert into public.profiles (id, player_name, display_name, is_guest) values
  ('1000000a-0000-4000-8000-000000000025', 'mx. doe #1000000a000040008000000000000024', 'mx. doe #1000000a000040008000000000000024', true);

insert into public.groups (id, created_by, name) values
  ('40000000-0000-4000-8000-000000000021', '1000000a-0000-4000-8000-000000000021', 'Owned by the deleted player'),
  ('40000000-0000-4000-8000-000000000022', '1000000a-0000-4000-8000-000000000022', 'Owned by the teammate');
insert into public.group_members (group_id, profile_id, position) values
  ('40000000-0000-4000-8000-000000000021', '1000000a-0000-4000-8000-000000000021', 0),
  ('40000000-0000-4000-8000-000000000021', '1000000a-0000-4000-8000-000000000022', 1),
  ('40000000-0000-4000-8000-000000000022', '1000000a-0000-4000-8000-000000000022', 0),
  ('40000000-0000-4000-8000-000000000022', '1000000a-0000-4000-8000-000000000021', 1);

-- Game 21 was hosted and won by the deleted player, in their own group, with
-- the teammate and 24 also seated; game 22 by the teammate, in the teammate's
-- group.
insert into public.games (id, host_profile_id, winner_profile_id, group_id, created_at, finished_at) values
  ('20000000-0000-4000-8000-000000000021', '1000000a-0000-4000-8000-000000000021', '1000000a-0000-4000-8000-000000000021', '40000000-0000-4000-8000-000000000021', '2026-12-01', '2026-12-01'),
  ('20000000-0000-4000-8000-000000000022', '1000000a-0000-4000-8000-000000000022', '1000000a-0000-4000-8000-000000000022', '40000000-0000-4000-8000-000000000022', '2026-12-02', '2026-12-02');
insert into public.game_participants (
  id, game_id, profile_id, player_name_snapshot, display_name_snapshot,
  color_snapshot, assigned_card_art_index_snapshot, start_order, is_winner, total_prestige
) values
  ('30000000-0000-4000-8000-000000000021', '20000000-0000-4000-8000-000000000021', '1000000a-0000-4000-8000-000000000021', 'DeleteMe', 'DeleteMe', 'red', 3, 0, true, 12),
  ('30000000-0000-4000-8000-000000000022', '20000000-0000-4000-8000-000000000021', '1000000a-0000-4000-8000-000000000022', 'DeleteMate', 'DeleteMate', 'blue', 4, 1, false, 9),
  ('30000000-0000-4000-8000-000000000023', '20000000-0000-4000-8000-000000000022', '1000000a-0000-4000-8000-000000000022', 'DeleteMate', 'DeleteMate', 'blue', 4, 0, true, 15),
  ('30000000-0000-4000-8000-000000000024', '20000000-0000-4000-8000-000000000022', '1000000a-0000-4000-8000-000000000021', 'DeleteMe', 'DeleteMe', 'red', 3, 1, false, 7),
  ('30000000-0000-4000-8000-000000000025', '20000000-0000-4000-8000-000000000021', '1000000a-0000-4000-8000-000000000024', 'DeleteThird', 'DeleteThird', null, null, 2, false, 4);

insert into public.user_game_drafts (profile_id, phase, payload) values
  ('1000000a-0000-4000-8000-000000000021', 'in_progress', '{"players": ["DeleteMe"]}'),
  ('1000000a-0000-4000-8000-000000000022', 'setup', '{}');

-- The teammate's cached stats name the deleted player as an opponent and as
-- the winner of game 21. 99 stands for an opponent who stays. 24's stats name
-- both the deleted player and the teammate. Every rollup was built before the
-- deletion (generatedAt and updated_at in the past) and counts the games its
-- player is in.
alter table public.personal_stats_rollups disable trigger personal_stats_rollups_attach_charts;
insert into public.personal_stats_rollups (profile_id, payload, updated_at) values
  ('1000000a-0000-4000-8000-000000000021', '{}', now()),
  ('1000000a-0000-4000-8000-000000000024', '{
    "generatedAt": "2000-01-01T00:00:00+00:00",
    "statsScreen": {
      "players": {"detail": {"stats": {"games": 1}}},
      "headToHead": [
        {"opponentId": "1000000a-0000-4000-8000-000000000021", "opponentName": "DeleteMe", "wins": 0, "losses": 1, "draws": 0, "gamesTogether": 1},
        {"opponentId": "1000000a-0000-4000-8000-000000000022", "opponentName": "DeleteMate", "wins": 1, "losses": 0, "draws": 0, "gamesTogether": 1}
      ]
    }
  }', '2000-01-01 00:00:00+00'),
  ('1000000a-0000-4000-8000-000000000022', '{
    "generatedAt": "2000-01-01T00:00:00+00:00",
    "statsScreen": {
      "players": {"detail": {"stats": {"games": 2}}},
      "headToHead": [
        {"opponentId": "1000000a-0000-4000-8000-000000000021", "opponentName": "DeleteMe", "wins": 1, "losses": 1, "draws": 0, "gamesTogether": 2},
        {"opponentId": "1000000a-0000-4000-8000-000000000099", "opponentName": "StillHere", "wins": 0, "losses": 1, "draws": 0, "gamesTogether": 1}
      ],
      "games": {
        "selectedGameId": "20000000-0000-4000-8000-000000000022",
        "items": [
          {"gameId": "20000000-0000-4000-8000-000000000022", "winnerName": "DeleteMate", "isWinner": true},
          {"gameId": "20000000-0000-4000-8000-000000000021", "winnerName": "DeleteMe", "isWinner": false}
        ]
      }
    },
    "insightsScreen": {
      "rivalries": [
        {"opponentId": "1000000a-0000-4000-8000-000000000021", "opponentName": "DeleteMe", "wins": 1, "losses": 1, "draws": 0, "gamesTogether": 2},
        {"opponentId": "1000000a-0000-4000-8000-000000000099", "opponentName": "StillHere", "wins": 0, "losses": 1, "draws": 0, "gamesTogether": 1}
      ]
    }
  }', '2000-01-01 00:00:00+00');
alter table public.personal_stats_rollups enable trigger personal_stats_rollups_attach_charts;

-- Built after the last game finished and before the deletion.
insert into public.global_stats_rollups (key, updated_at, payload) values
  ('elo_leaderboard', now() - interval '1 hour', '{
    "startingElo": 1000,
    "rows": [
      {"playerId": "1000000a-0000-4000-8000-000000000021", "name": "DeleteMe", "currentElo": 1016},
      {"playerId": "1000000a-0000-4000-8000-000000000022", "name": "DeleteMate", "currentElo": 984}
    ],
    "quarters": [
      {"key": "2026-Q4", "label": "Q4 2026", "rows": [
        {"playerId": "1000000a-0000-4000-8000-000000000021", "name": "DeleteMe"},
        {"playerId": "1000000a-0000-4000-8000-000000000022", "name": "DeleteMate"}
      ]}
    ]
  }')
on conflict (key) do update set payload = excluded.payload, updated_at = excluded.updated_at;

insert into public.profile_migrations (profile_id, migration_payload) values
  ('1000000a-0000-4000-8000-000000000021', '{"games": []}');

insert into private.player_passcodes (profile_id, passcode_hash) values
  ('1000000a-0000-4000-8000-000000000021', 'hash-of-deleted-player'),
  ('1000000a-0000-4000-8000-000000000022', 'hash-of-teammate');
insert into private.player_add_authorizations (host_profile_id, draft_id, subject_profile_id, expires_at) values
  ('1000000a-0000-4000-8000-000000000022', '50000000-0000-4000-8000-000000000021', '1000000a-0000-4000-8000-000000000021', now() + interval '1 hour'),
  ('1000000a-0000-4000-8000-000000000021', '50000000-0000-4000-8000-000000000022', '1000000a-0000-4000-8000-000000000022', now() + interval '1 hour');
insert into private.player_passcode_failures (host_profile_id, subject_profile_id, failed_attempts) values
  ('1000000a-0000-4000-8000-000000000022', '1000000a-0000-4000-8000-000000000021', 2);
insert into private.guest_passcode_failures (guest_profile_id, failed_attempts) values
  ('1000000a-0000-4000-8000-000000000021', 3),
  ('1000000a-0000-4000-8000-000000000023', 1);
insert into private.group_member_authorizations (group_id, profile_id) values
  ('40000000-0000-4000-8000-000000000022', '1000000a-0000-4000-8000-000000000021'),
  ('40000000-0000-4000-8000-000000000022', '1000000a-0000-4000-8000-000000000022');

insert into public.bug_reports (id, profile_id, reporter_name, description) values
  ('60000000-0000-4000-8000-000000000021', '1000000a-0000-4000-8000-000000000021', 'DeleteMe', 'The chart was blank.');
insert into public.client_error_reports (id, profile_id, message) values
  ('70000000-0000-4000-8000-000000000021', '1000000a-0000-4000-8000-000000000021', 'TypeError: x is undefined');
insert into public.beta_access_requests (id, email) values
  ('80000000-0000-4000-8000-000000000021', 'Delete-Me@Example.invalid'),
  ('80000000-0000-4000-8000-000000000022', 'someone-else@example.invalid');

-- An outcome check: earlier migrations already revoke this, so it cannot tell
-- whether the latest one does; the static guard checks the revoke itself.
select pg_temp.assert_delete(
  not has_function_privilege('anon', 'public.delete_my_profile()', 'execute'),
  'a signed-out caller must not be able to delete a profile'
);

select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000021", "role": "authenticated"}',
  true
);
select set_config('moonrakers_test.before_first_delete', clock_timestamp()::text, true);
set local role authenticated;
select set_config('moonrakers_test.first_delete', public.delete_my_profile()::text, true);
reset role;

select pg_temp.assert_delete(
  (select result->>'status' = 'ok'
      and (result->>'analytics_cleaned')::boolean
      and result->'analytics_skip_reason' = 'null'::jsonb
   from (select current_setting('moonrakers_test.first_delete')::jsonb as result) as first_delete),
  'expected the deletion to report that cached analytics were cleaned'
);

-- The profile survives as an anonymised tombstone with a readable unique name.
select pg_temp.assert_delete(
  exists (
    select 1 from public.profiles
    where id = '1000000a-0000-4000-8000-000000000021'
      and deleted_at is not null
      and player_name = 'Mx. Doe #1000000A'
      and display_name = 'Mx. Doe #1000000A'
      and favorite_color is null
      and assigned_card_art_index is null
  ),
  'expected the deleted profile to become a tombstone named Mx. Doe #1000000A'
);
-- A refresh that read the old rows while the deletion ran stamps its rollup
-- with its own start time, so deleted_at must record when the deletion
-- finished, not when its transaction began (now()).
select pg_temp.assert_delete(
  (select deleted_at > current_setting('moonrakers_test.before_first_delete')::timestamptz
   from public.profiles where id = '1000000a-0000-4000-8000-000000000021'),
  'expected deleted_at to record when the deletion finished, not when its transaction began'
);
select pg_temp.assert_delete(
  not exists (select 1 from auth.users where id = '1000000a-0000-4000-8000-000000000021')
  and exists (select 1 from auth.users where id = '1000000a-0000-4000-8000-000000000022'),
  'expected only the deleting user''s auth account to be removed'
);

-- Game history keeps its shape but no longer names the player, and each
-- anonymised seat is an unlinked snapshot so clients give it its own id.
select pg_temp.assert_delete(
  (select count(*) from public.game_participants
   where id in ('30000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000024')
     and profile_id is null
     and is_unlinked_snapshot
     and player_name_snapshot = 'Mx. Doe'
     and display_name_snapshot = 'Mx. Doe'
     and color_snapshot is null
     and assigned_card_art_index_snapshot is null) = 2,
  'expected both of the deleted player''s seats to be anonymised unlinked snapshots'
);
select pg_temp.assert_delete(
  exists (
    select 1 from public.game_participants
    where id = '30000000-0000-4000-8000-000000000021'
      and is_winner and start_order = 0 and total_prestige = 12
  )
  and exists (
    select 1 from public.game_participants
    where id = '30000000-0000-4000-8000-000000000024'
      and not is_winner and start_order = 1 and total_prestige = 7
  ),
  'expected anonymised seats to keep their result, seat order and score'
);
select pg_temp.assert_delete(
  (select count(*) from public.game_participants
   where id in ('30000000-0000-4000-8000-000000000022', '30000000-0000-4000-8000-000000000023')
     and profile_id = '1000000a-0000-4000-8000-000000000022'
     and not is_unlinked_snapshot
     and player_name_snapshot = 'DeleteMate') = 2,
  'expected the teammate''s seats to be untouched'
);
select pg_temp.assert_delete(
  exists (
    select 1 from public.games
    where id = '20000000-0000-4000-8000-000000000021'
      and host_profile_id is null
      and winner_profile_id = '1000000a-0000-4000-8000-000000000021'
  )
  and exists (
    select 1 from public.games
    where id = '20000000-0000-4000-8000-000000000022'
      and host_profile_id = '1000000a-0000-4000-8000-000000000022'
  ),
  'expected the hosted game to lose its host but keep the tombstone winner id'
);
select pg_temp.assert_delete(
  exists (
    select 1 from public.games
    where id = '20000000-0000-4000-8000-000000000021' and group_id is null
  )
  and exists (
    select 1 from public.games
    where id = '20000000-0000-4000-8000-000000000022'
      and group_id = '40000000-0000-4000-8000-000000000022'
  ),
  'expected games in the deleted player''s own group to survive without a group'
);

-- Groups the player owned go; their seat in other groups goes; the teammate's group stays.
select pg_temp.assert_delete(
  not exists (select 1 from public.groups where id = '40000000-0000-4000-8000-000000000021')
  and exists (select 1 from public.groups where id = '40000000-0000-4000-8000-000000000022')
  and not exists (select 1 from public.group_members where profile_id = '1000000a-0000-4000-8000-000000000021')
  and exists (
    select 1 from public.group_members
    where group_id = '40000000-0000-4000-8000-000000000022'
      and profile_id = '1000000a-0000-4000-8000-000000000022'
  ),
  'expected group ownership and membership to be cleared for the deleted player only'
);

-- Everything ON DELETE CASCADE would have removed is gone, and only for this player.
select pg_temp.assert_delete(
  not exists (select 1 from public.user_game_drafts where profile_id = '1000000a-0000-4000-8000-000000000021')
  and exists (select 1 from public.user_game_drafts where profile_id = '1000000a-0000-4000-8000-000000000022'),
  'expected the deleted player''s unfinished draft to be removed'
);
select pg_temp.assert_delete(
  not exists (select 1 from public.personal_stats_rollups where profile_id = '1000000a-0000-4000-8000-000000000021')
  and exists (select 1 from public.personal_stats_rollups where profile_id = '1000000a-0000-4000-8000-000000000022'),
  'expected the deleted player''s analytics rollup to be removed'
);
select pg_temp.assert_delete(
  not exists (select 1 from public.profile_migrations where profile_id = '1000000a-0000-4000-8000-000000000021'),
  'expected the deleted player''s import record to be removed'
);
select pg_temp.assert_delete(
  not exists (select 1 from private.player_passcodes where profile_id = '1000000a-0000-4000-8000-000000000021')
  and exists (select 1 from private.player_passcodes where profile_id = '1000000a-0000-4000-8000-000000000022'),
  'expected the deleted player''s passcode hash to be removed'
);
select pg_temp.assert_delete(
  not exists (
    select 1 from private.player_add_authorizations
    where host_profile_id = '1000000a-0000-4000-8000-000000000021'
       or subject_profile_id = '1000000a-0000-4000-8000-000000000021'
  )
  and not exists (
    select 1 from private.player_passcode_failures
    where host_profile_id = '1000000a-0000-4000-8000-000000000021'
       or subject_profile_id = '1000000a-0000-4000-8000-000000000021'
  )
  and not exists (
    select 1 from private.group_member_authorizations
    where profile_id = '1000000a-0000-4000-8000-000000000021'
  )
  and not exists (
    select 1 from private.guest_passcode_failures
    where guest_profile_id = '1000000a-0000-4000-8000-000000000021'
  )
  and exists (
    select 1 from private.guest_passcode_failures
    where guest_profile_id = '1000000a-0000-4000-8000-000000000023'
  )
  and exists (
    select 1 from private.group_member_authorizations
    where profile_id = '1000000a-0000-4000-8000-000000000022'
  ),
  'expected every authorization and lockout row naming the deleted player to be removed'
);

-- What ON DELETE SET NULL would have detached is kept, unlinked and unnamed.
select pg_temp.assert_delete(
  exists (
    select 1 from public.bug_reports
    where id = '60000000-0000-4000-8000-000000000021'
      and profile_id is null
      and reporter_name = 'Mx. Doe'
  )
  and exists (select 1 from public.client_error_reports where id = '70000000-0000-4000-8000-000000000021' and profile_id is null),
  'expected reports to survive without a link to, or the name of, the deleted player'
);
select pg_temp.assert_delete(
  exists (
    select 1 from public.profiles
    where id = '1000000a-0000-4000-8000-000000000023'
      and is_guest
      and deleted_at is null
      and created_by is null
  ),
  'expected guests the player created to survive without a creator'
);
select pg_temp.assert_delete(
  not exists (select 1 from public.beta_access_requests where id = '80000000-0000-4000-8000-000000000021')
  and exists (select 1 from public.beta_access_requests where id = '80000000-0000-4000-8000-000000000022'),
  'expected the deleted account''s beta access request to be removed, whatever its case'
);

-- Cached analytics no longer name the deleted player.
select pg_temp.assert_delete(
  (select not jsonb_path_exists(payload, '$.rows[*] ? (@.playerId == $id)', jsonb_build_object('id', '1000000a-0000-4000-8000-000000000021'))
      and not jsonb_path_exists(payload, '$.quarters[*].rows[*] ? (@.playerId == $id)', jsonb_build_object('id', '1000000a-0000-4000-8000-000000000021'))
      and jsonb_path_exists(payload, '$.rows[*] ? (@.playerId == $id)', jsonb_build_object('id', '1000000a-0000-4000-8000-000000000022'))
      and jsonb_path_exists(payload, '$.quarters[*].rows[*] ? (@.playerId == $id)', jsonb_build_object('id', '1000000a-0000-4000-8000-000000000022'))
      and (payload->>'startingElo') = '1000'
   from public.global_stats_rollups where key = 'elo_leaderboard'),
  'expected the rating board to drop the deleted player and keep everyone else'
);
select pg_temp.assert_delete(
  (select jsonb_array_length(payload #> '{statsScreen,headToHead}') = 1
      and payload #>> '{statsScreen,headToHead,0,opponentName}' = 'StillHere'
      and jsonb_array_length(payload #> '{insightsScreen,rivalries}') = 1
      and payload #>> '{insightsScreen,rivalries,0,opponentName}' = 'StillHere'
      and jsonb_path_exists(payload, '$.statsScreen.games.items[*] ? (@.gameId == "20000000-0000-4000-8000-000000000021" && @.winnerName == "Mx. Doe #1000000A")')
      and jsonb_path_exists(payload, '$.statsScreen.games.items[*] ? (@.gameId == "20000000-0000-4000-8000-000000000022" && @.winnerName == "DeleteMate")')
      and not jsonb_path_exists(payload, 'lax $.** ? (@ == "DeleteMe" || @ == "1000000a-0000-4000-8000-000000000021")')
   from public.personal_stats_rollups where profile_id = '1000000a-0000-4000-8000-000000000022'),
  'expected the teammate''s cached stats to drop or rename every mention of the deleted player'
);
select pg_temp.assert_delete(
  (select updated_at = '2000-01-01 00:00:00+00'::timestamptz
      and payload->>'generatedAt' = '2000-01-01T00:00:00+00:00'
   from public.personal_stats_rollups where profile_id = '1000000a-0000-4000-8000-000000000022'),
  'expected the clean-up to leave the teammate''s updated_at and generatedAt alone so a pending staleness check still runs'
);
select pg_temp.assert_delete(
  (select not jsonb_path_exists(payload, 'lax $.** ? (@ == "DeleteMe" || @ == "1000000a-0000-4000-8000-000000000021")')
      and jsonb_path_exists(payload, '$.statsScreen.headToHead[*] ? (@.opponentId == "1000000a-0000-4000-8000-000000000022")')
   from public.personal_stats_rollups where profile_id = '1000000a-0000-4000-8000-000000000024'),
  'expected every co-player''s cached stats to be cleaned, not only the first'
);

-- The staleness check judges a cache by the names it holds, not by its age.
-- 24's cache was built long before the deletion (generatedAt 2000) but, once
-- cleaned, names no deleted account, so nothing is rebuilt: a deletion must
-- not rebuild every player's stats.
select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000024", "role": "authenticated"}',
  true
);
set local role authenticated;
select set_config('moonrakers_test.clean_reconcile', public.reconcile_stale_rollup()::text, true);
reset role;
select pg_temp.assert_delete(
  (select not (result->>'refreshed')::boolean and not (result->>'refreshedElo')::boolean
   from (select current_setting('moonrakers_test.clean_reconcile')::jsonb as result) as clean_reconcile),
  'expected the staleness check to leave alone an old cache and board that name no deleted account'
);

-- A refresh that read the rows before the deletion committed can write the old
-- entries back after the clean-up, and recreate the deleted account's rollup.
-- (On a real database the calls below rebuild the rollups and the rating board.)
alter table public.personal_stats_rollups disable trigger personal_stats_rollups_attach_charts;
update public.personal_stats_rollups
set payload = jsonb_set(payload, '{statsScreen,headToHead}',
  '[{"opponentId": "1000000a-0000-4000-8000-000000000021", "opponentName": "DeleteMe", "wins": 1, "losses": 1, "draws": 0, "gamesTogether": 2}]'::jsonb
  || (payload #> '{statsScreen,headToHead}'))
where profile_id = '1000000a-0000-4000-8000-000000000022';
update public.personal_stats_rollups
set payload = jsonb_set(
  jsonb_set(payload, '{statsScreen,headToHead}',
    '[{"opponentId": "1000000a-0000-4000-8000-000000000021", "opponentName": "DeleteMe", "wins": 0, "losses": 1, "draws": 0, "gamesTogether": 1}]'::jsonb
    || (payload #> '{statsScreen,headToHead}')),
  '{statsScreen,games}',
  '{"items": [{"gameId": "20000000-0000-4000-8000-000000000021", "winnerName": "DeleteMe", "isWinner": false}]}')
where profile_id = '1000000a-0000-4000-8000-000000000024';
insert into public.personal_stats_rollups (profile_id, payload, updated_at) values
  ('1000000a-0000-4000-8000-000000000021', '{"generatedAt": "2000-01-01T00:00:00+00:00"}', now());
alter table public.personal_stats_rollups enable trigger personal_stats_rollups_attach_charts;
update public.global_stats_rollups
set payload = jsonb_set(payload, '{rows}', (payload->'rows')
  || '[{"playerId": "1000000a-0000-4000-8000-000000000021", "name": "DeleteMe", "currentElo": 1016}]'::jsonb)
where key = 'elo_leaderboard';

select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000022", "role": "authenticated"}',
  true
);
set local role authenticated;
select set_config('moonrakers_test.first_reconcile', public.reconcile_stale_rollup()::text, true);
select set_config('moonrakers_test.second_reconcile', public.reconcile_stale_rollup()::text, true);
reset role;
select pg_temp.assert_delete(
  (select (result->>'refreshed')::boolean and (result->>'refreshedElo')::boolean
   from (select current_setting('moonrakers_test.first_reconcile')::jsonb as result) as first_reconcile),
  'expected the staleness check to rebuild stats and a rating board that still name a deleted account'
);
select pg_temp.assert_delete(
  (select not (result->>'refreshed')::boolean and not (result->>'refreshedElo')::boolean
   from (select current_setting('moonrakers_test.second_reconcile')::jsonb as result) as second_reconcile),
  'expected the staleness check to rebuild only once: a rebuild names no deleted account'
);
select pg_temp.assert_delete(
  not exists (select 1 from public.personal_stats_rollups where profile_id = '1000000a-0000-4000-8000-000000000021'),
  'expected the staleness check to remove a rollup recreated for a deleted account'
);

-- 22 then looks at 24's stats on the dashboard. 24's cache is cleaned in
-- place, as the deletion does it: not rebuilt, and keeping when it was built.
select set_config(
  'moonrakers_test.viewed_before',
  (select jsonb_build_object('updatedAt', updated_at, 'generatedAt', payload->'generatedAt')::text
   from public.personal_stats_rollups where profile_id = '1000000a-0000-4000-8000-000000000024'),
  true
);
set local role authenticated;
select public.reconcile_viewed_rollup('1000000a-0000-4000-8000-000000000024');
reset role;
select pg_temp.assert_delete(
  (select not jsonb_path_exists(payload, '$.statsScreen.headToHead[*] ? (@.opponentId == "1000000a-0000-4000-8000-000000000021")')
      and jsonb_path_exists(payload, '$.statsScreen.headToHead[*] ? (@.opponentId == "1000000a-0000-4000-8000-000000000022")')
      and jsonb_path_exists(payload, '$.statsScreen.games.items[*] ? (@.gameId == "20000000-0000-4000-8000-000000000021" && @.winnerName == "Mx. Doe #1000000A")')
      and not jsonb_path_exists(payload, 'lax $.** ? (@ == "DeleteMe" || @ == "1000000a-0000-4000-8000-000000000021")')
   from public.personal_stats_rollups where profile_id = '1000000a-0000-4000-8000-000000000024'),
  'expected viewing another player to remove the deleted account from their cached stats'
);
select pg_temp.assert_delete(
  (select jsonb_build_object('updatedAt', updated_at, 'generatedAt', payload->'generatedAt')::text
          = current_setting('moonrakers_test.viewed_before')
   from public.personal_stats_rollups where profile_id = '1000000a-0000-4000-8000-000000000024'),
  'expected the viewed player''s cache to be cleaned in place, not rebuilt'
);

-- A leftover token must not rebuild a rollup for the deleted account.
select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000021", "role": "authenticated"}',
  true
);
set local role authenticated;
select set_config('moonrakers_test.leftover_reconcile', public.reconcile_stale_rollup()::text, true);
reset role;
select pg_temp.assert_delete(
  (select not (result->>'refreshed')::boolean and not (result->>'refreshedElo')::boolean
   from (select current_setting('moonrakers_test.leftover_reconcile')::jsonb as result) as leftover_reconcile)
  and not exists (select 1 from public.personal_stats_rollups where profile_id = '1000000a-0000-4000-8000-000000000021'),
  'expected the staleness check to leave a deleted account without a rollup'
);

-- A token issued before the deletion cannot revive the tombstone, while an
-- active player can still edit their own profile.
select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000021", "role": "authenticated"}',
  true
);
set local role authenticated;
update public.profiles
set player_name = 'DeleteMe', display_name = 'DeleteMe', deleted_at = null
where id = '1000000a-0000-4000-8000-000000000021';
-- The username RPC is SECURITY DEFINER, so the policy does not cover it.
do $$
begin
  perform public.set_my_player_name('DeleteMeAgain');
  raise exception 'expected the username RPC to refuse a deleted profile';
exception
  when others then
    if sqlerrm <> 'Finish profile setup before changing your username' then
      raise;
    end if;
end;
$$;
reset role;
select pg_temp.assert_delete(
  exists (
    select 1 from public.profiles
    where id = '1000000a-0000-4000-8000-000000000021'
      and deleted_at is not null
      and player_name = 'Mx. Doe #1000000A'
  ),
  'expected a leftover token to be unable to revive the deleted profile'
);

-- Nor can it create anything else for the deleted account: each row it could
-- write names its owner in one column, and a trigger there refuses a deleted
-- profile. First the tables it can write directly through RLS...
create function pg_temp.assert_refused_for_deleted(what text, statement text)
returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception
    when insufficient_privilege then
      if sqlerrm = 'This profile has been deleted.' then
        return;
      end if;
      raise;
  end;
  raise exception 'expected % for a deleted account to be refused', what;
end;
$$;
select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000021", "role": "authenticated"}',
  true
);
set local role authenticated;
select pg_temp.assert_refused_for_deleted('a game draft',
  $sql$insert into public.user_game_drafts (profile_id, phase, payload)
       values ('1000000a-0000-4000-8000-000000000021', 'in_progress', '{"players": ["DeleteMe"]}')$sql$);
select pg_temp.assert_refused_for_deleted('a group',
  $sql$insert into public.groups (id, created_by, name)
       values ('40000000-0000-4000-8000-000000000031', '1000000a-0000-4000-8000-000000000021', 'Made after deletion')$sql$);
select pg_temp.assert_refused_for_deleted('a bug report',
  $sql$insert into public.bug_reports (id, profile_id, reporter_name, description)
       values ('60000000-0000-4000-8000-000000000031', '1000000a-0000-4000-8000-000000000021', 'DeleteMe', 'Still here?')$sql$);
select pg_temp.assert_refused_for_deleted('an error report',
  $sql$insert into public.client_error_reports (id, profile_id, message)
       values ('70000000-0000-4000-8000-000000000031', '1000000a-0000-4000-8000-000000000021', 'Error after deletion')$sql$);
select pg_temp.assert_refused_for_deleted('a profile migration',
  $sql$insert into public.profile_migrations (profile_id, migration_payload)
       values ('1000000a-0000-4000-8000-000000000021', '{"games": []}')$sql$);
reset role;
-- ...then the ones only SECURITY DEFINER RPCs write (create_guest_profile,
-- save_completed_game, verify_player_passcode, set_my_player_passcode). The
-- trigger fires whoever inserts, so inserting directly tests what those RPCs hit.
select pg_temp.assert_refused_for_deleted('a guest',
  $sql$insert into public.profiles (id, player_name, is_guest, created_by)
       values ('1000000a-0000-4000-8000-000000000031', 'LeftoverGuest', true, '1000000a-0000-4000-8000-000000000021')$sql$);
select pg_temp.assert_refused_for_deleted('a hosted game',
  $sql$insert into public.games (id, host_profile_id, created_at, finished_at)
       values ('20000000-0000-4000-8000-000000000031', '1000000a-0000-4000-8000-000000000021', now(), now())$sql$);
select pg_temp.assert_refused_for_deleted('an add-player authorization',
  $sql$insert into private.player_add_authorizations (host_profile_id, draft_id, subject_profile_id, expires_at)
       values ('1000000a-0000-4000-8000-000000000021', '50000000-0000-4000-8000-000000000031', '1000000a-0000-4000-8000-000000000022', now() + interval '1 hour')$sql$);
select pg_temp.assert_refused_for_deleted('a passcode',
  $sql$insert into private.player_passcodes (profile_id, passcode_hash)
       values ('1000000a-0000-4000-8000-000000000021', 'hash-after-deletion')$sql$);

-- An active player is unaffected.
select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000022", "role": "authenticated"}',
  true
);
set local role authenticated;
insert into public.groups (id, created_by, name)
values ('40000000-0000-4000-8000-000000000032', '1000000a-0000-4000-8000-000000000022', 'Made by an active player');
reset role;
select pg_temp.assert_delete(
  exists (select 1 from public.groups where id = '40000000-0000-4000-8000-000000000032'),
  'expected an active player to still be able to create a group'
);

select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000022", "role": "authenticated"}',
  true
);
set local role authenticated;
update public.profiles set favorite_color = 'green' where id = '1000000a-0000-4000-8000-000000000022';
-- Only delete_my_profile may mark a profile deleted; a direct update would
-- leave the sign-in and the real name behind.
do $$
begin
  update public.profiles set deleted_at = now() where id = '1000000a-0000-4000-8000-000000000022';
  raise exception 'expected an active player to be unable to mark their own profile deleted';
exception
  when insufficient_privilege then null;
end;
$$;
select set_config(
  'moonrakers_test.chart_setup',
  public.get_chart_setup('line_chart', '1000000a-0000-4000-8000-000000000022')::text,
  true
);
reset role;
select pg_temp.assert_delete(
  exists (select 1 from public.profiles where id = '1000000a-0000-4000-8000-000000000022' and favorite_color = 'green'),
  'expected an active player to still be able to edit their own profile'
);
select pg_temp.assert_delete(
  (select not jsonb_path_exists(setup, '$.focusPlayerOptions[*] ? (@.key == $id)', jsonb_build_object('id', '1000000a-0000-4000-8000-000000000021'))
      and not jsonb_path_exists(setup, '$.defaults.scopedPlayerIds[*] ? (@ == $id)', jsonb_build_object('id', '1000000a-0000-4000-8000-000000000021'))
      and jsonb_path_exists(setup, '$.focusPlayerOptions[*] ? (@.key == $id)', jsonb_build_object('id', '1000000a-0000-4000-8000-000000000022'))
   from (select current_setting('moonrakers_test.chart_setup')::jsonb as setup) as chart_setup_result),
  'expected chart setup to leave deleted accounts out of its player options'
);

-- The other chart-setup filters only matter when a deleted account would come
-- first by name. Rename the active players to sort after 'Mx. Doe', then ask
-- for a compare chart (the only kind with compare options) and ask with the
-- deleted player's leftover token (which falls back to another focus player).
update public.profiles
set player_name = 'Zz' || player_name,
    display_name = case when display_name is null then null else 'Zz' || display_name end
where id in (
  '1000000a-0000-4000-8000-000000000022',
  '1000000a-0000-4000-8000-000000000023',
  '1000000a-0000-4000-8000-000000000024'
);

select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000022", "role": "authenticated"}',
  true
);
set local role authenticated;
select set_config(
  'moonrakers_test.compare_setup',
  public.get_chart_setup('compare', '1000000a-0000-4000-8000-000000000022')::text,
  true
);
reset role;

select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000021", "role": "authenticated"}',
  true
);
set local role authenticated;
select set_config(
  'moonrakers_test.leftover_token_setup',
  public.get_chart_setup('line_chart', '1000000a-0000-4000-8000-000000000021')::text,
  true
);
reset role;

select pg_temp.assert_delete(
  (select not jsonb_path_exists(setup, '$.comparePlayerOptions[*] ? (@.key == $id)', jsonb_build_object('id', '1000000a-0000-4000-8000-000000000021'))
      and jsonb_path_exists(setup, '$.comparePlayerOptions[*] ? (@.key == $id)', jsonb_build_object('id', '1000000a-0000-4000-8000-000000000025'))
      and setup #>> '{defaults,comparePlayerId}' = '1000000a-0000-4000-8000-000000000025'
      and not jsonb_path_exists(setup, '$.defaults.scopedPlayerIds[*] ? (@ == $id)', jsonb_build_object('id', '1000000a-0000-4000-8000-000000000021'))
   from (select current_setting('moonrakers_test.compare_setup')::jsonb as setup) as compare_setup),
  'expected compare options and defaults to skip a deleted account that sorts first'
);
select pg_temp.assert_delete(
  (select setup #>> '{defaults,focusPlayerId}' = '1000000a-0000-4000-8000-000000000025'
   from (select current_setting('moonrakers_test.leftover_token_setup')::jsonb as setup) as leftover_token_setup),
  'expected a leftover token to get an active focus player, not the deleted account'
);

-- The teammate deletes too, while a refresh holds the rating board (simulated:
-- updating it fails the way a lock timeout does). The clean-up is undone as a
-- whole and the deletion still completes.
create function public.moonrakers_test_board_busy()
returns trigger language plpgsql as $$
begin
  raise exception 'simulated: a refresh holds the rating board' using errcode = 'lock_not_available';
end;
$$;
create trigger moonrakers_test_board_busy before update on public.global_stats_rollups
  for each row execute function public.moonrakers_test_board_busy();
select set_config(
  'moonrakers_test.third_rollup_before',
  (select md5(payload::text) from public.personal_stats_rollups where profile_id = '1000000a-0000-4000-8000-000000000024'),
  true
);
select set_config('moonrakers_test.lock_timeout_before', current_setting('lock_timeout'), true);
select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000022", "role": "authenticated"}',
  true
);
set local role authenticated;
select set_config('moonrakers_test.busy_board_delete', public.delete_my_profile()::text, true);
select set_config('moonrakers_test.lock_timeout_after', current_setting('lock_timeout'), true);
reset role;
drop trigger moonrakers_test_board_busy on public.global_stats_rollups;
drop function public.moonrakers_test_board_busy();
select pg_temp.assert_delete(
  (select result->>'status' = 'ok'
      and not (result->>'analytics_cleaned')::boolean
      and result->>'analytics_skip_reason' = '55P03'
   from (select current_setting('moonrakers_test.busy_board_delete')::jsonb as result) as busy_board_delete)
  and not exists (select 1 from auth.users where id = '1000000a-0000-4000-8000-000000000022'),
  'expected the deletion to complete, and say the clean-up was skipped, when the rating board is busy'
);
select pg_temp.assert_delete(
  (select md5(payload::text) = current_setting('moonrakers_test.third_rollup_before')
   from public.personal_stats_rollups where profile_id = '1000000a-0000-4000-8000-000000000024'),
  'expected a skipped clean-up to be undone as a whole, not left half applied'
);
-- An outcome check: PostgreSQL undoes a function's set_config calls when a
-- function with a SET clause returns, so this holds even without the restore,
-- which matters inside the function (the auth user delete must not get
-- 250 ms); the static guard checks the restore itself.
select pg_temp.assert_delete(
  current_setting('moonrakers_test.lock_timeout_after') = current_setting('moonrakers_test.lock_timeout_before'),
  'expected the caller''s lock_timeout to be unchanged after the deletion'
);
-- Their short name would clash with the first tombstone (both ids start
-- 1000000a), so they get the full-id name instead of a deletion that can
-- never succeed.
select pg_temp.assert_delete(
  exists (
    select 1 from public.profiles
    where id = '1000000a-0000-4000-8000-000000000022'
      and deleted_at is not null
      and player_name = 'Mx. Doe #1000000A000040008000000000000022'
      and display_name = player_name
  ),
  'expected a clashing short name to fall back to the full-id tombstone name'
);

-- 24 deletes while a refresh holds their own rollup (simulated: deleting it
-- waits out the 250 ms lock_timeout and then fails the way a lock timeout
-- does, for as many attempts as busy_calls says).
create sequence public.moonrakers_test_busy_calls;
create function public.moonrakers_test_rollup_busy()
returns trigger language plpgsql as $$
begin
  if nextval('public.moonrakers_test_busy_calls') <= current_setting('moonrakers_test.busy_calls')::bigint then
    perform pg_sleep(0.25);
    raise exception 'simulated: a refresh holds this rollup' using errcode = 'lock_not_available';
  end if;
  return old;
end;
$$;
create trigger moonrakers_test_rollup_busy before delete on public.personal_stats_rollups
  for each row execute function public.moonrakers_test_rollup_busy();

-- A refresh that never lets go: the deletion gives up after about 5 seconds,
-- well inside the 8 s statement_timeout for signed-in users (a timeout there
-- could not be caught and would show a generic error), with a message the app
-- can show, and changes nothing. At 0.3 to 0.4 s an attempt, giving up on
-- time means fewer attempts than the 20-attempt cap.
select set_config('moonrakers_test.busy_calls', '1000000', true);
select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000024", "role": "authenticated"}',
  true
);
select set_config('moonrakers_test.before_busy_delete', clock_timestamp()::text, true);
set local role authenticated;
do $$
begin
  perform public.delete_my_profile();
  raise exception 'expected the deletion to give up while its rollup stays busy';
exception
  when lock_not_available then
    if sqlerrm <> 'Your stats are being updated right now. Try deleting your account again in a minute.' then
      raise;
    end if;
end;
$$;
reset role;
select set_config(
  'moonrakers_test.busy_delete_seconds',
  extract(epoch from clock_timestamp() - current_setting('moonrakers_test.before_busy_delete')::timestamptz)::text,
  true
);
select pg_temp.assert_delete(
  currval('public.moonrakers_test_busy_calls') between 2 and 19
  and current_setting('moonrakers_test.busy_delete_seconds')::numeric between 4.9 and 6.5,
  format(
    'expected a deletion that cannot get its rows to give up after about 5 seconds and fewer than 20 attempts (took %s s, %s attempts)',
    current_setting('moonrakers_test.busy_delete_seconds'),
    currval('public.moonrakers_test_busy_calls')
  )
);
select pg_temp.assert_delete(
  exists (
    select 1 from public.profiles
    where id = '1000000a-0000-4000-8000-000000000024' and deleted_at is null and player_name = 'ZzDeleteThird'
  )
  and exists (select 1 from auth.users where id = '1000000a-0000-4000-8000-000000000024'),
  'expected a deletion that gives up to change nothing'
);

-- A refresh that finishes: the deletion retries until it gets the rows.
select setval('public.moonrakers_test_busy_calls', 1, false);
select set_config('moonrakers_test.busy_calls', '2', true);
set local role authenticated;
select public.delete_my_profile();
reset role;
select pg_temp.assert_delete(
  currval('public.moonrakers_test_busy_calls') = 3,
  'expected the deletion to retry after its rows were busy twice, and succeed on the third attempt'
);
drop trigger moonrakers_test_rollup_busy on public.personal_stats_rollups;
drop function public.moonrakers_test_rollup_busy();
drop sequence public.moonrakers_test_busy_calls;

-- 24's short name is taken by 21 and their full-id name is shown by an active
-- profile, so they get the next numbered name.
select pg_temp.assert_delete(
  exists (
    select 1 from public.profiles
    where id = '1000000a-0000-4000-8000-000000000024'
      and deleted_at is not null
      and player_name = 'Mx. Doe #1000000A000040008000000000000024-2'
      and display_name = player_name
  )
  and exists (
    select 1 from public.profiles
    where id = '1000000a-0000-4000-8000-000000000025'
      and deleted_at is null
      and player_name = 'mx. doe #1000000a000040008000000000000024'
  ),
  'expected a name shown by an active profile to move the tombstone to a numbered name'
);

-- With no active profile left, chart setup shows its empty state instead of
-- offering deleted accounts.
update public.profiles
set deleted_at = now()
where id in ('1000000a-0000-4000-8000-000000000023', '1000000a-0000-4000-8000-000000000025');
select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000021", "role": "authenticated"}',
  true
);
set local role authenticated;
select set_config(
  'moonrakers_test.empty_setup',
  public.get_chart_setup('line_chart', '1000000a-0000-4000-8000-000000000021')::text,
  true
);
reset role;
select pg_temp.assert_delete(
  (select jsonb_typeof(setup->'emptyState') = 'object'
      and setup->'focusPlayerOptions' = '[]'::jsonb
      and setup #> '{defaults,focusPlayerId}' = 'null'::jsonb
   from (select current_setting('moonrakers_test.empty_setup')::jsonb as setup) as empty_setup),
  'expected chart setup to show its empty state when only deleted accounts remain'
);

-- A second call from the first token finds no active profile.
select set_config(
  'request.jwt.claims',
  '{"sub": "1000000a-0000-4000-8000-000000000021", "role": "authenticated"}',
  true
);
set local role authenticated;
do $$
begin
  perform public.delete_my_profile();
  raise exception 'expected a second delete to be refused';
exception
  when others then
    if sqlerrm <> 'active profile not found' then
      raise;
    end if;
end;
$$;
reset role;

rollback;
