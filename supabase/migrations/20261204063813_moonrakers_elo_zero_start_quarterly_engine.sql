-- ELO now starts at 0, and every calendar quarter gets its own rating table
-- alongside the all-time one.
--
-- Starting at 0: ratings are read as "points above or below an average player"
-- (+60, -30) rather than around an arbitrary 1000. The update rule only ever
-- looks at rating differences, so moving the start shifts every rating by the
-- same 1000 and changes no one's order or delta.
--
-- Quarterly: each quarter (Q1 = Jan-Mar, UTC) replays only that quarter's games
-- from a fresh start of 0, with the same per-game rule as the all-time table.
-- The rollup keeps every quarter that has games; get_elo_screen ranks them by
-- the requested sort key and always includes the current quarter, empty or not.
--
-- The per-game update moved into private.elo_apply_game so both tables share
-- one implementation. A table is a jsonb map of player id to running state:
-- r rating, pk peak, g games, w wins, l losses, ds delta sum, bst/wst best and
-- worst single-game delta, fm form string, sc score total, pr prestige total.

create or replace function private.elo_apply_game(
  state jsonb,
  pids text[],
  actual_scores numeric[],
  winner_id text,
  effective_k numeric,
  end_scores numeric[],
  prestiges numeric[]
)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  n int := coalesce(array_length(pids, 1), 0);
  before_ratings numeric[] := array[]::numeric[];
  next_state jsonb := coalesce(state, '{}'::jsonb);
  st jsonb;
  total_exp numeric;
  expected numeric;
  delta_val int;
  new_rating numeric;
  won boolean;
  i int;
  j int;
begin
  -- Everyone's expectation is read from the ratings before this game.
  for i in 1..n loop
    before_ratings := before_ratings || coalesce((next_state->pids[i]->>'r')::numeric, 0::numeric);
  end loop;

  for i in 1..n loop
    total_exp := 0;
    for j in 1..n loop
      if j <> i then
        total_exp := total_exp + 1.0 / (1.0 + pow(10.0, (before_ratings[j] - before_ratings[i]) / 400.0));
      end if;
    end loop;
    expected := case when n > 1 then total_exp / (n - 1) else 0.5 end;

    delta_val := round(effective_k * (actual_scores[i] - expected))::int;
    new_rating := before_ratings[i] + delta_val;
    won := winner_id is not null and winner_id = pids[i];
    st := coalesce(next_state->pids[i], '{}'::jsonb);

    next_state := next_state || jsonb_build_object(pids[i], jsonb_build_object(
      'r',   new_rating,
      'pk',  greatest(coalesce((st->>'pk')::numeric, 0::numeric), new_rating),
      'g',   coalesce((st->>'g')::int, 0) + 1,
      'w',   coalesce((st->>'w')::int, 0) + case when won then 1 else 0 end,
      'l',   coalesce((st->>'l')::int, 0) + case when won then 0 else 1 end,
      'ds',  coalesce((st->>'ds')::numeric, 0) + delta_val,
      'bst', greatest(coalesce((st->>'bst')::int, 0), delta_val),
      'wst', least(coalesce((st->>'wst')::int, 0), delta_val),
      'fm',  coalesce(st->>'fm', '') || case when won then 'W' else 'L' end,
      'sc',  coalesce((st->>'sc')::numeric, 0) + coalesce(end_scores[i], 0),
      'pr',  coalesce((st->>'pr')::numeric, 0) + coalesce(prestiges[i], 0)
    ));
  end loop;

  return next_state;
end;
$$;

revoke all on function private.elo_apply_game(jsonb, text[], numeric[], text, numeric, numeric[], numeric[]) from public;
revoke all on function private.elo_apply_game(jsonb, text[], numeric[], text, numeric, numeric[], numeric[]) from anon;
revoke all on function private.elo_apply_game(jsonb, text[], numeric[], text, numeric, numeric[], numeric[]) from authenticated;

-- One quarter's leaderboard from its state map, best rating first. Only players
-- who played that quarter appear, since only they are in the map.
create or replace function private.elo_quarter_board(quarter_key text, state jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'key', quarter_key,
    'label', concat('Q', right(quarter_key, 1), ' ', left(quarter_key, 4)),
    'rows', coalesce(jsonb_agg(board.row_data order by board.rating desc, lower(board.name), board.player_id), '[]'::jsonb)
  )
  from (
    select
      p.id as player_id,
      coalesce(nullif(p.display_name, ''), p.player_name, 'Player') as name,
      (s.value->>'r')::numeric as rating,
      jsonb_build_object(
        'playerId',             p.id,
        'name',                 coalesce(nullif(p.display_name, ''), p.player_name, 'Player'),
        'color',                p.favorite_color,
        'assignedCardArtIndex', p.assigned_card_art_index,
        'currentElo',           round((s.value->>'r')::numeric)::int,
        'peakElo',              round((s.value->>'pk')::numeric)::int,
        'gamesPlayed',          (s.value->>'g')::int,
        'wins',                 (s.value->>'w')::int,
        'losses',               (s.value->>'l')::int,
        'confidence',           round(least((s.value->>'g')::numeric / 12, 1.0), 4),
        'avgDelta',             round((s.value->>'ds')::numeric / greatest((s.value->>'g')::int, 1), 1),
        'bestDelta',            (s.value->>'bst')::int,
        'worstDelta',           (s.value->>'wst')::int,
        'recentForm',           right(s.value->>'fm', 6),
        'score',                (s.value->>'sc')::numeric,
        'prestige',             (s.value->>'pr')::numeric,
        'efficiency',           round((s.value->>'w')::numeric / greatest((s.value->>'g')::int, 1), 4),
        'avgPrestige',          round((s.value->>'pr')::numeric / greatest((s.value->>'g')::int, 1), 2)
      ) as row_data
    from jsonb_each(coalesce(state, '{}'::jsonb)) as s
    join public.profiles as p
      on p.id::text = s.key
     and p.deleted_at is null
  ) as board;
$$;

revoke all on function private.elo_quarter_board(text, jsonb) from public;
revoke all on function private.elo_quarter_board(text, jsonb) from anon;
revoke all on function private.elo_quarter_board(text, jsonb) from authenticated;

create or replace function private.refresh_all_elo_snapshots()
returns void language plpgsql security definer set search_path = ''
as $$
declare
  game_rec   record;
  part_rec   record;
  pid        text;
  i          int;
  n          int;
  winner_id  uuid;
  game_parts uuid[];
  actual_s   numeric;
  base_actual numeric;
  result_bases numeric[];
  actual_scores numeric[];
  prestige_mean numeric;
  end_mean      numeric;
  prestige_spread    numeric;
  spread_decisive    numeric;
  decisiveness  numeric;
  effective_k   numeric;
  flow_norm     numeric;
  prestige_norm numeric;
  end_norm      numeric;
  performance_signal numeric;
  k          constant numeric := 32;
  conf_cap   constant int     := 12;
  elo_result_weight constant numeric := 0.6;
  elo_performance_weight constant numeric := 0.4;
  elo_min_swing constant numeric := 0.75;
  elo_max_swing constant numeric := 1.25;
  elo_decisive_spread_ratio constant numeric := 0.5;
  all_state     jsonb := '{}'::jsonb;
  quarter_state jsonb := '{}'::jsonb;
  quarter_now   text  := null;
  quarter_boards jsonb := '[]'::jsonb;
  st jsonb;
  g_count int;
  leaderboard_rows jsonb := '[]'::jsonb;
  lrow jsonb;
begin
  for game_rec in
    with round_deltas as (
      -- The player taking the turn banks their own prestige and objectives, plus
      -- the score-only components: contracts (+5), assists given (+3), failures (-4).
      select
        gr.game_id,
        gr.participant_id,
        gr.round_index,
        coalesce(gr.prestige, 0)::numeric
          + coalesce(gr.objective_prestige, 0)::numeric as prestige_delta,
        coalesce(gr.contracts, 0)::numeric * 5
          - coalesce(gr.failures, 0)::numeric * 4
          + coalesce((
              select count(*)
              from jsonb_each_text(coalesce(gr.assist_recipients, '{}'::jsonb))
                as assists_given(assist_key, assist_value)
              where coalesce(nullif(assists_given.assist_value, '')::numeric, 0) > 0
            ), 0)::numeric * 3 as bonus_delta
      from public.game_rounds as gr
      union all
      -- Assist prestige lands on the recipient in the round it was given.
      select
        gr.game_id,
        recipient.id as participant_id,
        gr.round_index,
        coalesce(nullif(assists_received.assist_value, '')::numeric, 0) as prestige_delta,
        0::numeric as bonus_delta
      from public.game_rounds as gr
      cross join lateral jsonb_each_text(
        coalesce(gr.assist_prestige_recipients, '{}'::jsonb)
      ) as assists_received(assist_key, assist_value)
      join public.game_participants as recipient
        on recipient.game_id = gr.game_id
       and recipient.profile_id::text = assists_received.assist_key
    ),
    round_totals as (
      select
        game_id,
        participant_id,
        round_index,
        sum(prestige_delta) as prestige_delta,
        sum(bonus_delta) as bonus_delta
      from round_deltas
      group by game_id, participant_id, round_index
    ),
    -- Does a game's round detail actually reconstruct its stored totals?
    --
    -- Games recorded before 2026-04-09 kept their turn rows but lost the
    -- prestige on them, so replaying those yields a trajectory that is not
    -- merely imprecise but wrong - in several the apparent leader is never the
    -- recorded winner. That information was never captured and cannot be
    -- recovered from the totals, so those games are excluded from every
    -- trajectory read below and fall back to their final standings instead.
    --
    -- Prestige is the right thing to reconcile against: it is fully
    -- reconstructible in principle, whereas score legitimately carries
    -- head-to-head mission bonuses the rounds table has no column for.
    participant_prestige as (
      select game_id, participant_id, sum(prestige_delta) as replayed_prestige
      from round_totals
      group by game_id, participant_id
    ),
    game_trust as (
      select
        gp.game_id,
        sum(abs(
          coalesce(gp.total_prestige, 0)::numeric
          - coalesce(pp.replayed_prestige, 0)
        )) < 0.5 as trustworthy
      from public.game_participants as gp
      join public.games as g
        on g.id = gp.game_id
       and g.status = 'finished'
      left join participant_prestige as pp
        on pp.game_id = gp.game_id
       and pp.participant_id = gp.id
      where gp.profile_id is not null
      group by gp.game_id
    ),
    -- Every scored player gets a row at every turn of their game, so players who
    -- did not act on a turn carry their previous total forward and the whole
    -- field can be compared at any point.
    turn_grid as (
      select
        gp.game_id,
        gp.id as participant_id,
        turns.round_index
      from public.game_participants as gp
      join public.games as g
        on g.id = gp.game_id
       and g.status = 'finished'
      join game_trust as gt
        on gt.game_id = gp.game_id
       and gt.trustworthy
      join (
        select game_id, round_index
        from public.game_rounds
        group by game_id, round_index
      ) as turns on turns.game_id = gp.game_id
      where gp.profile_id is not null
    ),
    running_totals as (
      select
        tg.game_id,
        tg.participant_id,
        tg.round_index,
        greatest(
          0::numeric,
          sum(coalesce(rt.prestige_delta, 0)) over turn_window
        ) + sum(coalesce(rt.bonus_delta, 0)) over turn_window as running_score
      from turn_grid as tg
      left join round_totals as rt
        on rt.game_id = tg.game_id
       and rt.participant_id = tg.participant_id
       and rt.round_index = tg.round_index
      window turn_window as (
        partition by tg.game_id, tg.participant_id
        order by tg.round_index
        rows between unbounded preceding and current row
      )
    ),
    turn_standings as (
      select
        game_id,
        participant_id,
        round_index,
        private.elo_field_standing(
          running_score,
          avg(running_score) over (partition by game_id, round_index),
          count(*) over (partition by game_id, round_index)::int
        ) as standing,
        row_number() over (
          partition by game_id, participant_id order by round_index
        )::numeric as turn_weight
      from running_totals
    ),
    participant_flow as (
      select
        game_id,
        participant_id,
        sum(standing * turn_weight) / nullif(sum(turn_weight), 0) as flow_score
      from turn_standings
      group by game_id, participant_id
    ),
    -- Who was actually ahead at each turn, by running prestige - the win
    -- condition, not the broader score.
    running_prestige as (
      select
        tg.game_id,
        tg.participant_id,
        tg.round_index,
        greatest(
          0::numeric,
          sum(coalesce(rt.prestige_delta, 0)) over (
            partition by tg.game_id, tg.participant_id
            order by tg.round_index
            rows between unbounded preceding and current row
          )
        ) as running_prestige
      from turn_grid as tg
      left join round_totals as rt
        on rt.game_id = tg.game_id
       and rt.participant_id = tg.participant_id
       and rt.round_index = tg.round_index
    ),
    turn_leaders as (
      -- Strict leads only. Turns where the top is shared contribute no leader,
      -- so the opening turns where nobody has scored cannot manufacture a lead
      -- change.
      select
        game_id,
        round_index,
        case
          when count(*) filter (where running_prestige = leading_prestige) = 1
            then (array_agg(participant_id) filter (where running_prestige = leading_prestige))[1]
        end as leader
      from (
        select
          rp.*,
          max(running_prestige) over (partition by game_id, round_index) as leading_prestige
        from running_prestige as rp
      ) as ranked_turns
      group by game_id, round_index
    ),
    leader_sequence as (
      select
        game_id,
        leader,
        row_number() over (partition by game_id order by round_index) as turn_no,
        count(*) over (partition by game_id) as turns_total,
        last_value(leader) over (
          partition by game_id
          order by (leader is not null), round_index
          rows between unbounded preceding and unbounded following
        ) as final_leader
      from turn_leaders
    ),
    -- How far through the game the lead changed hands for the last time. Zero
    -- means the eventual leader was never headed; near one means it was still
    -- being decided on the closing turns.
    game_settled as (
      select
        game_id,
        max(case
          when leader is not null and leader <> final_leader
            then turn_no::numeric / turns_total
          else 0
        end) as settled_at
      from leader_sequence
      where final_leader is not null
      group by game_id
    )
    select
      g.id,
      g.winner_profile_id,
      to_char(
        min(coalesce(g.finished_at, g.created_at)) at time zone 'UTC',
        'YYYY-"Q"Q'
      ) as quarter_key,
      array_agg(gp.profile_id order by gp.start_order asc, gp.profile_id asc)
        filter (where gp.profile_id is not null) as pids,
      -- Null for games saved without round rows (legacy imports); the caller
      -- falls back to the standing implied by the final scores.
      array_agg(
        pf.flow_score
        order by gp.start_order asc, gp.profile_id asc
      ) filter (where gp.profile_id is not null) as flow_scores,
      array_agg(
        coalesce(gp.total_prestige, 0)::numeric
        order by gp.start_order asc, gp.profile_id asc
      ) filter (where gp.profile_id is not null) as total_prestiges,
      array_agg(
        coalesce(gp.score, 0)::numeric
        order by gp.start_order asc, gp.profile_id asc
      ) filter (where gp.profile_id is not null) as end_scores,
      -- Constant per game; null when the trajectory is not trustworthy.
      max(gs.settled_at) as settled_at
    from public.games as g
    join public.game_participants as gp on gp.game_id = g.id
    left join participant_flow as pf
      on pf.game_id = g.id
     and pf.participant_id = gp.id
    left join game_settled as gs on gs.game_id = g.id
    where g.status = 'finished'
    group by g.id, g.winner_profile_id
    order by coalesce(g.finished_at, g.created_at), g.id
  loop
    game_parts := game_rec.pids;
    winner_id  := game_rec.winner_profile_id;
    n          := coalesce(array_length(game_parts, 1), 0);
    if n < 2 then
      continue;
    end if;

    select avg(value) into prestige_mean
    from unnest(game_rec.total_prestiges) as value;

    select avg(value) into end_mean
    from unnest(game_rec.end_scores) as value;

    -- Finishing position, 1 for first down to 0 for last, averaged across any
    -- players level on both prestige and end score. Sums to n/2 across the
    -- field, which is what makes the game zero-sum against the expected scores.
    select array_agg((n - tied.position) / (n - 1)::numeric order by tied.ord)
    into result_bases
    from (
      select
        ranked.ord,
        avg(ranked.pos) over (
          partition by ranked.is_winner, ranked.prestige, ranked.end_score
        ) as position
      from (
        select
          t.ord,
          t.prestige,
          t.end_score,
          (winner_id is not null and t.pid = winner_id) as is_winner,
          row_number() over (
            order by
              (winner_id is not null and t.pid = winner_id) desc,
              t.prestige desc,
              t.end_score desc,
              t.ord asc
          ) as pos
        from unnest(
          game_parts,
          game_rec.total_prestiges,
          game_rec.end_scores
        ) with ordinality as t(pid, prestige, end_score, ord)
      ) as ranked
    ) as tied;

    -- How close the game was, blending where the field finished with how long
    -- the result was in doubt. Decisive means both strung out and settled early;
    -- close means bunched up, or still changing hands at the end.
    select avg(abs(value - prestige_mean)) into prestige_spread
    from unnest(game_rec.total_prestiges) as value;

    spread_decisive := case
      when prestige_mean is null or prestige_mean <= 0 then 0::numeric
      else least(
        1::numeric,
        greatest(
          0::numeric,
          (coalesce(prestige_spread, 0) / prestige_mean) / elo_decisive_spread_ratio
        )
      )
    end;

    -- Games without a trustworthy trajectory fall back to the spread alone.
    decisiveness := case
      when game_rec.settled_at is null then spread_decisive
      else greatest(
        0::numeric,
        least(1::numeric, (spread_decisive + (1::numeric - game_rec.settled_at)) / 2)
      )
    end;
    effective_k := k * (elo_min_swing + (elo_max_swing - elo_min_swing) * decisiveness);

    -- Actual scores depend only on the result, not on anyone's rating, so both
    -- tables use the same ones.
    actual_scores := array[]::numeric[];
    for i in 1..n loop
      prestige_norm := private.elo_field_standing(game_rec.total_prestiges[i], prestige_mean, n);
      end_norm      := private.elo_field_standing(game_rec.end_scores[i], end_mean, n);
      flow_norm     := coalesce(game_rec.flow_scores[i], end_norm);
      performance_signal := (flow_norm + prestige_norm + end_norm) / 3.0;

      base_actual := coalesce(result_bases[i], 0.5);
      actual_s := greatest(
        0::numeric,
        least(
          1::numeric,
          base_actual * elo_result_weight + performance_signal * elo_performance_weight
        )
      );
      actual_scores := actual_scores || actual_s;
    end loop;

    all_state := private.elo_apply_game(
      all_state, game_parts::text[], actual_scores, winner_id::text, effective_k,
      game_rec.end_scores, game_rec.total_prestiges
    );

    -- Games arrive in date order, so a new quarter key closes the previous one.
    if game_rec.quarter_key is distinct from quarter_now then
      if quarter_now is not null then
        quarter_boards := quarter_boards || jsonb_build_array(private.elo_quarter_board(quarter_now, quarter_state));
      end if;
      quarter_now := game_rec.quarter_key;
      quarter_state := '{}'::jsonb;
    end if;

    quarter_state := private.elo_apply_game(
      quarter_state, game_parts::text[], actual_scores, winner_id::text, effective_k,
      game_rec.end_scores, game_rec.total_prestiges
    );
  end loop;

  if quarter_now is not null then
    quarter_boards := quarter_boards || jsonb_build_array(private.elo_quarter_board(quarter_now, quarter_state));
  end if;

  for part_rec in
    select
      p.id,
      coalesce(nullif(p.display_name, ''), p.player_name, 'Player') as dname,
      p.favorite_color,
      p.assigned_card_art_index,
      coalesce((psr.payload->'statsScreen'->'players'->'detail'->'stats'->>'totalScore')::numeric, 0) as tot_score,
      coalesce((psr.payload->'statsScreen'->'players'->'detail'->'stats'->>'totalPrestige')::numeric, 0) as tot_prestige,
      coalesce((psr.payload->'statsScreen'->'players'->'detail'->'stats'->>'avgPrestige')::numeric, 0) as avg_prestige
    from public.profiles as p
    left join public.personal_stats_rollups as psr on psr.profile_id = p.id
    where p.deleted_at is null
  loop
    pid     := part_rec.id::text;
    st      := coalesce(all_state->pid, '{}'::jsonb);
    g_count := coalesce((st->>'g')::int, 0);

    lrow := jsonb_build_object(
      'playerId',             part_rec.id,
      'name',                 part_rec.dname,
      'color',                part_rec.favorite_color,
      'assignedCardArtIndex', part_rec.assigned_card_art_index,
      'currentElo',           round(coalesce((st->>'r')::numeric, 0))::int,
      'peakElo',              round(coalesce((st->>'pk')::numeric, 0))::int,
      'gamesPlayed',          g_count,
      'wins',                 coalesce((st->>'w')::int, 0),
      'losses',               coalesce((st->>'l')::int, 0),
      'confidence',           round(least(g_count::numeric / conf_cap, 1.0), 4),
      'avgDelta',             round(coalesce((st->>'ds')::numeric, 0) / greatest(g_count, 1), 1),
      'bestDelta',            coalesce((st->>'bst')::int, 0),
      'worstDelta',           coalesce((st->>'wst')::int, 0),
      'recentForm',           right(coalesce(st->>'fm', ''), 6),
      'score',                part_rec.tot_score,
      'prestige',             part_rec.tot_prestige,
      'avgPrestige',          part_rec.avg_prestige,
      'efficiency',           part_rec.avg_prestige
    );
    leaderboard_rows := leaderboard_rows || jsonb_build_array(lrow);

    update public.personal_stats_rollups
    set
      payload = jsonb_set(
        payload,
        array['eloProfile'],
        lrow - 'playerId' - 'name' - 'color' - 'assignedCardArtIndex' - 'score' - 'prestige' - 'avgPrestige' - 'efficiency'
      ),
      updated_at = now()
    where profile_id = part_rec.id;
  end loop;

  insert into public.global_stats_rollups (key, payload, updated_at)
  values (
    'elo_leaderboard',
    jsonb_build_object(
      'generatedAt', now(),
      'startingElo', 0,
      'rows', leaderboard_rows,
      'quarters', quarter_boards
    ),
    now()
  )
  on conflict (key) do update
    set payload = excluded.payload, updated_at = excluded.updated_at;
end;
$$;
