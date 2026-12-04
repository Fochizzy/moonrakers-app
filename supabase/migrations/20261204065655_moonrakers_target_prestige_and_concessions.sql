-- Target prestige, concessions and called games.
--
-- A game is now played to a target prestige chosen at setup, and ends on its
-- own when a player reaches it. It can also end early: a player concedes (the
-- rest play on), or the table calls the game. Until now the only way to save
-- such a game was to fake a normal finish. See
-- docs/superpowers/specs/2026-12-04-moonrakers-concessions-design.md.
--
-- This migration:
--   1. Records the target, why the game ended, and who conceded when.
--   2. Validates those fields on save. Older app versions send none of them and
--      save exactly as before ('played_out', no target).
--   3. Ranks players who conceded below everyone who did not, in ELO. A called
--      game reads closeness from spread alone and is weighted by how close the
--      leader was to the target. The multiplier stays one number per game.
--   4. Exposes the new fields on game history and adds get_concession_stats.
--
-- games.status stays 'finished' for every end reason, so the many existing
-- status = 'finished' filters keep counting these games.

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------

alter table public.games
  add column if not exists target_prestige int,
  add column if not exists end_reason text not null default 'played_out';

alter table public.games
  drop constraint if exists games_target_prestige_range,
  add constraint games_target_prestige_range
    check (target_prestige is null or target_prestige between 1 and 99),
  drop constraint if exists games_end_reason_valid,
  add constraint games_end_reason_valid
    check (end_reason in ('played_out', 'called', 'last_standing'));

alter table public.game_participants
  add column if not exists conceded_after_round int,
  add column if not exists concession_order int,
  add column if not exists concession_reason text;

alter table public.game_participants
  drop constraint if exists game_participants_concession_fields_together,
  add constraint game_participants_concession_fields_together
    check (
      (conceded_after_round is null) = (concession_order is null)
      and (concession_reason is null or concession_order is not null)
    ),
  drop constraint if exists game_participants_concession_values,
  add constraint game_participants_concession_values
    check (
      (conceded_after_round is null or conceded_after_round >= 0)
      and (concession_order is null or concession_order >= 1)
      and (concession_reason is null or concession_reason in ('conceded', 'left_table'))
    ),
  drop constraint if exists game_participants_conceder_not_winner,
  add constraint game_participants_conceder_not_winner
    check (not (is_winner and concession_order is not null));

-- ---------------------------------------------------------------------------
-- 2. Save
-- ---------------------------------------------------------------------------
-- public.save_completed_game (host and player authorization) is unchanged; it
-- calls this function, which now also stores and validates the new fields.
-- Restated from the live definition (guest profiles: every participant is a
-- known profile, and guests are not counted as registered players).

create or replace function private.save_completed_game_unverified(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  new_game_id        uuid;
  existing_game_id   uuid;
  requested_host_profile_id   uuid;
  requested_group_id          uuid;
  requested_winner_profile_id uuid;
  requested_client_game_id    uuid;
  requested_target_prestige   int;
  requested_end_reason        text;
  participant_count  int;
  conceder_count     int;
  active_count       int;
  winner_prestige    numeric;
  active_best        numeric;
begin
  requested_host_profile_id   := nullif(payload->>'host_profile_id', '')::uuid;
  requested_group_id          := nullif(payload->>'group_id', '')::uuid;
  requested_winner_profile_id := nullif(payload->>'winner_profile_id', '')::uuid;
  requested_client_game_id    := nullif(payload->>'client_game_id', '')::uuid;
  requested_target_prestige   := nullif(payload->>'target_prestige', '')::int;
  requested_end_reason        := coalesce(nullif(payload->>'end_reason', ''), 'played_out');
  participant_count := coalesce(jsonb_array_length(coalesce(payload->'participants','[]'::jsonb)), 0);

  if requested_host_profile_id is null or requested_host_profile_id <> (select auth.uid()) then
    raise exception 'host_profile_id must match the authenticated profile';
  end if;

  if participant_count < 2 or participant_count > 5 then
    raise exception 'games must have between 2 and 5 participants';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(payload->'participants','[]'::jsonb)) as r(item)
    where nullif(r.item->>'profile_id','') is null
  ) then
    raise exception 'every participant must be a player or a guest profile';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(payload->'participants','[]'::jsonb)) as r(item)
    where not exists (
      select 1
      from public.profiles
      where public.profiles.id = (r.item->>'profile_id')::uuid
        and public.profiles.deleted_at is null
    )
  ) then
    raise exception 'unknown participant';
  end if;

  if requested_client_game_id is not null then
    select public.games.id
    into existing_game_id
    from public.games
    where public.games.client_game_id = requested_client_game_id
      and public.games.host_profile_id = requested_host_profile_id;

    if existing_game_id is not null then
      return existing_game_id;
    end if;
  end if;

  -- Target, end reason and concessions ------------------------------------
  if requested_end_reason not in ('played_out', 'called', 'last_standing') then
    raise exception 'end_reason must be played_out, called or last_standing';
  end if;

  if requested_target_prestige is not null
     and requested_target_prestige not between 1 and 99 then
    raise exception 'target_prestige must be between 1 and 99';
  end if;

  select
    count(*) filter (where nullif(r.item->>'concession_order', '') is not null),
    count(*) filter (where nullif(r.item->>'concession_order', '') is null),
    max(coalesce((r.item->>'total_prestige')::numeric, 0))
      filter (where nullif(r.item->>'concession_order', '') is null),
    max(coalesce((r.item->>'total_prestige')::numeric, 0))
      filter (where nullif(r.item->>'profile_id', '')::uuid = requested_winner_profile_id)
  into conceder_count, active_count, active_best, winner_prestige
  from jsonb_array_elements(coalesce(payload->'participants','[]'::jsonb)) as r(item);

  if active_count = 0 then
    raise exception 'at least one participant must not have conceded';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(payload->'participants','[]'::jsonb)) as r(item)
    where nullif(r.item->>'concession_order', '') is not null
      and nullif(r.item->>'profile_id', '')::uuid = requested_winner_profile_id
  ) then
    raise exception 'a player who conceded cannot be the winner';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(payload->'participants','[]'::jsonb)) as r(item)
    where (nullif(r.item->>'concession_order', '') is null)
          <> (nullif(r.item->>'conceded_after_round', '') is null)
       or (nullif(r.item->>'concession_reason', '') is not null
           and nullif(r.item->>'concession_order', '') is null)
  ) then
    raise exception 'concession_order and conceded_after_round go together';
  end if;

  -- Orders run 1..k with no gaps or repeats.
  if conceder_count > 0 and (
    select array_agg((r.item->>'concession_order')::int order by (r.item->>'concession_order')::int)
    from jsonb_array_elements(coalesce(payload->'participants','[]'::jsonb)) as r(item)
    where nullif(r.item->>'concession_order', '') is not null
  ) is distinct from (select array_agg(i order by i) from generate_series(1, conceder_count) as i) then
    raise exception 'concession_order must run 1..k without gaps';
  end if;

  -- A player cannot concede after more turns than they have rows for.
  if exists (
    select 1
    from jsonb_array_elements(coalesce(payload->'participants','[]'::jsonb)) as r(item)
    where nullif(r.item->>'conceded_after_round', '') is not null
      and (
        (r.item->>'conceded_after_round')::int < 0
        or (r.item->>'conceded_after_round')::int > (
          select count(*)
          from jsonb_array_elements(coalesce(payload->'rounds','[]'::jsonb)) as rr(round_item)
          where rr.round_item->>'participant_id' = r.item->>'profile_id'
        )
      )
  ) then
    raise exception 'conceded_after_round exceeds the turns saved for that player';
  end if;

  if requested_end_reason = 'last_standing' and active_count <> 1 then
    raise exception 'last_standing needs exactly one player who did not concede';
  end if;

  if requested_end_reason = 'last_standing' and not exists (
    select 1
    from jsonb_array_elements(coalesce(payload->'participants','[]'::jsonb)) as r(item)
    where nullif(r.item->>'concession_order', '') is null
      and nullif(r.item->>'profile_id', '')::uuid = requested_winner_profile_id
  ) then
    raise exception 'last_standing must be won by the player who did not concede';
  end if;

  if requested_target_prestige is not null and requested_end_reason = 'played_out'
     and payload ? 'end_reason'
     and coalesce(winner_prestige, 0) < requested_target_prestige then
    raise exception 'a played-out game must be won at or above the target';
  end if;

  if requested_target_prestige is not null and requested_end_reason = 'called'
     and coalesce(active_best, 0) >= requested_target_prestige then
    raise exception 'a called game cannot have a player at the target';
  end if;

  -- Insert ------------------------------------------------------------------
  perform set_config('app.skip_rollup_trigger', 'true', true);

  insert into public.games (
    host_profile_id,
    group_id,
    group_name_snapshot,
    status,
    created_at,
    finished_at,
    winner_profile_id,
    client_game_id,
    target_prestige,
    end_reason
  ) values (
    requested_host_profile_id,
    requested_group_id,
    nullif(payload->>'group_name_snapshot', ''),
    'finished',
    case
      when nullif(payload->>'created_at','') is null then now()
      else (payload->>'created_at')::timestamptz
    end,
    now(),
    requested_winner_profile_id,
    requested_client_game_id,
    requested_target_prestige,
    requested_end_reason
  )
  returning id into new_game_id;

  with participant_rows as (
    select row_number() over () as row_num, item
    from jsonb_array_elements(coalesce(payload->'participants','[]'::jsonb)) as r(item)
  )
  insert into public.game_participants (
    game_id,
    profile_id,
    player_name_snapshot,
    display_name_snapshot,
    color_snapshot,
    assigned_card_art_index_snapshot,
    start_order,
    total_prestige,
    direct_prestige,
    assist_prestige_received,
    objective_prestige,
    score,
    assists,
    failures,
    contracts,
    is_winner,
    conceded_after_round,
    concession_order,
    concession_reason
  )
  select
    new_game_id,
    nullif(participant_rows.item->>'profile_id','')::uuid,
    coalesce(nullif(participant_rows.item->>'player_name_snapshot',''),'Unknown Player'),
    nullif(participant_rows.item->>'display_name_snapshot',''),
    nullif(participant_rows.item->>'color_snapshot',''),
    case
      when jsonb_typeof(participant_rows.item->'assigned_card_art_index_snapshot')='number'
        then (participant_rows.item->>'assigned_card_art_index_snapshot')::int
      else null
    end,
    coalesce((participant_rows.item->>'start_order')::int, participant_rows.row_num - 1),
    coalesce((participant_rows.item->>'total_prestige')::numeric, 0),
    coalesce((participant_rows.item->>'direct_prestige')::numeric, 0),
    coalesce((participant_rows.item->>'assist_prestige_received')::numeric, 0),
    coalesce((participant_rows.item->>'objective_prestige')::numeric, 0),
    coalesce((participant_rows.item->>'score')::numeric, 0),
    coalesce((participant_rows.item->>'assists')::int, 0),
    coalesce((participant_rows.item->>'failures')::int, 0),
    coalesce((participant_rows.item->>'contracts')::int, 0),
    coalesce(
      nullif(participant_rows.item->>'profile_id','')::uuid = requested_winner_profile_id,
      false
    ),
    nullif(participant_rows.item->>'conceded_after_round','')::int,
    nullif(participant_rows.item->>'concession_order','')::int,
    case
      when nullif(participant_rows.item->>'concession_order','') is null then null
      else coalesce(nullif(participant_rows.item->>'concession_reason',''), 'conceded')
    end
  from participant_rows;

  insert into public.game_rounds (
    game_id,
    participant_id,
    round_index,
    prestige,
    contracts,
    failures,
    assist_recipients,
    assist_prestige_recipients,
    objective_count,
    objective_prestige,
    created_at
  )
  select
    new_game_id,
    participants.id,
    coalesce((round_rows.item->>'round_index')::int, 0),
    coalesce((round_rows.item->>'prestige')::numeric, 0),
    coalesce((round_rows.item->>'contracts')::int, 0),
    coalesce((round_rows.item->>'failures')::int, 0),
    coalesce(round_rows.item->'assist_recipients','{}'::jsonb),
    coalesce(round_rows.item->'assist_prestige_recipients','{}'::jsonb),
    coalesce((round_rows.item->>'objective_count')::int, 0),
    coalesce((round_rows.item->>'objective_prestige')::numeric, 0),
    now()
  from jsonb_array_elements(coalesce(payload->'rounds','[]'::jsonb)) as round_rows(item)
  join public.game_participants as participants
    on participants.game_id = new_game_id
   and participants.profile_id = nullif(round_rows.item->>'participant_id','')::uuid;

  insert into public.global_stats_rollups as global_rollup (key, payload, updated_at)
  values ('overview', jsonb_build_object(
    'gamesPlayed',       (select count(*) from public.games where public.games.status='finished'),
    'playersRegistered', (
      select count(*)
      from public.profiles
      where public.profiles.deleted_at is null
        and not public.profiles.is_guest
    ),
    'lastGameId',        new_game_id
  ), now())
  on conflict (key) do update
    set payload = excluded.payload,
        updated_at = excluded.updated_at;

  if requested_group_id is not null then
    insert into public.group_stats_rollups as group_rollup (group_id, payload, updated_at)
    values (requested_group_id, jsonb_build_object(
      'groupId',     requested_group_id,
      'gamesPlayed', (
        select count(*)
        from public.games
        where public.games.group_id = requested_group_id
      ),
      'lastGameId',  new_game_id
    ), now())
    on conflict (group_id) do update
      set payload = excluded.payload,
          updated_at = excluded.updated_at;
  end if;

  return new_game_id;
end;
$function$;

revoke all on function private.save_completed_game_unverified(jsonb)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. ELO
-- ---------------------------------------------------------------------------
-- private.refresh_all_elo_snapshots is patched in place rather than restated,
-- the way 20260816130000 patched get_chart_dataset: each fragment must match
-- the live definition exactly or the migration stops before changing anything.

do $do$
declare
  src text;

  procedure_fragments text[][] := array[
    -- (a) a per-game completeness weight for called games.
    array[
      $f$  effective_k   numeric;$f$,
      $f$  effective_k   numeric;
  completeness  numeric;
  leader_prestige numeric;$f$
    ],
    -- (b) carry each player's concession order and the game's end reason and
    -- target into the per-game record. 0 means the player did not concede.
    array[
      $f$      max(gs.settled_at) as settled_at
    from public.games as g$f$,
      $f$      max(gs.settled_at) as settled_at,
      array_agg(
        coalesce(gp.concession_order, 0)
        order by gp.start_order asc, gp.profile_id asc
      ) filter (where gp.profile_id is not null) as concession_orders,
      g.end_reason,
      g.target_prestige
    from public.games as g$f$
    ],
    array[
      $f$    group by g.id, g.winner_profile_id$f$,
      $f$    group by g.id, g.winner_profile_id, g.end_reason, g.target_prestige$f$
    ],
    -- (c) finishing position: winner, then everyone who stayed in, then the
    -- players who conceded, latest concession first.
    array[
      $f$        avg(ranked.pos) over (
          partition by ranked.is_winner, ranked.prestige, ranked.end_score
        ) as position$f$,
      $f$        avg(ranked.pos) over (
          partition by ranked.is_winner, ranked.conc, ranked.prestige, ranked.end_score
        ) as position$f$
    ],
    array[
      $f$          t.end_score,
          (winner_id is not null and t.pid = winner_id) as is_winner,
          row_number() over (
            order by
              (winner_id is not null and t.pid = winner_id) desc,
              t.prestige desc,$f$,
      $f$          t.end_score,
          t.conc,
          (winner_id is not null and t.pid = winner_id) as is_winner,
          row_number() over (
            order by
              (winner_id is not null and t.pid = winner_id) desc,
              (t.conc = 0) desc,
              t.conc desc,
              t.prestige desc,$f$
    ],
    array[
      $f$          game_rec.total_prestiges,
          game_rec.end_scores
        ) with ordinality as t(pid, prestige, end_score, ord)$f$,
      $f$          game_rec.total_prestiges,
          game_rec.end_scores,
          game_rec.concession_orders
        ) with ordinality as t(pid, prestige, end_score, conc, ord)$f$
    ],
    -- (d) a called game was cut off, so how late the lead changed says nothing
    -- about closeness: use the spread alone.
    array[
      $f$      when game_rec.settled_at is null then spread_decisive$f$,
      $f$      when game_rec.settled_at is null or game_rec.end_reason = 'called' then spread_decisive$f$
    ],
    -- (e) ...and weight it by how far the leader had got toward the target.
    array[
      $f$    effective_k := k * (elo_min_swing + (elo_max_swing - elo_min_swing) * decisiveness);$f$,
      $f$    effective_k := k * (elo_min_swing + (elo_max_swing - elo_min_swing) * decisiveness);

    completeness := 1;
    if game_rec.end_reason = 'called' and coalesce(game_rec.target_prestige, 0) > 0 then
      select max(t.prestige)
      into leader_prestige
      from unnest(game_rec.total_prestiges, game_rec.concession_orders) as t(prestige, conc)
      where t.conc = 0;

      completeness := least(
        1::numeric,
        greatest(0.25::numeric, coalesce(leader_prestige, 0) / game_rec.target_prestige)
      );
    end if;
    effective_k := effective_k * completeness;$f$
    ]
  ];
  i int;
begin
  select pg_get_functiondef('private.refresh_all_elo_snapshots()'::regprocedure)
  into src;

  if src is null then
    raise exception 'private.refresh_all_elo_snapshots not found';
  end if;

  -- Already patched (the migration re-ran): nothing to do.
  if position('concession_orders' in src) > 0 then
    return;
  end if;

  for i in 1..array_length(procedure_fragments, 1) loop
    if position(procedure_fragments[i][1] in src) = 0 then
      raise exception 'ELO fragment % did not match - live definition drifted', i;
    end if;
    if position(procedure_fragments[i][1] in substr(src, position(procedure_fragments[i][1] in src) + 1)) > 0 then
      raise exception 'ELO fragment % is not unique', i;
    end if;
    src := replace(src, procedure_fragments[i][1], procedure_fragments[i][2]);
  end loop;

  execute src;
end
$do$;

-- ---------------------------------------------------------------------------
-- 4a. Game history carries the end reason, target and concessions
-- ---------------------------------------------------------------------------

do $do$
declare
  src text;
  patched text;
begin
  select pg_get_functiondef(
    'public.get_game_history(uuid, integer, timestamptz, uuid, uuid)'::regprocedure
  )
  into src;

  if src is null then
    raise exception 'public.get_game_history not found';
  end if;

  if position('''endReason''' in src) > 0 then
    return;
  end if;

  patched := replace(
    src,
    $f$        'contracts',      gp.contracts,$f$,
    $f$        'contracts',      gp.contracts,
        'endReason',      g.end_reason,
        'targetPrestige', g.target_prestige,
        'concessionOrder', gp.concession_order,
        'concededAfterRound', gp.conceded_after_round,
        'concessionReason', gp.concession_reason,$f$
  );
  if patched = src then
    raise exception 'game history item block did not match - live definition drifted';
  end if;
  src := patched;

  patched := replace(
    src,
    $f$            'totalPrestige',        a.total_prestige
          ) order by a.start_order asc$f$,
    $f$            'totalPrestige',        a.total_prestige,
            'concessionOrder',      a.concession_order,
            'concededAfterRound',   a.conceded_after_round,
            'concessionReason',     a.concession_reason
          ) order by a.start_order asc$f$
  );
  if patched = src then
    raise exception 'game history player block did not match - live definition drifted';
  end if;

  execute patched;
end
$do$;

-- ---------------------------------------------------------------------------
-- 4b. Concession statistics
-- ---------------------------------------------------------------------------
-- One player's record (the caller unless focus_player_id is given) plus the
-- league-wide picture. Games are shared-read for signed-in players, so the
-- league numbers cover every finished game, as the other analytics do.

create or replace function public.get_concession_stats(focus_player_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  viewer_id uuid := auth.uid();
  target_id uuid;
  player_payload jsonb;
  league_payload jsonb;
  targets_payload jsonb;
begin
  if viewer_id is null then
    raise exception 'authentication required';
  end if;

  target_id := coalesce(focus_player_id, viewer_id);

  select jsonb_build_object(
    'playerId', target_id,
    'gamesPlayed', count(*),
    'gamesWithTarget', count(*) filter (where g.target_prestige is not null),
    'concessions', count(*) filter (where gp.concession_order is not null),
    'conceded', count(*) filter (where gp.concession_reason = 'conceded'),
    'leftTable', count(*) filter (where gp.concession_reason = 'left_table'),
    'concessionRate', round(
      (count(*) filter (where gp.concession_order is not null))::numeric
        / nullif(count(*), 0) * 100,
      1
    ),
    -- How far toward the target a player usually was when they conceded.
    'avgProgressAtConcession', round(
      avg(gp.total_prestige / g.target_prestige * 100)
        filter (where gp.concession_order is not null and g.target_prestige is not null),
      1
    ),
    'avgTurnsBeforeConceding', round(
      avg(gp.conceded_after_round) filter (where gp.concession_order is not null),
      1
    ),
    'calledGames', count(*) filter (where g.end_reason = 'called'),
    'calledWins', count(*) filter (where g.end_reason = 'called' and gp.is_winner),
    'winsByConcession', count(*) filter (where g.end_reason = 'last_standing' and gp.is_winner),
    -- Games another player conceded in, and how often this player still won.
    'gamesWithOpponentConcession', count(*) filter (
      where gp.concession_order is null
        and exists (
          select 1 from public.game_participants as other
          where other.game_id = g.id and other.id <> gp.id and other.concession_order is not null
        )
    ),
    'targetWins', count(*) filter (
      where g.end_reason = 'played_out' and g.target_prestige is not null and gp.is_winner
    )
  )
  into player_payload
  from public.game_participants as gp
  join public.games as g on g.id = gp.game_id and g.status = 'finished'
  where gp.profile_id = target_id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'targetPrestige', by_target.target_prestige,
      'games', by_target.games,
      'wins', by_target.wins,
      'winRate', round(by_target.wins::numeric / nullif(by_target.games, 0) * 100, 1)
    )
    order by by_target.target_prestige
  ), '[]'::jsonb)
  into targets_payload
  from (
    select g.target_prestige, count(*) as games, count(*) filter (where gp.is_winner) as wins
    from public.game_participants as gp
    join public.games as g on g.id = gp.game_id and g.status = 'finished'
    where gp.profile_id = target_id
      and g.target_prestige is not null
    group by g.target_prestige
  ) as by_target;

  select jsonb_build_object(
    'gamesPlayed', count(*),
    'gamesWithTarget', count(*) filter (where g.target_prestige is not null),
    'playedOut', count(*) filter (where g.end_reason = 'played_out'),
    'called', count(*) filter (where g.end_reason = 'called'),
    'lastStanding', count(*) filter (where g.end_reason = 'last_standing'),
    'calledRate', round(
      (count(*) filter (where g.end_reason = 'called'))::numeric / nullif(count(*), 0) * 100,
      1
    ),
    'gamesWithConcession', count(*) filter (
      where exists (
        select 1 from public.game_participants as gp
        where gp.game_id = g.id and gp.concession_order is not null
      )
    ),
    'mostCommonTarget', (
      select g2.target_prestige
      from public.games as g2
      where g2.status = 'finished' and g2.target_prestige is not null
      group by g2.target_prestige
      order by count(*) desc, g2.target_prestige desc
      limit 1
    )
  )
  into league_payload
  from public.games as g
  where g.status = 'finished';

  return jsonb_build_object(
    'player', player_payload || jsonb_build_object('byTarget', targets_payload),
    'league', league_payload,
    'generatedAt', now()
  );
end;
$function$;

revoke all on function public.get_concession_stats(uuid) from public, anon;
grant execute on function public.get_concession_stats(uuid) to authenticated;

notify pgrst, 'reload schema';
