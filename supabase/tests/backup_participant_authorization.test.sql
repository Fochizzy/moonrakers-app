-- Run with psql -v ON_ERROR_STOP=1 against a disposable database with the app migrations.
begin;

create function pg_temp.assert_backup(condition boolean, detail text)
returns void language plpgsql as $$
begin
  if condition is distinct from true then
    raise exception '%', detail;
  end if;
end;
$$;

insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-000000000001', 'backup-host@example.invalid'),
  ('10000000-0000-4000-8000-000000000002', 'backup-mate@example.invalid'),
  ('10000000-0000-4000-8000-000000000003', 'backup-other@example.invalid');
insert into public.profiles (id, player_name, display_name) values
  ('10000000-0000-4000-8000-000000000001', 'BackupHost', 'BackupHost'),
  ('10000000-0000-4000-8000-000000000002', 'BackupMate', 'BackupMate'),
  ('10000000-0000-4000-8000-000000000003', 'BackupOther', 'BackupOther');
insert into public.global_stats_rollups (key, payload, updated_at)
values ('elo_leaderboard', '{}', now()) on conflict (key) do update set updated_at = excluded.updated_at;

select pg_temp.assert_backup(
  not has_table_privilege('authenticated', 'public.games', 'INSERT')
  and not has_table_privilege('authenticated', 'public.game_participants', 'INSERT')
  and not has_table_privilege('authenticated', 'public.game_rounds', 'INSERT'),
  'authenticated users must use a checked write function');
select pg_temp.assert_backup(
  not has_function_privilege('anon', 'public.restore_game_backup(uuid,jsonb)', 'EXECUTE')
  and not has_schema_privilege('authenticated', 'private', 'USAGE'),
  'the restore boundary must stay limited to signed-in callers');

set local role authenticated;
do $$
declare
  host constant uuid := '10000000-0000-4000-8000-000000000001';
  teammate constant uuid := '10000000-0000-4000-8000-000000000002';
  other_account constant uuid := '10000000-0000-4000-8000-000000000003';
  save_draft constant uuid := '20000000-0000-4000-8000-000000000001';
  group_draft constant uuid := '20000000-0000-4000-8000-000000000002';
  invalid_save_draft constant uuid := '20000000-0000-4000-8000-000000000003';
  saved_game uuid;
  snapshot_row uuid;
  verified_group uuid;
  host_game_count int;
  result jsonb;
  save_payload jsonb := jsonb_build_object(
    'host_profile_id', host, 'client_game_id', save_draft, 'winner_profile_id', teammate,
    'participants', jsonb_build_array(
      jsonb_build_object('profile_id', host, 'start_order', 0, 'player_name_snapshot', 'BackupHost'),
      jsonb_build_object('profile_id', teammate, 'start_order', 1, 'player_name_snapshot', 'BackupMate')
    )
  );
  roster jsonb := jsonb_build_array(
    jsonb_build_object('legacy_player_id', 'backup-host', 'profile_id', host, 'start_order', 0,
      'player_name_snapshot', 'BackupHost', 'total_prestige', 1),
    jsonb_build_object('legacy_player_id', 'backup-mate', 'profile_id', teammate, 'start_order', 1,
      'player_name_snapshot', 'BackupMate', 'total_prestige', 0, 'is_winner', true)
  );
  source_game jsonb := jsonb_build_object(
    'id', 'legacy-game', 'created_at', '2024-01-02T00:00:00Z', 'group_id', 'legacy-group',
    'group_name_snapshot', 'Backup Table', 'participants', roster,
    'rounds', jsonb_build_array(
      jsonb_build_object('legacy_player_id', 'backup-host', 'round_index', 0, 'meta_type', 'main',
        'assist_prestige_recipients', jsonb_build_object('backup-mate', 2, other_account::text, 9)),
      jsonb_build_object('legacy_player_id', 'backup-mate', 'round_index', 1, 'meta_type', 'prestigeLoss',
        'linked_round_index', 0, 'prestige', -2)
    )
  );
  backup jsonb := jsonb_build_object(
    'groups', jsonb_build_array(jsonb_build_object(
      'id', 'legacy-group', 'name', 'Backup Table', 'player_ids', jsonb_build_array(host, teammate)
    )),
    'games', jsonb_build_array(source_game)
  );
begin
  perform set_config('request.jwt.claim.sub', teammate::text, true);
  perform public.set_my_player_passcode('test42');
  perform set_config('request.jwt.claim.sub', host::text, true);

  begin
    perform public.restore_game_backup(other_account, backup);
    raise exception 'restore accepted a different host';
  exception when insufficient_privilege then null;
  end;

  perform pg_temp.assert_backup(public.verify_player_passcode(teammate, 'test42', save_draft),
    'the existing player verification should succeed');
  saved_game := public.save_completed_game_v2(save_payload);
  set constraints public.saved_winner_on_roster immediate;
  set constraints public.saved_winner_on_roster deferred;
  perform pg_temp.assert_backup(exists (
    select 1 from public.game_participants as participant
    where participant.game_id = saved_game and participant.profile_id = teammate
  ), 'a verified player must still be able to play in a standard game');

  perform public.verify_player_passcode(teammate, 'test42', invalid_save_draft);
  begin
    perform public.save_completed_game_v2(save_payload || jsonb_build_object(
      'client_game_id', invalid_save_draft, 'winner_profile_id', other_account));
    set constraints public.saved_winner_on_roster immediate;
    raise exception 'the save accepted a winner outside its roster';
  exception when check_violation then null;
  end;

  result := public.restore_game_backup(host, backup);
  perform pg_temp.assert_backup(result = '{"importedGames":1,"importedGroups":1,"historicalPlayerEntries":1}'::jsonb,
    'the unverified backup should restore one group and one game with a historical player');
  select game.id into saved_game from public.games as game
  where game.host_profile_id = host and game.group_name_snapshot = 'Backup Table';
  select participant.id into snapshot_row from public.game_participants as participant
  where participant.game_id = saved_game and participant.player_name_snapshot = 'BackupMate'
    and participant.profile_id is null and participant.is_unlinked_snapshot
    and participant.is_winner and participant.total_prestige = 0;
  perform pg_temp.assert_backup(snapshot_row is not null, 'the archive must retain the unlinked name, win and zero score');
  perform pg_temp.assert_backup(exists (
    select 1 from public.games as game where game.id = saved_game and game.winner_profile_id is null
      and game.finished_at = game.created_at
      and not public.is_group_authorized_for_fast_setup(game.group_id)
  ), 'a backup should keep its historical date and must not grant group approval or an account win');
  perform pg_temp.assert_backup(exists (
    select 1 from public.game_rounds as round_row
    where round_row.game_id = saved_game and round_row.participant_id = snapshot_row
      and round_row.prestige = -2 and round_row.meta_type = 'prestigeLoss' and round_row.linked_round_index = 0
  ), 'the historical player must retain the linked mission loss');
  perform pg_temp.assert_backup(exists (
    select 1 from public.game_rounds as round_row
    where round_row.game_id = saved_game and round_row.round_index = 0
      and round_row.assist_prestige_recipients = jsonb_build_object(snapshot_row::text, 2)
  ), 'assists should follow the historical player and omit accounts outside the roster');
  perform pg_temp.assert_backup(exists (
    select 1 from public.global_stats_rollups as rollup
    where rollup.key = 'elo_leaderboard' and rollup.updated_at < '2024-01-02T00:00:00Z'
  ), 'an old imported game should invalidate the current ELO rollup');
  perform pg_temp.assert_backup(
    public.restore_game_backup(host, backup) = '{"importedGames":0,"importedGroups":0,"historicalPlayerEntries":0}'::jsonb,
    'restoring the same backup again should skip its games and groups');

  perform public.verify_player_passcode(teammate, 'test42', group_draft);
  verified_group := (public.create_verified_group('Verified Table', array[host, teammate], group_draft)->>'id')::uuid;
  backup := jsonb_build_object(
    'groups', jsonb_build_array(jsonb_build_object(
      'id', verified_group, 'name', 'Verified Table', 'player_ids', jsonb_build_array(host, teammate)
    )),
    'games', jsonb_build_array(source_game || jsonb_build_object(
      'id', 'verified-game', 'group_id', verified_group, 'group_name_snapshot', 'Verified Table'
    ))
  );
  result := public.restore_game_backup(host, backup);
  perform pg_temp.assert_backup(result = '{"importedGames":1,"importedGroups":0,"historicalPlayerEntries":0}'::jsonb,
    'a matching verified group should retain its approved account links');
  perform pg_temp.assert_backup(exists (
    select 1 from public.games as game where game.group_id = verified_group and game.winner_profile_id = teammate
  ), 'the verified winner account must be linked');

  backup := jsonb_set(backup, '{games,0}', (backup->'games'->0) || jsonb_build_object(
    'id', 'changed-roster', 'created_at', '2024-01-03T00:00:00Z',
    'participants', roster || jsonb_build_array(jsonb_build_object(
      'legacy_player_id', 'extra-seat', 'profile_id', other_account, 'start_order', 2,
      'player_name_snapshot', 'BackupOther'
    ))
  ));
  result := public.restore_game_backup(host, backup);
  perform pg_temp.assert_backup((result->>'historicalPlayerEntries')::int = 2,
    'another roster must not use a verified group to authorize account links');
  perform pg_temp.assert_backup(not exists (
    select 1 from public.game_participants as participant where participant.profile_id = other_account
  ), 'an unrelated account must never become a participant');

  select count(*) into host_game_count from public.games where host_profile_id = host;
  begin
    perform public.restore_game_backup(host, jsonb_build_object(
      'groups', '[]'::jsonb,
      'games', jsonb_build_array(
        source_game || '{"id":"rollback-game","created_at":"2024-01-04T00:00:00Z"}'::jsonb,
        '{"id":"incomplete-game"}'::jsonb
      )
    ));
    raise exception 'expected the malformed backup to be rejected';
  exception when raise_exception then
    if sqlerrm <> 'A backup game is missing its roster or rounds.' then raise; end if;
  end;
  perform pg_temp.assert_backup(
    (select count(*) from public.games where host_profile_id = host) = host_game_count,
    'a failed restore must roll back the entire backup');
end;
$$;

set constraints all immediate;
rollback;
