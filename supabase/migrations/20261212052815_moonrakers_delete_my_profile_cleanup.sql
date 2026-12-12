-- Follow-up to 20261210053919, which made account deletion work for the first
-- time. A review of everything that reads a deleted account found these gaps,
-- none of which any user has hit yet (no account had been deleted):
--
-- 1. Every anonymised seat resolved to the same client id ('legacy-mx. doe'),
--    so the app merged all deleted players into one fake player, and two
--    deleted seats in one game collided. Seats are now marked as unlinked
--    snapshots, which gives each one its own id on every client.
-- 2. The tombstone was named 'deleted-<32 hex>', and server-built game
--    histories show that as the winner. It is now 'Mx. Doe #XXXXXXXX'
--    (the first 8 hex digits of the id), then the full id, then the full id
--    with -2, -3 and so on, until a name is free. player_name is unique across
--    all rows, so a bare 'Mx. Doe' is not possible, and a name someone already
--    holds must never make deletion fail permanently for that account.
-- 3. The player's real name stayed in cached analytics: the rating board and
--    other players' head-to-head, rivalry and recent-game lists. Those entries
--    are now removed or renamed in place. Rebuilding co-players' stats here is
--    not possible: it takes about 11 s against the 8 s limit for signed-in
--    users, and a timeout cannot be caught, so the deletion would roll back.
--    Updating a co-player's rollup row also fires
--    personal_stats_rollups_attach_charts, which rebuilds their assist network,
--    relationship graph and Moonrakers intel without the deleted player.
--    updated_at is left alone so a pending staleness check is not hidden.
--    The clean-up is best effort: when a refresh holds those rows it is
--    skipped, and it stops early rather than let the deletion run into the
--    8 s limit (the rating board is cleaned first). private.reconcile_stale_rollup
--    now also rebuilds a player's stats, and the rating board, when they still
--    name a deleted account, which repairs a skipped or unfinished clean-up
--    and a refresh that ran alongside the deletion; caches that name none are
--    left alone. The mobile app runs it before its first stats load of a
--    session and again on a throttle; the web dashboard starts it with each
--    analytics page without waiting for it. It also removes a rollup that such
--    a refresh recreated for the deleted account. The dashboard also shows
--    other players' stats, so public.reconcile_viewed_rollup removes deleted
--    accounts from the focused player's cache in place, as the deletion does.
--    The deletion takes its locks in the order other writers take them, so it
--    waits for game corrections, guest claims, group deletes and analytics
--    refreshes instead of deadlocking with them; the comment above the first
--    lock explains how.
-- 4. Bug reports kept the reporter's real name, and the beta access request
--    kept the account's email address.
-- 5. A device still holding an access token from before the deletion could
--    revive the tombstone through the profiles_update_self policy or the
--    set_my_player_name RPC. Both now refuse deleted profiles. The next
--    migration (deleted_account_write_guard) stops such a token from creating
--    any other rows for the deleted account, also while the deletion is still
--    running; the advisory lock the deletion takes first is its half of that.
--
-- About ratings, correcting 20261210053919: the rating replay
-- (private.refresh_all_elo_snapshots) only counts seats that have a
-- profile_id, so it leaves the deleted player out of every game and ranks the
-- remaining players by their own results. It does not score those games as
-- draws, and games.winner_profile_id has no effect on it. winner_profile_id
-- still points at the tombstone because the server-built game histories join
-- the winner's profile with an inner join: clearing it would drop those games
-- from other players' histories instead of showing 'Mx. Doe #XXXXXXXX'.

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
  --    authorizations and passcode failures removed below point at; the groups
  --    they own; every other group whose membership or member authorization is
  --    removed below; and every game this deletion writes (hosted, played, or
  --    in their groups). Without the other profiles and groups, a claim or a
  --    group delete could cascade into one of those rows first and then wait
  --    on a game locked here, while this deletion waits on that row. FOR KEY
  --    SHARE stops only a re-key or a delete, so such a writer now waits at the
  --    profile or group, before it holds anything this deletion needs.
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

-- A signed-in device keeps a valid access token for up to an hour after the
-- account is deleted. Without a deleted_at test, pressing Save Profile on that
-- device would put the real name back on the tombstone and clear deleted_at,
-- and nothing could remove it afterwards because the auth user is gone.
-- delete_my_profile is SECURITY DEFINER and is not affected by this policy.
alter policy profiles_update_self on public.profiles
  using (((select auth.uid()) = id) and (not is_guest) and (deleted_at is null))
  with check (((select auth.uid()) = id) and (not is_guest) and (deleted_at is null));

-- The username RPC is SECURITY DEFINER too, so the policy above does not cover
-- it: a leftover token could rename the tombstone, and that name would then
-- show as the winner in co-players' histories. This is the live definition
-- with "and deleted_at is null" added to its update and nothing else changed;
-- a deleted account now gets the existing not-found error.
create or replace function public.set_my_player_name(p_player_name text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_player_name text := btrim(coalesce(p_player_name, ''));
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if v_player_name !~ '^[A-Za-z0-9_-]{3,20}$' then
    raise exception 'Username must be 3 to 20 letters, numbers, dashes or underscores';
  end if;

  if exists (
    select 1
    from public.profiles
    where id <> v_user_id
      and deleted_at is null
      and lower(btrim(player_name)) = lower(v_player_name)
  ) then
    raise exception 'That username is already used by another player or guest';
  end if;

  update public.profiles
  set player_name = v_player_name,
      display_name = null,
      updated_at = now()
  where id = v_user_id and not is_guest and deleted_at is null;

  if not found then
    raise exception 'Finish profile setup before changing your username';
  end if;

  return jsonb_build_object('playerName', v_player_name);
end;
$function$;

-- Chart setup listed every profile, including deleted accounts, as a player
-- to chart. This is the live definition with a deleted_at filter on each read
-- of public.profiles and nothing else changed.
create or replace function public.get_chart_setup(chart_key text, profile_id uuid default auth.uid())
 returns jsonb
 language plpgsql
 stable
 set search_path to 'public'
as $function$
declare
  normalized_chart_key text := lower(coalesce(chart_key, 'default'));
  focus_player_options jsonb := '[]'::jsonb;
  compare_player_options jsonb := '[]'::jsonb;
  scope_player_options jsonb := '[]'::jsonb;
  metric_options jsonb := '[]'::jsonb;
  line_mode_options jsonb := '[]'::jsonb;
  elo_view_options jsonb := '[]'::jsonb;
  opponent_options jsonb := '[]'::jsonb;
  default_focus_player_id uuid := null;
  default_compare_player_id uuid := null;
  default_scoped_player_ids uuid[] := array[]::uuid[];
  default_metric_key text := null;
  default_line_mode text := null;
  default_elo_tab text := null;
  total_players integer := 0;
begin
  if profile_id is null or profile_id <> (select auth.uid()) then
    raise exception 'profile_id must match the authenticated profile';
  end if;

  select count(*)
  into total_players
  from public.profiles
  where public.profiles.deleted_at is null;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'key', public.profiles.id,
        'label', coalesce(nullif(public.profiles.display_name, ''), public.profiles.player_name, 'Player')
      )
      order by lower(coalesce(nullif(public.profiles.display_name, ''), public.profiles.player_name, 'Player'))
    ),
    '[]'::jsonb
  )
  into focus_player_options
  from public.profiles
  where public.profiles.deleted_at is null;

  if exists (
    select 1
    from public.profiles
    where public.profiles.id = profile_id
      and public.profiles.deleted_at is null
  ) then
    default_focus_player_id := profile_id;
  else
    select public.profiles.id
    into default_focus_player_id
    from public.profiles
    where public.profiles.deleted_at is null
    order by lower(coalesce(nullif(public.profiles.display_name, ''), public.profiles.player_name, 'Player'))
    limit 1;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'key', public.profiles.id,
        'label', coalesce(nullif(public.profiles.display_name, ''), public.profiles.player_name, 'Player')
      )
      order by lower(coalesce(nullif(public.profiles.display_name, ''), public.profiles.player_name, 'Player'))
    ),
    '[]'::jsonb
  )
  into compare_player_options
  from public.profiles
  where public.profiles.id is distinct from default_focus_player_id
    and public.profiles.deleted_at is null;

  select public.profiles.id
  into default_compare_player_id
  from public.profiles
  where public.profiles.id is distinct from default_focus_player_id
    and public.profiles.deleted_at is null
  order by lower(coalesce(nullif(public.profiles.display_name, ''), public.profiles.player_name, 'Player'))
  limit 1;

  if normalized_chart_key in (
    'elo',
    'prestige_over_time',
    'line_chart',
    'line',
    'multi_line_chart',
    'multi-line-chart',
    'multi-line',
    'bump_chart',
    'bar_chart',
    'bar',
    'heatmap',
    'efficiency_failure_scatter',
    'relationship_graph',
    'consistency_band',
    'stacked_bar_chart',
    'compare'
  ) then
    scope_player_options := focus_player_options;

    select coalesce(array_agg(choice.id), array[]::uuid[])
    into default_scoped_player_ids
    from (
      select public.profiles.id
      from public.profiles
      where public.profiles.deleted_at is null
      order by lower(coalesce(nullif(public.profiles.display_name, ''), public.profiles.player_name, 'Player'))
      limit 4
    ) as choice;
  end if;

  if normalized_chart_key not in ('head_to_head', 'rivalry_graph', 'sparkline', 'compare') then
    compare_player_options := '[]'::jsonb;
    default_compare_player_id := null;
  end if;

  if normalized_chart_key in (
    'line_chart',
    'line',
    'multi_line_chart',
    'multi-line-chart',
    'multi-line',
    'prestige_over_time',
    'sparkline',
    'bar_chart',
    'bar',
    'bump_chart',
    'consistency_band',
    'heatmap'
  ) then
    metric_options := jsonb_build_array(
      jsonb_build_object('key', 'score', 'label', 'Score'),
      jsonb_build_object('key', 'totalPrestige', 'label', 'Total Prestige'),
      jsonb_build_object('key', 'prestige', 'label', 'Prestige'),
      jsonb_build_object('key', 'directPrestige', 'label', 'Direct Prestige'),
      jsonb_build_object('key', 'assistPrestigeReceived', 'label', 'Assist Prestige Received'),
      jsonb_build_object('key', 'objectivePrestige', 'label', 'Objective Prestige'),
      jsonb_build_object('key', 'assists', 'label', 'Assists'),
      jsonb_build_object('key', 'contracts', 'label', 'Contracts'),
      jsonb_build_object('key', 'failures', 'label', 'Failures'),
      jsonb_build_object('key', 'turns', 'label', 'Turns'),
      jsonb_build_object('key', 'efficiency', 'label', 'Efficiency'),
      jsonb_build_object('key', 'assistEfficiency', 'label', 'Assist Efficiency'),
      jsonb_build_object('key', 'directEfficiency', 'label', 'Direct Efficiency'),
      jsonb_build_object('key', 'contractSuccessRate', 'label', 'Contract Success Rate'),
      jsonb_build_object('key', 'netPrestige', 'label', 'Net Prestige'),
      jsonb_build_object('key', 'supportBalance', 'label', 'Support Balance')
    );
    default_metric_key := 'totalPrestige';
  elsif normalized_chart_key = 'stacked_bar_chart' then
    metric_options := jsonb_build_array(
      jsonb_build_object('key', 'totalPrestige', 'label', 'Total Prestige'),
      jsonb_build_object('key', 'score', 'label', 'Score'),
      jsonb_build_object('key', 'contracts', 'label', 'Contracts'),
      jsonb_build_object('key', 'assists', 'label', 'Assists'),
      jsonb_build_object('key', 'failures', 'label', 'Failures')
    );
    default_metric_key := 'totalPrestige';
  elsif normalized_chart_key in ('replay_chart', 'replay') then
    metric_options := jsonb_build_array(
      jsonb_build_object('key', 'totalPrestige', 'label', 'Total Prestige'),
      jsonb_build_object('key', 'directPrestige', 'label', 'Direct Prestige'),
      jsonb_build_object('key', 'assistPrestigeReceived', 'label', 'Assist Prestige Received'),
      jsonb_build_object('key', 'assists', 'label', 'Assists'),
      jsonb_build_object('key', 'contracts', 'label', 'Contracts'),
      jsonb_build_object('key', 'failures', 'label', 'Failures')
    );
    default_metric_key := 'totalPrestige';
  end if;

  if normalized_chart_key in (
    'line_chart',
    'line',
    'multi_line_chart',
    'multi-line-chart',
    'multi-line',
    'prestige_over_time'
  ) then
    line_mode_options := jsonb_build_array(
      jsonb_build_object('key', 'raw', 'label', 'Raw'),
      jsonb_build_object('key', 'cumulative', 'label', 'Cumulative'),
      jsonb_build_object('key', 'average', 'label', 'Average')
    );
    default_line_mode := 'raw';
  end if;

  if normalized_chart_key = 'elo' then
    elo_view_options := jsonb_build_array(
      jsonb_build_object('key', 'Leaderboard', 'label', 'Leaderboard'),
      jsonb_build_object('key', 'Momentum', 'label', 'Momentum'),
      jsonb_build_object('key', 'Skills', 'label', 'Skills'),
      jsonb_build_object('key', 'Context', 'label', 'Context'),
      jsonb_build_object('key', 'Projection', 'label', 'Projection')
    );
    default_elo_tab := 'Leaderboard';
    opponent_options := jsonb_build_array(
      jsonb_build_object('key', 'none', 'label', 'None')
    ) || compare_player_options;
  end if;

  return jsonb_build_object(
    'chartKey', normalized_chart_key,
    'generatedAt', now(),
    'focusPlayerOptions', focus_player_options,
    'comparePlayerOptions', compare_player_options,
    'scopePlayerOptions', scope_player_options,
    'metricOptions', metric_options,
    'lineModeOptions', line_mode_options,
    'eloViewOptions', elo_view_options,
    'opponentOptions', opponent_options,
    'defaults', jsonb_build_object(
      'focusPlayerId', default_focus_player_id,
      'comparePlayerId', default_compare_player_id,
      'scopedPlayerIds', to_jsonb(default_scoped_player_ids),
      'metricKey', default_metric_key,
      'lineMode', default_line_mode,
      'eloTab', default_elo_tab,
      'opponentId', null
    ),
    'emptyState', case
      when total_players = 0 then jsonb_build_object(
        'title', 'No chart setup data yet',
        'description', 'Create at least one profile in Supabase to unlock chart setup options.'
      )
      else null
    end
  );
end;
$function$;

-- The deletion cleans other players' cached analytics only when no refresh is
-- using those rows and time allows, and a refresh that read the rows before
-- the deletion committed can write the old entries back after it. Such a
-- cache always names the deleted player in its head-to-head list, which holds
-- every linked co-player with a shared finished game (every other mention:
-- rivalries, recent winners, the assist network and Moonrakers intel, needs
-- a shared finished game too). A rebuild never lists a deleted account there:
-- admin_refresh_analytics skips profiles with deleted_at set, and the deleted
-- player's seats are unlinked. So a cache that names one is stale, and
-- rebuilding it once is enough. The rating board works the same way:
-- refresh_all_elo_snapshots only ranks profiles with deleted_at is null.
-- Caches that name no deleted account are left alone, however old.
--
-- private.deleted_profiles_named_at finds those names. The staleness check
-- (run by the mobile app before its first stats load of a session and again
-- on a throttle, and started by the web dashboard with each analytics page)
-- rebuilds the player's own stats and the rating board when they name one.
-- It also removes rollups of deleted accounts, which a refresh that started
-- before the deletion can recreate, and stops rebuilding stats for a deleted
-- account, which a leftover token could otherwise do. Otherwise this is the
-- live definition; CREATE OR REPLACE keeps its grants (execute for postgres
-- only, called through public.reconcile_stale_rollup).
create or replace function private.deleted_profiles_named_at(stats_payload jsonb, variadic id_paths jsonpath[])
returns uuid[]
language sql
stable
set search_path = ''
as $function$
  select coalesce(array_agg(distinct named_profile.id), '{}'::uuid[])
  from unnest(id_paths) as id_path(path)
  cross join lateral jsonb_path_query(stats_payload, id_path.path) as named(value)
  join public.profiles as named_profile
    on named_profile.id = case
      when pg_input_is_valid(named.value #>> '{}', 'uuid') then (named.value #>> '{}')::uuid
    end
  where named_profile.deleted_at is not null;
$function$;

revoke all on function private.deleted_profiles_named_at(jsonb, jsonpath[]) from public, anon, authenticated;

create or replace function private.reconcile_stale_rollup(target_profile_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  rollup_games integer;
  live_games integer;
  personal_rollup_at timestamptz;
  latest_personal_correction timestamptz;
  latest_change timestamptz;
  elo_rollup_at timestamptz;
  refreshed_personal boolean := false;
  refreshed_elo boolean := false;
  personal_names_deleted boolean;
  board_names_deleted boolean;
begin
  if target_profile_id is null then
    raise exception 'target_profile_id is required';
  end if;

  if exists (
    select 1 from public.profiles as profile
    where profile.id = target_profile_id and profile.deleted_at is not null
  ) then
    return jsonb_build_object(
      'refreshed', false, 'refreshedElo', false,
      'rollupGames', null, 'liveGames', null
    );
  end if;

  delete from public.personal_stats_rollups as rollup
  using public.profiles as profile
  where profile.id = rollup.profile_id and profile.deleted_at is not null;

  select nullif(rollup.payload->'statsScreen'->'players'->'detail'->'stats'->>'games', '')::int,
         rollup.updated_at,
         cardinality(private.deleted_profiles_named_at(
           rollup.payload,
           'lax $.statsScreen.headToHead[*].opponentId',
           'lax $.insightsScreen.rivalries[*].opponentId')) > 0
  into rollup_games, personal_rollup_at, personal_names_deleted
  from public.personal_stats_rollups as rollup
  where rollup.profile_id = target_profile_id;

  select count(distinct game.id)::int, max(game.corrected_at)
  into live_games, latest_personal_correction
  from public.game_participants as participant
  join public.games as game on game.id = participant.game_id
  where participant.profile_id = target_profile_id and game.status = 'finished';

  if rollup_games is distinct from live_games
    or (latest_personal_correction is not null
      and (personal_rollup_at is null or personal_rollup_at < latest_personal_correction))
    or coalesce(personal_names_deleted, false) then
    perform private.admin_refresh_analytics(target_profile_id);
    refreshed_personal := true;
  end if;

  select max(greatest(game.finished_at, game.corrected_at))
  into latest_change
  from public.games as game
  where game.status = 'finished';

  select rollup.updated_at,
         cardinality(private.deleted_profiles_named_at(
           rollup.payload,
           'lax $.rows[*].playerId',
           'lax $.quarters[*].rows[*].playerId')) > 0
  into elo_rollup_at, board_names_deleted
  from public.global_stats_rollups as rollup where rollup.key = 'elo_leaderboard';

  if (latest_change is not null and (elo_rollup_at is null or elo_rollup_at < latest_change))
    or coalesce(board_names_deleted, false) then
    perform private.refresh_elo_rollups();
    refreshed_elo := true;
  end if;

  return jsonb_build_object(
    'refreshed', refreshed_personal, 'refreshedElo', refreshed_elo,
    'rollupGames', rollup_games, 'liveGames', live_games
  );
end;
$function$;

-- The dashboard also shows other players' analytics, read from their own
-- caches, which only their own staleness check rebuilds. This removes deleted
-- accounts from such a cache in place, making the same edits as the deletion
-- (personal_stats_rollups_attach_charts rebuilds the rest from the unlinked
-- seats). It never rebuilds another player's stats. It skips a row that a
-- refresh or a deletion is writing rather than wait for it or write over its
-- result; a later visit looks again.
create or replace function private.scrub_deleted_profiles_from_stats(target_profile_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  stats_payload jsonb;
  deleted_ids text[];
  scrubbed jsonb;
begin
  -- Nearly every cache names no deleted account: find out without a lock.
  select private.deleted_profiles_named_at(
           rollup.payload,
           'lax $.statsScreen.headToHead[*].opponentId',
           'lax $.insightsScreen.rivalries[*].opponentId')::text[]
  into deleted_ids
  from public.personal_stats_rollups as rollup
  where rollup.profile_id = target_profile_id;

  if coalesce(cardinality(deleted_ids), 0) = 0 then
    return false;
  end if;

  select rollup.payload into stats_payload
  from public.personal_stats_rollups as rollup
  where rollup.profile_id = target_profile_id
  for update skip locked;

  if not found then
    return false;
  end if;

  deleted_ids := private.deleted_profiles_named_at(
    stats_payload,
    'lax $.statsScreen.headToHead[*].opponentId',
    'lax $.insightsScreen.rivalries[*].opponentId')::text[];

  if cardinality(deleted_ids) = 0 then
    return false;
  end if;

  scrubbed := stats_payload;

  if jsonb_typeof(scrubbed #> '{statsScreen,headToHead}') = 'array' then
    scrubbed := jsonb_set(scrubbed, '{statsScreen,headToHead}', coalesce((
      select jsonb_agg(entry order by position)
      from jsonb_array_elements(scrubbed #> '{statsScreen,headToHead}') with ordinality as entries(entry, position)
      where not coalesce(entry->>'opponentId' = any(deleted_ids), false)
    ), '[]'::jsonb));
  end if;

  if jsonb_typeof(scrubbed #> '{insightsScreen,rivalries}') = 'array' then
    scrubbed := jsonb_set(scrubbed, '{insightsScreen,rivalries}', coalesce((
      select jsonb_agg(entry order by position)
      from jsonb_array_elements(scrubbed #> '{insightsScreen,rivalries}') with ordinality as entries(entry, position)
      where not coalesce(entry->>'opponentId' = any(deleted_ids), false)
    ), '[]'::jsonb));
  end if;

  -- A game won by any deleted account shows its tombstone name, as the
  -- server-built histories do once rebuilt.
  if jsonb_typeof(scrubbed #> '{statsScreen,games,items}') = 'array' then
    scrubbed := jsonb_set(scrubbed, '{statsScreen,games,items}', coalesce((
      select jsonb_agg(
        case
          when deleted_winner.tombstone_name is not null
            then item || jsonb_build_object('winnerName', deleted_winner.tombstone_name)
          else item
        end
        order by position
      )
      from jsonb_array_elements(scrubbed #> '{statsScreen,games,items}') with ordinality as entries(item, position)
      left join lateral (
        select winner.player_name as tombstone_name
        from public.games as game
        join public.profiles as winner on winner.id = game.winner_profile_id
        where jsonb_typeof(item) = 'object'
          and game.id = case
            when pg_input_is_valid(item->>'gameId', 'uuid') then (item->>'gameId')::uuid
          end
          and winner.deleted_at is not null
      ) as deleted_winner on true
    ), '[]'::jsonb));
  end if;

  -- payload only: updated_at stays, so a pending staleness check still runs.
  update public.personal_stats_rollups
  set payload = scrubbed
  where public.personal_stats_rollups.profile_id = target_profile_id;

  return true;
end;
$function$;

revoke all on function private.scrub_deleted_profiles_from_stats(uuid) from public, anon, authenticated;

-- Unlike reconcile_stale_rollup, this takes a profile id: all it can do to
-- another player's cache is remove entries naming deleted accounts, once, and
-- it returns nothing about it.
create or replace function public.reconcile_viewed_rollup(viewed_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  viewer_profile_id uuid := (select auth.uid());
begin
  if viewer_profile_id is null then
    raise exception 'authenticated profile is required';
  end if;

  -- A token left over from a deleted account changes nothing.
  if viewed_profile_id is null
    or exists (
      select 1 from public.profiles as profile
      where profile.id = viewer_profile_id and profile.deleted_at is not null
    ) then
    return;
  end if;

  perform private.scrub_deleted_profiles_from_stats(viewed_profile_id);
end;
$function$;

revoke all on function public.reconcile_viewed_rollup(uuid) from public;
revoke all on function public.reconcile_viewed_rollup(uuid) from anon;
grant execute on function public.reconcile_viewed_rollup(uuid) to authenticated;
grant execute on function public.reconcile_viewed_rollup(uuid) to service_role;
