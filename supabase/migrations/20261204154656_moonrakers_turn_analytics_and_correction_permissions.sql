-- Replace the turn calculations in the installed routines so their other
-- analytics, privileges and caller contracts are preserved.
do $migration$
declare
  definition text := pg_get_functiondef('private.refresh_all_elo_snapshots()'::regprocedure);
  turns_start int := strpos(definition, E'    with round_deltas as (\n');
  turns_end int := strpos(definition, E'    turn_standings as (\n');
  prestige_start int := strpos(definition, E'    running_prestige as (\n');
  prestige_end int := strpos(definition, E'    turn_leaders as (\n');
begin
  if turns_start = 0 or turns_end <= turns_start
    or prestige_start <= turns_end or prestige_end <= prestige_start then
    raise exception 'Unexpected ELO turn calculation';
  end if;

  definition := overlay(definition placing $prestige$    running_prestige as (
      select game_id, participant_id, round_index, prestige as running_prestige
      from running_totals
    ),
$prestige$ from prestige_start for prestige_end - prestige_start);

  definition := overlay(definition placing $turns$    with finished_rounds as (
      select gr.*, coalesce(gr.meta_type, 'main') = 'main' as playable,
        bool_or(gr.meta_type is not null) over (partition by gr.game_id) as structured_turns
      from public.game_rounds as gr
      join public.games as g on g.id = gr.game_id and g.status = 'finished'
    ),
    main_rounds as (
      select distinct game_id, round_index, structured_turns
      from finished_rounds
      where playable
    ),
    turn_records as (
      select gr.*,
        coalesce(linked.round_index, max(gr.round_index) filter (where gr.playable) over (
          partition by gr.game_id order by gr.round_index range unbounded preceding
        )) as turn_index
      from finished_rounds as gr
      left join main_rounds as linked
        on not gr.playable and linked.game_id = gr.game_id
       and linked.round_index = gr.linked_round_index
    ),
    turn_deltas as (
      select gr.game_id, gr.participant_id, gr.turn_index,
        case when gr.meta_type = 'prestigeLoss' then least(gr.prestige, 0)
          else gr.prestige end as mission_prestige,
        case when gr.meta_type is null then gr.objective_prestige
          else greatest(gr.objective_count, 0) end as objective_prestige,
        gr.contracts::numeric * 5 - gr.failures::numeric * 4
          + case when gr.structured_turns then coalesce(gr.head_to_head_score_bonus, 0) else 0 end
          + case when gr.playable then 3 * (
            select count(*)
            from jsonb_each_text(
              case when jsonb_typeof(gr.assist_recipients) = 'object'
                then gr.assist_recipients else '{}'::jsonb end
            ) as assists_given(key, points)
            where nullif(assists_given.points, '')::numeric > 0
          ) else 0 end as bonus
      from turn_records as gr
      where gr.turn_index is not null
      union all
      select gr.game_id, recipient.id, gr.turn_index,
        case when gr.structured_turns then greatest(nullif(assists_received.points, '')::numeric, 0)
          else coalesce(nullif(assists_received.points, '')::numeric, 0) end, 0, 0
      from turn_records as gr
      cross join lateral jsonb_each_text(
        case when jsonb_typeof(gr.assist_prestige_recipients) = 'object'
          then gr.assist_prestige_recipients else '{}'::jsonb end
      ) as assists_received(key, points)
      join public.game_participants as recipient
        on recipient.game_id = gr.game_id
       and (assists_received.key = recipient.profile_id::text
         or (gr.structured_turns and assists_received.key = recipient.id::text))
      where gr.playable
    ),
    turn_totals as (
      select game_id, participant_id, turn_index,
        sum(mission_prestige) as mission_prestige,
        sum(objective_prestige) as objective_prestige,
        sum(bonus) as bonus
      from turn_deltas
      group by game_id, participant_id, turn_index
    ),
    eligible_players as (
      select gp.game_id, gp.id, gp.total_prestige
      from public.game_participants as gp
      join public.games as g on g.id = gp.game_id and g.status = 'finished'
      where gp.profile_id is not null
    ),
    raw_totals as (
      select gp.game_id, gp.id as participant_id, turns.round_index, turns.structured_turns,
        coalesce(tt.objective_prestige, 0) as turn_objectives,
        sum(coalesce(tt.mission_prestige, 0) + coalesce(tt.objective_prestige, 0))
          over progress as raw_prestige,
        sum(coalesce(tt.bonus, 0)) over progress as running_bonus
      from eligible_players as gp
      join main_rounds as turns on turns.game_id = gp.game_id
      left join turn_totals as tt on tt.game_id = gp.game_id and tt.participant_id = gp.id
        and tt.turn_index = turns.round_index
      window progress as (partition by gp.game_id, gp.id
        order by turns.round_index rows unbounded preceding)
    ),
    floored_totals as (
      select game_id, participant_id, round_index, running_bonus, structured_turns, raw_prestige,
        -- Preserve objectives awarded after the mission and absorb the deepest
        -- pre-objective deficit so later gains start at the floor.
        case when structured_turns then
          raw_prestige - least(0, min(raw_prestige - turn_objectives) over (
            partition by game_id, participant_id order by round_index rows unbounded preceding
          ))
        else greatest(raw_prestige, 0) end as prestige
      from raw_totals
    ),
    participant_prestige as (
      select distinct on (game_id, participant_id)
        game_id, participant_id,
        -- Untagged archives keep their original trust and rating calculation.
        case when structured_turns then prestige else raw_prestige end as prestige
      from floored_totals
      order by game_id, participant_id, round_index desc
    ),
    game_trust as (
      select gp.game_id
      from eligible_players as gp
      left join participant_prestige as pp on pp.game_id = gp.game_id and pp.participant_id = gp.id
      group by gp.game_id
      having sum(abs(coalesce(gp.total_prestige, 0) - coalesce(pp.prestige, 0))) < 0.5
    ),
    running_totals as (
      select ft.*, ft.prestige + ft.running_bonus as running_score
      from floored_totals as ft
      join game_trust as gt on gt.game_id = ft.game_id
    ),
$turns$ from turns_start for turns_end - turns_start);

  execute definition;
end;
$migration$;

do $migration$
declare
  definition text := pg_get_functiondef('public.get_insights_screen(uuid)'::regprocedure);
  macro_start int := strpos(definition, E'    with round_one_leaders as (\n');
  macro_end int := strpos(definition, E'    player_samples as (\n');
  network_start int := strpos(definition, E'    base_turn_counts as (\n');
  network_end int := strpos(definition, E'    player_game_samples as (\n');
begin
  if macro_start = 0 or macro_end <= macro_start
    or network_start <= macro_end or network_end <= network_start then
    raise exception 'Unexpected insights turn calculations';
  end if;

  definition := overlay(definition placing $network$    playable_rounds as (
      select gr.*, dense_rank() over (partition by gr.game_id order by gr.round_index) as turn_number
      from public.game_rounds as gr
      where gr.game_id = any(target_game_ids) and coalesce(gr.meta_type, 'main') = 'main'
    ),
    base_turn_counts as (
      select gr.game_id, gp.profile_id,
        count(*) filter (
          where gr.contracts = 0 and gr.failures = 0
            and gr.objective_count = 0 and gr.objective_prestige = 0
            and not exists (
              select 1
              from public.game_rounds as placement
              where placement.game_id = gr.game_id and placement.linked_round_index = gr.round_index
                and placement.meta_type in ('headToHeadFirstPlace', 'headToHeadSecondPlace')
            )
        )::numeric as base_turns,
        count(*)::numeric as total_turns
      from playable_rounds as gr
      join public.game_participants as gp on gp.id = gr.participant_id
      where gp.profile_id is not null
      group by gr.game_id, gp.profile_id
    ),
    early_round_leaders as (
      select gr.game_id, gp.profile_id,
        case when gr.prestige = max(gr.prestige) over (partition by gr.game_id)
          and gr.prestige > 0 then 1 else 0 end as early_lead
      from playable_rounds as gr
      join public.game_participants as gp on gp.id = gr.participant_id
      where gr.turn_number = 1 and gp.profile_id is not null
    ),
    late_round_checkpoint as (
      select game_id, ceil(max(turn_number) * 0.75) as turn_number
      from playable_rounds
      group by game_id
    ),
    late_round_leaders as (
      select gr.game_id, gp.profile_id,
        case when gr.prestige = max(gr.prestige) over (partition by gr.game_id)
          and gr.prestige > 0 then 1 else 0 end as late_lead
      from playable_rounds as gr
      join public.game_participants as gp on gp.id = gr.participant_id
      join late_round_checkpoint as checkpoint
        on checkpoint.game_id = gr.game_id and checkpoint.turn_number = gr.turn_number
      where gp.profile_id is not null
    ),
$network$ from network_start for network_end - network_start);

  definition := overlay(definition placing $macro$    with first_playable_rounds as (
      select game_id, min(round_index) as round_index
      from public.game_rounds
      where game_id = any(target_game_ids) and coalesce(meta_type, 'main') = 'main'
      group by game_id
    ),
    round_one_leaders as (
      select gr.game_id, gp.profile_id,
        case when gr.prestige = max(gr.prestige) over (partition by gr.game_id)
          and gr.prestige > 0 then 1 else 0 end as early_lead
      from first_playable_rounds as first_turn
      join public.game_rounds as gr using (game_id, round_index)
      join public.game_participants as gp on gp.id = gr.participant_id
      where coalesce(gr.meta_type, 'main') = 'main' and gp.profile_id is not null
    ),
$macro$ from macro_start for macro_end - macro_start);

  execute definition;
end;
$migration$;

do $migration$
declare
  definition text := pg_get_functiondef('private.admin_refresh_analytics(uuid)'::regprocedure);
  aggregate_start int := strpos(definition, E'  -- Consolidated round query:');
  aggregate_end int := strpos(definition, E'  prestige_sources := jsonb_build_object(');
  halftime_start int := strpos(definition, E'  -- Halftime profile\n');
  halftime_end int := strpos(definition, E'  halftime_profile := jsonb_build_object(');
begin
  if aggregate_start = 0 or aggregate_end <= aggregate_start
    or halftime_start <= aggregate_end or halftime_end <= halftime_start then
    raise exception 'Unexpected analytics rollup turn calculations';
  end if;

  definition := overlay(definition placing ''
    from halftime_start for halftime_end - halftime_start);

  definition := overlay(definition placing $stats$  with profile_games as (
    select gp.game_id, gp.id as participant_id, gp.is_winner
    from public.game_participants as gp
    join public.games as g on g.id = gp.game_id and g.status = 'finished'
    where gp.profile_id = target_profile_id
  ),
  playable_turns as (
    select gr.game_id, gr.participant_id, gr.prestige, gr.contracts, gr.failures,
      dense_rank() over (partition by gr.game_id order by gr.round_index) as turn_number
    from public.game_rounds as gr
    join profile_games as pg on pg.game_id = gr.game_id
    where coalesce(gr.meta_type, 'main') = 'main'
  ),
  game_turns as (
    select turns.*,
      turn_number <= max(turn_number) over (partition by game_id) / 2 as first_half
    from playable_turns as turns
  ),
  opponent_halftimes as (
    select gp.game_id, max(coalesce(scores.first_half_prestige, 0)) as max_prestige
    from profile_games as pg
    join public.game_participants as gp
      on gp.game_id = pg.game_id and gp.id <> pg.participant_id and gp.profile_id is not null
    left join (
      select participant_id, sum(prestige) filter (where first_half) as first_half_prestige
      from game_turns
      group by participant_id
    ) as scores on scores.participant_id = gp.id
    group by gp.game_id
  ),
  per_game as (
    select
      pg.is_winner as is_win,
      coalesce(sum(turns.prestige) filter (where turns.first_half), 0) as fp,
      coalesce(sum(turns.prestige) filter (where not turns.first_half), 0) as sp,
      sum(turns.prestige) filter (where turns.turn_number <= 7) as ep,
      count(*) filter (where turns.turn_number <= 7) as er,
      sum(turns.contracts) filter (where turns.turn_number <= 7) as ec,
      sum(turns.failures) filter (where turns.turn_number <= 7) as ef,
      sum(turns.prestige) filter (where turns.turn_number between 8 and 15) as mp,
      count(*) filter (where turns.turn_number between 8 and 15) as mr,
      sum(turns.contracts) filter (where turns.turn_number between 8 and 15) as mc,
      sum(turns.failures) filter (where turns.turn_number between 8 and 15) as mf,
      sum(turns.prestige) filter (where turns.turn_number >= 16) as lp,
      count(*) filter (where turns.turn_number >= 16) as lr,
      sum(turns.contracts) filter (where turns.turn_number >= 16) as lc,
      sum(turns.failures) filter (where turns.turn_number >= 16) as lf,
      count(*) filter (where turns.prestige = 0) as zero_r,
      max(turns.prestige) as peak_r,
      coalesce(opponent.max_prestige, 0) as other_half
    from profile_games as pg
    join game_turns as turns on turns.participant_id = pg.participant_id
    left join opponent_halftimes as opponent on opponent.game_id = pg.game_id
    group by pg.participant_id, pg.is_winner, opponent.max_prestige
  )
  select
    coalesce(round(avg(fp), 1), 0),
    coalesce(round(avg(sp), 1), 0),
    coalesce(round(avg(sp - fp), 1), 0),
    coalesce(round(avg(fp) filter (where is_win), 1), 0),
    coalesce(round(avg(fp) filter (where not is_win), 1), 0),
    coalesce(round(sum(ep)::numeric / nullif(sum(er), 0), 2), 0),
    coalesce(round(sum(mp)::numeric / nullif(sum(mr), 0), 2), 0),
    coalesce(round(sum(lp)::numeric / nullif(sum(lr), 0), 2), 0),
    coalesce(round(sum(ec)::numeric / nullif(sum(er), 0), 2), 0),
    coalesce(round(sum(mc)::numeric / nullif(sum(mr), 0), 2), 0),
    coalesce(round(sum(lc)::numeric / nullif(sum(lr), 0), 2), 0),
    coalesce(round(sum(ef)::numeric / nullif(sum(er), 0), 2), 0),
    coalesce(round(sum(mf)::numeric / nullif(sum(mr), 0), 2), 0),
    coalesce(round(sum(lf)::numeric / nullif(sum(lr), 0), 2), 0),
    coalesce(round(avg(zero_r::numeric / nullif(er + mr + lr, 0) * 100.0), 1), 0),
    coalesce(round(avg(zero_r::numeric / nullif(er + mr + lr, 0) * 100.0) filter (where is_win), 1), 0),
    coalesce(max(peak_r), 0),
    count(*)::int,
    count(*) filter (where fp >= other_half)::int,
    count(*) filter (where fp >= other_half and is_win)::int,
    count(*) filter (where fp < other_half and is_win)::int
  into
    pace_avg_first_half, pace_avg_second_half, pace_avg_late_delta,
    pace_avg_first_half_win, pace_avg_first_half_lose,
    rps_prestige_early, rps_prestige_mid, rps_prestige_late,
    rps_contracts_early, rps_contracts_mid, rps_contracts_late,
    rps_failures_early, rps_failures_mid, rps_failures_late,
    consistency_zero_pct, consistency_zero_pct_win, consistency_best_round,
    ht_total, ht_lead_count, ht_lead_win_count, ht_trail_win_count
  from per_game;

$stats$ from aggregate_start for aggregate_end - aggregate_start);

  execute definition;
end;
$migration$;

-- The revision-checked RPC still calls this implementation as its owner.
revoke execute on function public.correct_completed_game(uuid, jsonb)
  from public, anon, authenticated;
