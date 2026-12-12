-- Follow-up to 20261212052815 (delete_my_profile_cleanup), found by running its
-- lock order against real concurrent writers in two PostgreSQL sessions. A
-- guest claim re-keys the guest, and every profile foreign key is ON UPDATE
-- CASCADE, so the claim updates every game the guest won; a group delete sets
-- group_id to null on every game in the group. Both cascades take those games
-- in the order the rows are stored, while this deletion locks them in id order.
-- When the deletion had not locked the guest or the group first, the two could
-- each hold a game the other was waiting for: the test deadlocked in 1 of 8 runs
-- for a guest who won 300 games the player played, and in 1 of 8 for a group
-- the player had left but whose games they played. Postgres aborted the claim or
-- the group delete each time, so no data was lost, but the user saw an error.
--
-- Those cascades can reach a games row only through its three foreign keys:
-- host_profile_id, winner_profile_id and group_id. So the deletion now also
-- takes FOR KEY SHARE on the hosts, winners and groups of the games it writes,
-- before it locks any game. The claim or group delete then waits there,
-- holding no game. FOR KEY SHARE conflicts only with a re-key, a delete or an
-- explicit FOR UPDATE, so other writes to those profiles and groups go ahead.
-- authorize_group_for_fast_setup locks a group FOR UPDATE, but as its first
-- step and without touching games, so it can wait here but not deadlock.
--
-- This is the live definition with written_game_ids added (read before the
-- locks with the same conditions as the games lock), the two KEY SHARE sets
-- extended, and the lock-order comment updated. Nothing else changed.

create or replace function public.delete_my_profile()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_profile_id uuid := (select auth.uid());
  replacement_name constant text := 'Mx. Doe';
  tombstone_name text;
  name_attempt integer;
  account_email text;
  co_player_ids uuid[];
  won_game_ids text[];
  written_game_ids uuid[];
  deleted_key text;
  rollup record;
  scrubbed jsonb;
  elo_payload jsonb;
  previous_lock_timeout text;
  lock_attempt integer := 0;
  analytics_cleaned boolean := false;
  analytics_skip_reason text;
  analytics_deadline timestamptz;
  slowest_update interval := interval '0';
  update_started timestamptz;
begin
  if current_profile_id is null then
    raise exception 'authenticated profile required';
  end if;

  -- Taken first, holding nothing else. A write that would create a row for
  -- this player (private.refuse_deleted_profile, in the next migration) holds
  -- this lock shared until it commits, so the deletion waits for it and then
  -- sees, and cleans, what it wrote. While the deletion holds it, such a write
  -- is refused at once instead of waiting: a writer that waited here while
  -- holding a row the deletion writes later would deadlock with it. A second
  -- deletion of the same account waits here, then finds the profile deleted.
  perform pg_advisory_xact_lock(hashtext('public.delete_my_profile'), hashtext(current_profile_id::text));

  if not exists (
    select 1
    from public.profiles
    where public.profiles.id = current_profile_id
      and public.profiles.deleted_at is null
  ) then
    raise exception 'active profile not found';
  end if;

  deleted_key := current_profile_id::text;

  -- A name is free when no row holds it exactly (profiles_player_name_key) and
  -- no active profile shows it in any case (enforce_unique_profile_display_name).
  -- Ids are readable by every signed-in user and the dashboard accepts any
  -- username, so keep trying until a name is free rather than trusting one fallback.
  tombstone_name := 'Mx. Doe #' || upper(left(replace(deleted_key, '-', ''), 8));
  name_attempt := 1;
  while exists (
    select 1
    from public.profiles
    where public.profiles.id <> current_profile_id
      and (
        public.profiles.player_name = tombstone_name
        or (
          public.profiles.deleted_at is null
          and lower(btrim(public.profiles.display_name)) = lower(tombstone_name)
        )
      )
  ) loop
    name_attempt := name_attempt + 1;
    tombstone_name := 'Mx. Doe #' || upper(replace(deleted_key, '-', ''))
      || case when name_attempt > 2 then '-' || (name_attempt - 1)::text else '' end;
  end loop;

  -- Lock order. Other writers take these rows in a fixed order: a guest claim
  -- re-keys the guest (every profile foreign key is ON UPDATE CASCADE), so it
  -- locks the guest, then cascades into games, add authorizations and passcode
  -- failures; a member deleting a group locks the group, then cascades into
  -- its members, member authorizations and games; corrections and game
  -- deletions lock a games row, then its seats, then refresh. Analytics
  -- refreshes lock rollups in orders that no single order here can match:
  -- admin_refresh_analytics locks a player's rollup before the group rollups,
  -- while reconcile_stale_rollup, claim_guest_profile and game corrections
  -- then run refresh_all_elo_snapshots, which locks every player's rollup
  -- after the group rollups and before the rating board. So:
  -- 1. Before anything is written, in this order and each in id order: the
  --    guests this player created; every other profile that the add
  --    authorizations and passcode failures removed below point at, or that
  --    hosted or won a game this deletion writes; the groups they own; every
  --    other group whose membership or member authorization is removed below,
  --    or that holds a game this deletion writes; and every game this deletion
  --    writes (hosted, played, or in their groups). A claim re-keys its guest
  --    and a group delete clears group_id, and each cascades into every game
  --    of that profile or group in the order the rows are stored, not in id
  --    order, so without these locks it could hold one game this deletion
  --    needs while waiting for another that this deletion holds. It could
  --    also cascade into one of the removed rows first and then wait on a game
  --    locked here. FOR KEY SHARE stops only a re-key or a delete, so such a
  --    writer now waits at the profile or group, before it holds any game.
  --    FOR NO KEY UPDATE does not block foreign key checks (KEY SHARE), so new
  --    games, seats and group rollups that reference these rows still go ahead.
  -- 2. Then the player's own profile, first of the rows this deletion writes:
  --    whatever references the player (a new seat, a group member, an add
  --    authorization) locks that row before writing rows this deletion also
  --    writes, and none of it holds a row from step 1 while doing so.
  -- 3. Then the player's own rollup and group rollups, with a 250 ms
  --    lock_timeout. When a refresh holds one, everything this step took is
  --    released and the step retried, so this side always gives way well
  --    before deadlock_timeout (1 s) and a refresh is never the one aborted.
  -- 4. Then co-players' rollups and the rating board, all locked at once with
  --    the same timeout before any slow trigger work; if they are busy the
  --    clean-up is skipped and the deletion still completes. It also stops
  --    when time runs short; see analytics_deadline.
  -- The games written below, read without a lock so that the profiles and
  -- groups they point at can be locked first. The games lock further down
  -- uses the same conditions.
  select coalesce(array_agg(public.games.id), array[]::uuid[])
  into written_game_ids
  from public.games
  where public.games.host_profile_id = current_profile_id
     or public.games.id in (
       select public.game_participants.game_id
       from public.game_participants
       where public.game_participants.profile_id = current_profile_id
     )
     or public.games.group_id in (
       select public.groups.id
       from public.groups
       where public.groups.created_by = current_profile_id
     );

  perform 1
  from public.profiles
  where public.profiles.created_by = current_profile_id
  order by public.profiles.id
  for no key update;

  perform 1
  from public.profiles
  where public.profiles.id <> current_profile_id
    and public.profiles.id in (
      select private.player_add_authorizations.subject_profile_id
      from private.player_add_authorizations
      where private.player_add_authorizations.host_profile_id = current_profile_id
      union all
      select private.player_add_authorizations.host_profile_id
      from private.player_add_authorizations
      where private.player_add_authorizations.subject_profile_id = current_profile_id
      union all
      select private.player_passcode_failures.subject_profile_id
      from private.player_passcode_failures
      where private.player_passcode_failures.host_profile_id = current_profile_id
      union all
      select private.player_passcode_failures.host_profile_id
      from private.player_passcode_failures
      where private.player_passcode_failures.subject_profile_id = current_profile_id
      union all
      select written_game.host_profile_id
      from public.games as written_game
      where written_game.id = any(written_game_ids)
      union all
      select written_game.winner_profile_id
      from public.games as written_game
      where written_game.id = any(written_game_ids)
    )
  order by public.profiles.id
  for key share;

  perform 1
  from public.groups
  where public.groups.created_by = current_profile_id
  order by public.groups.id
  for no key update;

  perform 1
  from public.groups
  where public.groups.created_by is distinct from current_profile_id
    and public.groups.id in (
      select public.group_members.group_id
      from public.group_members
      where public.group_members.profile_id = current_profile_id
      union all
      select private.group_member_authorizations.group_id
      from private.group_member_authorizations
      where private.group_member_authorizations.profile_id = current_profile_id
      union all
      select written_game.group_id
      from public.games as written_game
      where written_game.id = any(written_game_ids)
    )
  order by public.groups.id
  for key share;

  perform 1
  from public.games
  where public.games.host_profile_id = current_profile_id
     or public.games.id in (
       select public.game_participants.game_id
       from public.game_participants
       where public.game_participants.profile_id = current_profile_id
     )
     or public.games.group_id in (
       select public.groups.id
       from public.groups
       where public.groups.created_by = current_profile_id
     )
  order by public.games.id
  for no key update;

  -- Read everything that depends on the links before they are removed, now
  -- that no correction can change these games' seats.
  select coalesce(array_agg(distinct other_seat.profile_id), array[]::uuid[])
  into co_player_ids
  from public.game_participants as own_seat
  join public.game_participants as other_seat
    on other_seat.game_id = own_seat.game_id
  where own_seat.profile_id = current_profile_id
    and other_seat.profile_id is not null
    and other_seat.profile_id <> current_profile_id;

  select coalesce(array_agg(public.games.id::text), array[]::text[])
  into won_game_ids
  from public.games
  where public.games.winner_profile_id = current_profile_id;

  select auth.users.email
  into account_email
  from auth.users
  where auth.users.id = current_profile_id;

  -- Step 2 of the lock order. display_name equals player_name, which
  -- profiles_username_only_check allows. deleted_at is set again, to the time
  -- the deletion finished, just before it returns.
  update public.profiles
  set player_name = tombstone_name,
      display_name = tombstone_name,
      favorite_color = null,
      assigned_card_art_index = null,
      deleted_at = now(),
      updated_at = now()
  where public.profiles.id = current_profile_id;

  -- is_unlinked_snapshot must be set in the same statement that clears
  -- profile_id (unlinked_snapshot_has_no_profile).
  update public.game_participants
  set profile_id = null,
      is_unlinked_snapshot = true,
      player_name_snapshot = replacement_name,
      display_name_snapshot = replacement_name,
      color_snapshot = null,
      assigned_card_art_index_snapshot = null
  where public.game_participants.profile_id = current_profile_id;

  update public.games
  set host_profile_id = null
  where public.games.host_profile_id = current_profile_id;

  -- Rows that ON DELETE CASCADE would have removed with the profile.
  delete from public.user_game_drafts
  where public.user_game_drafts.profile_id = current_profile_id;

  delete from public.profile_migrations
  where public.profile_migrations.profile_id = current_profile_id;

  delete from private.player_passcodes
  where private.player_passcodes.profile_id = current_profile_id;

  delete from private.player_passcode_failures
  where private.player_passcode_failures.host_profile_id = current_profile_id
     or private.player_passcode_failures.subject_profile_id = current_profile_id;

  delete from private.player_add_authorizations
  where private.player_add_authorizations.host_profile_id = current_profile_id
     or private.player_add_authorizations.subject_profile_id = current_profile_id;

  delete from private.group_member_authorizations
  where private.group_member_authorizations.profile_id = current_profile_id;

  delete from private.guest_passcode_failures
  where private.guest_passcode_failures.guest_profile_id = current_profile_id;

  -- References that ON DELETE SET NULL would have detached, without the name.
  update public.bug_reports
  set profile_id = null,
      reporter_name = replacement_name
  where public.bug_reports.profile_id = current_profile_id;

  update public.client_error_reports
  set profile_id = null
  where public.client_error_reports.profile_id = current_profile_id;

  update public.profiles
  set created_by = null
  where public.profiles.created_by = current_profile_id;

  if account_email is not null and btrim(account_email) <> '' then
    delete from public.beta_access_requests
    where lower(btrim(public.beta_access_requests.email)) = lower(btrim(account_email));
  end if;

  -- Memberships in other players' groups.
  delete from public.group_members
  where public.group_members.profile_id = current_profile_id;

  -- Step 3 of the lock order: the analytics rows the deletion must remove.
  previous_lock_timeout := current_setting('lock_timeout');
  perform set_config('lock_timeout', '250ms', true);
  loop
    lock_attempt := lock_attempt + 1;
    begin
      delete from public.personal_stats_rollups
      where public.personal_stats_rollups.profile_id = current_profile_id;

      -- Their group rollups and memberships go with them (ON DELETE CASCADE);
      -- the games locked above lose their group (ON DELETE SET NULL).
      delete from public.groups
      where public.groups.created_by = current_profile_id;

      exit;
    exception
      -- Leaving the block released the rows it locked, so the refresh that
      -- was waiting for them can finish before the next attempt.
      when lock_not_available or deadlock_detected then
        if lock_attempt >= 20 or clock_timestamp() > statement_timestamp() + interval '5 seconds' then
          raise exception 'Your stats are being updated right now. Try deleting your account again in a minute.'
            using errcode = 'lock_not_available';
        end if;
        perform pg_sleep(0.05 + random() * 0.1);
    end;
  end loop;

  -- Step 4: other players' cached analytics, after the seats and the profile
  -- are anonymised so the chart trigger rebuilds without this player. Best
  -- effort: if a refresh holds a row it needs, or anything in it fails, all
  -- of it is undone and the deletion still completes; reconcile_stale_rollup
  -- rebuilds those caches the next time each player opens their stats.
  --
  -- It also has a time limit. The whole deletion must finish within the 8 s
  -- statement_timeout for signed-in users, and a timeout cannot be caught: it
  -- would undo the deletion. Each co-player update fires
  -- personal_stats_rollups_attach_charts (10 to 230 ms per player on the live
  -- data in December 2026, growing with their games), and step 3 may already
  -- have spent up to 5 s waiting. So the rating board, which everyone sees and
  -- which fires no trigger, is cleaned first, and no co-player update starts
  -- when the slowest one so far would end after analytics_deadline. That
  -- leaves 2 s for a first update that turns out slow and for the rest of the
  -- deletion. Updates already made are kept, analytics_cleaned is false and
  -- analytics_skip_reason is 'time_limit'.
  analytics_deadline := statement_timestamp() + interval '6 seconds';
  begin
    if clock_timestamp() >= analytics_deadline then
      analytics_skip_reason := 'time_limit';
    else
      perform 1
      from public.personal_stats_rollups
      where public.personal_stats_rollups.profile_id = any(co_player_ids)
      order by public.personal_stats_rollups.profile_id
      for update;

      select public.global_stats_rollups.payload
      into elo_payload
      from public.global_stats_rollups
      where public.global_stats_rollups.key = 'elo_leaderboard'
      for update;

      if jsonb_typeof(elo_payload) = 'object' then
        if jsonb_typeof(elo_payload->'rows') = 'array' then
          elo_payload := jsonb_set(elo_payload, '{rows}', coalesce((
            select jsonb_agg(board_row order by position)
            from jsonb_array_elements(elo_payload->'rows') with ordinality as entries(board_row, position)
            where board_row->>'playerId' is distinct from deleted_key
          ), '[]'::jsonb));
        end if;

        if jsonb_typeof(elo_payload->'quarters') = 'array' then
          elo_payload := jsonb_set(elo_payload, '{quarters}', coalesce((
            select jsonb_agg(
              case
                when jsonb_typeof(quarter->'rows') = 'array' then jsonb_set(quarter, '{rows}', coalesce((
                  select jsonb_agg(board_row order by position)
                  from jsonb_array_elements(quarter->'rows') with ordinality as entries(board_row, position)
                  where board_row->>'playerId' is distinct from deleted_key
                ), '[]'::jsonb))
                else quarter
              end
              order by quarter_position
            )
            from jsonb_array_elements(elo_payload->'quarters') with ordinality as quarters(quarter, quarter_position)
          ), '[]'::jsonb));
        end if;

        update public.global_stats_rollups
        set payload = elo_payload
        where public.global_stats_rollups.key = 'elo_leaderboard';
      end if;

      for rollup in
        select public.personal_stats_rollups.profile_id, public.personal_stats_rollups.payload
        from public.personal_stats_rollups
        where public.personal_stats_rollups.profile_id = any(co_player_ids)
        order by public.personal_stats_rollups.profile_id
      loop
        if clock_timestamp() + slowest_update >= analytics_deadline then
          analytics_skip_reason := 'time_limit';
          exit;
        end if;
        update_started := clock_timestamp();

        scrubbed := rollup.payload;

        if jsonb_typeof(scrubbed #> '{statsScreen,headToHead}') = 'array' then
          scrubbed := jsonb_set(scrubbed, '{statsScreen,headToHead}', coalesce((
            select jsonb_agg(entry order by position)
            from jsonb_array_elements(scrubbed #> '{statsScreen,headToHead}') with ordinality as entries(entry, position)
            where entry->>'opponentId' is distinct from deleted_key
          ), '[]'::jsonb));
        end if;

        if jsonb_typeof(scrubbed #> '{insightsScreen,rivalries}') = 'array' then
          scrubbed := jsonb_set(scrubbed, '{insightsScreen,rivalries}', coalesce((
            select jsonb_agg(entry order by position)
            from jsonb_array_elements(scrubbed #> '{insightsScreen,rivalries}') with ordinality as entries(entry, position)
            where entry->>'opponentId' is distinct from deleted_key
          ), '[]'::jsonb));
        end if;

        if cardinality(won_game_ids) > 0
           and jsonb_typeof(scrubbed #> '{statsScreen,games,items}') = 'array' then
          scrubbed := jsonb_set(scrubbed, '{statsScreen,games,items}', coalesce((
            select jsonb_agg(
              case
                when jsonb_typeof(item) = 'object' and item->>'gameId' = any(won_game_ids)
                  then item || jsonb_build_object('winnerName', tombstone_name)
                else item
              end
              order by position
            )
            from jsonb_array_elements(scrubbed #> '{statsScreen,games,items}') with ordinality as entries(item, position)
          ), '[]'::jsonb));
        end if;

        -- payload only: updated_at stays, so a pending staleness check still runs.
        update public.personal_stats_rollups
        set payload = scrubbed
        where public.personal_stats_rollups.profile_id = rollup.profile_id;

        slowest_update := greatest(slowest_update, clock_timestamp() - update_started);
      end loop;

      analytics_cleaned := analytics_skip_reason is null;
    end if;
  exception
    -- query_canceled (statement_timeout) is not caught by OTHERS: it would
    -- roll the whole deletion back, which is what the time limit avoids.
    when others then
      analytics_cleaned := false;
      analytics_skip_reason := sqlstate;
  end;
  perform set_config('lock_timeout', previous_lock_timeout, true);

  delete from auth.users
  where auth.users.id = current_profile_id;

  -- Other sessions see the deletion only when it commits, straight after this,
  -- so deleted_at records when the deletion finished, not when it began.
  update public.profiles
  set deleted_at = clock_timestamp()
  where public.profiles.id = current_profile_id;

  return jsonb_build_object(
    'status', 'ok',
    'replacement_name', replacement_name,
    'deleted_auth_user_id', current_profile_id,
    'analytics_cleaned', analytics_cleaned,
    'analytics_skip_reason', analytics_skip_reason
  );
end;
$$;

revoke all on function public.delete_my_profile() from public;
revoke all on function public.delete_my_profile() from anon;
grant execute on function public.delete_my_profile() to authenticated;
grant execute on function public.delete_my_profile() to service_role;
