-- Keep the deployed chart contract and its invoker permissions. Both versions
-- of the RPC finalize the same replay payload immediately before returning it.
do $migration$
declare
  definition text := pg_get_functiondef(
    'public.get_chart_dataset(text,uuid,uuid,uuid,uuid[],uuid,text,text,text,uuid)'::regprocedure
  );
  return_pattern text := 'return[[:space:]]+jsonb_build_object[(][[:space:]]*''chartKey'',[[:space:]]*normalized_chart_key,';
  replay_logic text := $replay$
  if normalized_chart_key = 'replay_chart' then
    with selected_replay_game as (
      select g.id, g.winner_profile_id, g.created_at, g.group_name_snapshot
      from public.games as g
      where g.id = coalesce(selected_game_id, case
        when effective_data->>'selectedGameId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then (effective_data->>'selectedGameId')::uuid
      end)
        and g.status = 'finished'
        and (
          g.host_profile_id = (select auth.uid())
          or exists (
            select 1 from public.game_participants as viewer
            where viewer.game_id = g.id and viewer.profile_id = (select auth.uid())
          )
        )
        and exists (
          select 1 from public.game_rounds as tagged
          where tagged.game_id = g.id and tagged.meta_type is not null
        )
    ),
    replay_players as (
      select
        gp.id as participant_id,
        coalesce(gp.profile_id, gp.id)::text as player_id,
        coalesce(nullif(p.display_name, ''), nullif(gp.display_name_snapshot, ''),
          gp.player_name_snapshot, 'Player') as player_name,
        gp.color_snapshot as color,
        gp.start_order
      from selected_replay_game as g
      join public.game_participants as gp on gp.game_id = g.id
      left join public.profiles as p on p.id = gp.profile_id
    ),
    recorded_rounds as (
      select gr.*, p.start_order, coalesce(gr.meta_type, 'main') = 'main' as playable
      from selected_replay_game as g
      join public.game_rounds as gr on gr.game_id = g.id
      join replay_players as p on p.participant_id = gr.participant_id
    ),
    numbered_turns as (
      select id, round_index, row_number() over (order by round_index, start_order, id) as step
      from recorded_rounds
      where playable
    ),
    turn_rows as (
      select r.*, coalesce(main.step, linked.step) as replay_step
      from recorded_rounds as r
      left join numbered_turns as main on main.id = r.id
      left join lateral (
        select t.step
        from numbered_turns as t
        where t.round_index = r.linked_round_index or t.round_index <= r.round_index
        order by (t.round_index = r.linked_round_index) desc nulls last, t.step desc
        limit 1
      ) as linked on not r.playable
    ),
    turn_activity as (
      select participant_id, replay_step,
        sum(case when meta_type = 'prestigeLoss' then 0 else prestige end) as direct,
        sum(case when meta_type = 'prestigeLoss' then greatest(-prestige, 0) else 0 end) as loss,
        sum(greatest(objective_count, 0)) as objectives,
        sum(greatest(least(contracts, 1), 0)) as contracts,
        sum(greatest(least(failures, 1), 0)) as failures,
        count(*) filter (where playable) as turns,
        sum(head_to_head_score_bonus) as head_to_head,
        sum(case when playable then (
          select count(*) from jsonb_each(
            case when jsonb_typeof(r.assist_recipients) = 'object' then r.assist_recipients else '{}'::jsonb end
          ) as a
          where case when jsonb_typeof(a.value) = 'number' then a.value::numeric > 0 else false end
        ) else 0 end) as assists
      from turn_rows as r
      group by participant_id, replay_step
    ),
    turn_assists as (
      select p.participant_id, r.replay_step,
        sum(case when jsonb_typeof(a.value) = 'number' then greatest(a.value::numeric, 0) else 0 end) as received
      from turn_rows as r
      cross join lateral jsonb_each(
        case when jsonb_typeof(r.assist_prestige_recipients) = 'object'
          then r.assist_prestige_recipients else '{}'::jsonb end
      ) as a
      join replay_players as p on a.key in (p.player_id, p.participant_id::text)
      where r.playable
      group by p.participant_id, r.replay_step
    ),
    running_totals as (
      select p.*, t.step,
        sum(coalesce(a.direct, 0)) over progress as direct,
        sum(coalesce(a.loss, 0)) over progress as loss,
        sum(coalesce(a.objectives, 0)) over progress as objectives,
        sum(coalesce(s.received, 0)) over progress as received,
        sum(coalesce(a.turns, 0)) over progress as turns,
        sum(coalesce(a.contracts, 0)) over progress as contracts,
        sum(coalesce(a.failures, 0)) over progress as failures,
        sum(coalesce(a.assists, 0)) over progress as assists,
        sum(coalesce(a.head_to_head, 0)) over progress as head_to_head,
        coalesce(a.objectives, 0) as turn_objectives
      from numbered_turns as t
      cross join replay_players as p
      left join turn_activity as a on a.replay_step = t.step and a.participant_id = p.participant_id
      left join turn_assists as s on s.replay_step = t.step and s.participant_id = p.participant_id
      window progress as (partition by p.participant_id order by t.step rows unbounded preceding)
    ),
    floored_totals as (
      select r.*,
        -- The deepest deficit immediately before objectives is the total
        -- amount absorbed by the floor through this turn.
        direct + received + objectives - loss
          - least(0, min(direct + received + objectives - loss - turn_objectives) over (
            partition by participant_id order by step rows unbounded preceding
          )) as prestige
      from running_totals as r
    ),
    turn_snapshots as (
      select step, jsonb_object_agg(player_id, jsonb_build_object(
        'playerId', player_id, 'playerName', player_name, 'label', player_name, 'color', color,
        'score', prestige + contracts * 5 + assists * 3 - failures * 4 + head_to_head,
        'prestige', prestige, 'totalPrestige', prestige, 'netPrestige', prestige,
        'directPrestige', direct, 'assistPrestigeReceived', received, 'objectivePrestige', objectives,
        'prestigeLost', loss, 'contracts', contracts, 'failures', failures, 'assists', assists, 'turns', turns,
        'efficiency', coalesce((prestige + contracts * 5 + assists * 3 - failures * 4 + head_to_head) / nullif(turns, 0), 0),
        'assistEfficiency', coalesce(received / nullif(turns, 0), 0),
        'directEfficiency', coalesce(direct / nullif(turns, 0), 0),
        'contractSuccessRate', coalesce(100 * contracts / nullif(contracts + failures, 0), 0),
        'supportBalance', received - direct
      )) as snapshot
      from floored_totals
      group by step
    ),
    replay_payload as (
      select g.id, count(t.step) as step_count,
        coalesce(jsonb_agg(jsonb_build_object(
          'round', t.step, 'gameIndex', t.step, 'label', concat('Round ', t.step),
          'snapshot', t.snapshot, 'winnerId', g.winner_profile_id
        ) order by t.step) filter (where t.step is not null), '[]'::jsonb) as replay
      from selected_replay_game as g
      left join turn_snapshots as t on true
      group by g.id
    ),
    replay_roster as (
      select coalesce(jsonb_agg(
        jsonb_build_object('id', player_id, 'name', player_name, 'color', color)
        order by start_order, player_id), '[]'::jsonb) as players
      from replay_players
    ),
    replay_source_game as (
      select jsonb_build_object(
        'id', g.id, 'createdAt', (extract(epoch from g.created_at) * 1000)::bigint,
        'winnerId', g.winner_profile_id, 'groupName', g.group_name_snapshot,
        'players', roster.players,
        'rounds', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', round_row.id, 'playerId', player.player_id, 'metaType', round_row.meta_type,
            'prestige', round_row.prestige, 'contracts', round_row.contracts, 'failures', round_row.failures,
            'assistRecipients', round_row.assist_recipients,
            'assistPrestigeRecipients', round_row.assist_prestige_recipients,
            'objectiveCount', round_row.objective_count, 'objectivePrestige', round_row.objective_prestige,
            'headToHeadScoreBonus', round_row.head_to_head_score_bonus,
            'createdAt', (extract(epoch from round_row.created_at) * 1000)::bigint,
            'linkedTurnId', (select turn.id from numbered_turns as turn
              where turn.round_index = round_row.linked_round_index order by turn.step limit 1)
          ) order by round_row.round_index, round_row.start_order, round_row.id), '[]'::jsonb)
          from recorded_rounds as round_row
          join replay_players as player on player.participant_id = round_row.participant_id
        )
      ) as game
      from selected_replay_game as g cross join replay_roster as roster
    )
    select coalesce((
      select effective_data || jsonb_build_object(
        'replay', rp.replay,
        'players', roster.players,
        'sourceGames', (
          select coalesce(jsonb_agg(
            case when history.game->>'id' = rp.id::text then history.game || selected_source.game
              else history.game end order by history.position), '[]'::jsonb)
            || case when bool_or(history.game->>'id' = rp.id::text) then '[]'::jsonb
                    else jsonb_build_array(selected_source.game) end
          from jsonb_array_elements(case when jsonb_typeof(effective_data->'sourceGames') = 'array'
            then effective_data->'sourceGames' else '[]'::jsonb end)
            with ordinality as history(game, position)
        ),
        'selectedGameId', rp.id,
        'meta', coalesce(effective_data->'meta', '{}'::jsonb) || jsonb_build_object(
          'selectedGameId', rp.id, 'hasData', rp.step_count > 0,
          'pointCount', rp.step_count, 'gameCount', rp.step_count
        )
      )
      from replay_payload as rp cross join replay_roster as roster
      cross join replay_source_game as selected_source
    ), effective_data),
    case when exists (select 1 from replay_payload where step_count > 0) then
      (case when jsonb_typeof(effective_chart) = 'object' then effective_chart else '{}'::jsonb end)
        || jsonb_build_object('title', 'Replay Chart', 'subtitle', 'Round-by-round results.')
      else effective_chart
    end into effective_data, effective_chart;
  end if;

  $replay$;
begin
  if strpos(definition, 'with selected_replay_game as (') > 0 then
    return;
  end if;

  if (select count(*) from regexp_matches(definition, return_pattern, 'g')) <> 1 then
    raise exception 'get_chart_dataset replay insertion point did not match the installed function';
  end if;

  execute regexp_replace(definition, return_pattern, replay_logic || E'\\&');
end
$migration$;
