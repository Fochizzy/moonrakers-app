-- Completed games are written through checked functions, including backup restores.
drop policy if exists games_insert_host on public.games;
drop policy if exists game_participants_insert_host on public.game_participants;
drop policy if exists game_rounds_insert_host on public.game_rounds;
revoke insert on public.games, public.game_participants, public.game_rounds
  from public, anon, authenticated;

-- Explicitly mark new historical entries so chart name matching cannot
-- attribute their saved results to a registered account.
alter table public.game_participants
  add column if not exists is_unlinked_snapshot boolean not null default false;
alter table public.game_participants drop constraint if exists unlinked_snapshot_has_no_profile;
alter table public.game_participants add constraint unlinked_snapshot_has_no_profile
  check (not is_unlinked_snapshot or profile_id is null);

create or replace function private.require_saved_winner_on_roster()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- The game row is created before its roster. Check the final state at commit.
  if exists (
    select 1
    from public.games as game
    where game.id = new.id
      and game.status = 'finished'
      and game.winner_profile_id is not null
      and not exists (
        select 1 from public.game_participants as participant
        where participant.game_id = game.id and participant.profile_id = game.winner_profile_id
      )
  ) then
    raise exception 'The winner must be on the saved game roster.' using errcode = '23514';
  end if;
  return null;
end;
$$;

drop trigger if exists saved_winner_on_roster on public.games;
create constraint trigger saved_winner_on_roster
after insert on public.games
deferrable initially deferred
for each row execute function private.require_saved_winner_on_roster();

revoke all on function private.require_saved_winner_on_roster() from public, anon, authenticated;

create or replace function private.restore_game_backup(expected_host_profile_id uuid, backup jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  host_id uuid := auth.uid();
  previous_rollup_skip text := current_setting('app.skip_rollup_trigger', true);
  backup_group jsonb;
  backup_game jsonb;
  group_map jsonb := '{}'::jsonb;
  group_id_to_restore uuid;
  group_member_ids uuid[];
  group_name text;
  source_id text;
  restore_game_id uuid;
  saved_game_id uuid;
  saved_at timestamptz;
  earliest_restored_game timestamptz;
  verified_group boolean;
  backup_roster jsonb;
  participant_map jsonb;
  snapshot_count int;
  restored_snapshots int := 0;
  restored_groups int := 0;
  restored_games int := 0;
begin
  if host_id is null or host_id is distinct from expected_host_profile_id or not exists (
    select 1 from public.profiles as profile
    where profile.id = host_id and profile.deleted_at is null
  ) then
    raise exception 'Sign in to restore a backup to your account.' using errcode = '42501';
  end if;
  if jsonb_typeof(backup->'games') is distinct from 'array'
    or jsonb_typeof(backup->'groups') is distinct from 'array' then
    raise exception 'The file does not contain a Moonrakers backup.';
  end if;

  -- Refresh once after the backup is complete, as with completed game saves.
  perform set_config('app.skip_rollup_trigger', 'true', true);

  -- A retry or a second client importing for this host sees the first import.
  perform pg_advisory_xact_lock(hashtextextended(host_id::text, 120635));

  for backup_group in select item from jsonb_array_elements(backup->'groups') as groups(item)
  loop
    source_id := nullif(btrim(backup_group->>'id'), '');
    group_name := nullif(btrim(backup_group->>'name'), '');
    if source_id is null or group_name is null then
      continue;
    end if;

    select coalesce(array_agg(distinct profile.id order by profile.id), '{}'::uuid[])
    into group_member_ids
    from jsonb_array_elements_text(backup_group->'player_ids') as requested(id)
    join public.profiles as profile on profile.id = requested.id::uuid and profile.deleted_at is null;
    if cardinality(group_member_ids) <> jsonb_array_length(backup_group->'player_ids') then
      continue;
    end if;

    select saved_group.id into group_id_to_restore
    from public.groups as saved_group
    where saved_group.name = group_name
      and (
        saved_group.created_by = host_id
        or (saved_group.id::text = source_id and public.is_group_authorized_for_fast_setup(saved_group.id))
      )
      and group_member_ids = array(
        select member.profile_id
        from public.group_members as member where member.group_id = saved_group.id
        order by member.profile_id
      )
    order by (saved_group.id::text = source_id) desc, saved_group.id
    limit 1;
    if group_id_to_restore is null then
      insert into public.groups (created_by, name)
      values (host_id, group_name) returning id into group_id_to_restore;
      insert into public.group_members (group_id, profile_id, position)
      select group_id_to_restore, member.id::uuid, (member.seat - 1)::int
      from jsonb_array_elements_text(backup_group->'player_ids') with ordinality as member(id, seat);
      -- Restoring a group does not give it the approvals from the source account.
      restored_groups := restored_groups + 1;
    end if;
    group_map := group_map || jsonb_build_object(source_id, group_id_to_restore);
  end loop;

  for backup_game in select item from jsonb_array_elements(backup->'games') as games(item)
  loop
    source_id := nullif(btrim(backup_game->>'id'), '');
    if source_id is null or jsonb_typeof(backup_game->'participants') is distinct from 'array'
      or jsonb_typeof(backup_game->'rounds') is distinct from 'array' then
      raise exception 'A backup game is missing its roster or rounds.';
    end if;
    if jsonb_array_length(backup_game->'participants') = 0 then
      raise exception 'A backup game needs at least one saved player.';
    end if;

    saved_at := coalesce(nullif(backup_game->>'created_at', '')::timestamptz, now());
    if not isfinite(saved_at) then
      raise exception 'A backup game has an invalid date.';
    end if;
    group_name := nullif(btrim(backup_game->>'group_name_snapshot'), '');
    group_id_to_restore := (group_map->>(backup_game->>'group_id'))::uuid;
    restore_game_id := md5('moonrakers-backup:' || host_id::text || ':' || source_id)::uuid;

    select jsonb_agg(lower(btrim(participant.player_name_snapshot))
      order by participant.start_order, participant.legacy_player_id)
    into backup_roster
    from jsonb_to_recordset(backup_game->'participants')
      as participant(player_name_snapshot text, start_order int, legacy_player_id text);
    if exists (
      select 1 from public.games as game
      where game.status = 'finished'
        and (
          game.id::text = source_id
          or (
            game.host_profile_id = host_id
            and (
              game.client_game_id = restore_game_id
              or (
                game.created_at >= date_trunc('milliseconds', saved_at)
                and game.created_at < date_trunc('milliseconds', saved_at) + interval '1 millisecond'
                and nullif(btrim(game.group_name_snapshot), '') is not distinct from group_name
                and backup_roster = (
                  select jsonb_agg(lower(btrim(participant.player_name_snapshot)) order by participant.start_order)
                  from public.game_participants as participant where participant.game_id = game.id
                )
              )
            )
          )
        )
    ) then
      continue;
    end if;

    -- Only a previously verified group with this exact roster may link other
    -- accounts. Keep those approvals in force until the restore commits.
    perform 1 from private.group_member_authorizations as approval
    where approval.group_id = group_id_to_restore
    order by approval.profile_id
    for key share;

    verified_group := public.is_group_authorized_for_fast_setup(group_id_to_restore)
      and not exists (
        select 1
        from public.group_members as member
        join public.profiles as profile on profile.id = member.profile_id
        where member.group_id = group_id_to_restore and profile.deleted_at is not null
      )
      and array(
        select member.profile_id
        from public.group_members as member where member.group_id = group_id_to_restore
        order by member.profile_id
      ) = array(
        select seat.profile_id
        from jsonb_to_recordset(backup_game->'participants') as seat(profile_id uuid)
        order by seat.profile_id
      );

    insert into public.games (
      host_profile_id, group_id, group_name_snapshot, status, created_at, finished_at, client_game_id
    ) values (host_id, group_id_to_restore, group_name, 'finished', saved_at, saved_at, restore_game_id)
    returning id into saved_game_id;

    with seats as (
      select participant.*,
        row_number() over (order by participant.start_order, participant.legacy_player_id) - 1 as seat,
        row_number() over (
          partition by participant.profile_id order by participant.start_order, participant.legacy_player_id
        ) = 1 as first_profile
      from jsonb_to_recordset(backup_game->'participants') as participant(
        legacy_player_id text, profile_id uuid, player_name_snapshot text, color_snapshot text,
        assigned_card_art_index_snapshot int, start_order int, total_prestige numeric,
        direct_prestige numeric, assist_prestige_received numeric, objective_prestige numeric,
        score numeric, assists int, failures int, contracts int, is_winner boolean
      )
    ), mapped as materialized (
      select seats.*, gen_random_uuid() as row_id,
        case when first_profile and (profile_id = host_id or verified_group) then profile_id end as linked_profile_id
      from seats
    ), inserted as (
      insert into public.game_participants (
        id, game_id, profile_id, is_unlinked_snapshot, player_name_snapshot, color_snapshot, assigned_card_art_index_snapshot,
        start_order, total_prestige, direct_prestige, assist_prestige_received, objective_prestige,
        score, assists, failures, contracts, is_winner
      )
      select row_id, saved_game_id, linked_profile_id, linked_profile_id is null,
        coalesce(nullif(btrim(player_name_snapshot), ''), 'Unknown Player'),
        color_snapshot, assigned_card_art_index_snapshot, seat::int,
        coalesce(total_prestige, 0), coalesce(direct_prestige, 0), coalesce(assist_prestige_received, 0),
        coalesce(objective_prestige, 0), coalesce(score, 0), coalesce(assists, 0),
        coalesce(failures, 0), coalesce(contracts, 0), coalesce(is_winner, false)
      from mapped
      returning id
    )
    select jsonb_object_agg(mapped.legacy_player_id, jsonb_build_object(
        'row', mapped.row_id, 'reference', coalesce(mapped.linked_profile_id, mapped.row_id)
      )),
      count(*) filter (where mapped.linked_profile_id is null)
    into participant_map, snapshot_count
    from mapped join inserted on inserted.id = mapped.row_id;

    if jsonb_array_length(backup_game->'participants') <> (
      select count(*) from jsonb_object_keys(participant_map)
    ) then
      raise exception 'A backup game has duplicate player references.';
    end if;

    update public.games
    set winner_profile_id = (
      select participant.profile_id
      from public.game_participants as participant
      where participant.game_id = saved_game_id and participant.is_winner
    )
    where id = saved_game_id;

    insert into public.game_rounds (
      game_id, participant_id, round_index, prestige, contracts, failures, assist_recipients,
      assist_prestige_recipients, objective_count, objective_prestige, created_at,
      meta_type, linked_round_index, head_to_head_score_bonus
    )
    select saved_game_id, (participant_map->round_row.legacy_player_id->>'row')::uuid, round_row.round_index,
      coalesce(round_row.prestige, 0), coalesce(round_row.contracts, 0), coalesce(round_row.failures, 0),
      coalesce((
        select jsonb_object_agg(participant_map->edge.key->>'reference', edge.value)
        from jsonb_each(round_row.assist_recipients) as edge
        where participant_map ? edge.key
      ), '{}'::jsonb),
      coalesce((
        select jsonb_object_agg(participant_map->edge.key->>'reference', edge.value)
        from jsonb_each(round_row.assist_prestige_recipients) as edge
        where participant_map ? edge.key
      ), '{}'::jsonb),
      coalesce(round_row.objective_count, 0), coalesce(round_row.objective_prestige, 0),
      coalesce(round_row.created_at, saved_at),
      round_row.meta_type, round_row.linked_round_index, coalesce(round_row.head_to_head_score_bonus, 0)
    from jsonb_to_recordset(backup_game->'rounds') as round_row(
      legacy_player_id text, round_index int, prestige numeric, contracts int, failures int,
      assist_recipients jsonb, assist_prestige_recipients jsonb, objective_count int,
      objective_prestige numeric, created_at timestamptz, meta_type text,
      linked_round_index int, head_to_head_score_bonus numeric
    )
    where participant_map ? round_row.legacy_player_id;

    earliest_restored_game := least(earliest_restored_game, saved_at);
    restored_snapshots := restored_snapshots + snapshot_count;
    restored_games := restored_games + 1;
  end loop;

  if restored_games > 0 then
    perform private.admin_refresh_analytics(host_id);
    perform private.post_process_analytics(host_id);
    -- The games keep their historical dates. Mark the cached ELO for refresh
    -- even when every game was played before its latest rebuild.
    update public.global_stats_rollups
    set updated_at = least(updated_at, earliest_restored_game - interval '1 microsecond')
    where key = 'elo_leaderboard';
  end if;

  perform set_config('app.skip_rollup_trigger', coalesce(previous_rollup_skip, ''), true);
  return jsonb_build_object(
    'importedGroups', restored_groups,
    'importedGames', restored_games,
    'historicalPlayerEntries', restored_snapshots
  );
end;
$$;

-- Bind the private function at definition time. Authenticated users can reach
-- the checked wrapper while the private schema stays hidden from the Data API.
create or replace function public.restore_game_backup(expected_host_profile_id uuid, backup jsonb)
returns jsonb
language sql security invoker set search_path = ''
return private.restore_game_backup(expected_host_profile_id, backup);

revoke all on function private.restore_game_backup(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.restore_game_backup(uuid, jsonb) from public, anon, authenticated;
grant execute on function private.restore_game_backup(uuid, jsonb) to authenticated;
grant execute on function public.restore_game_backup(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
