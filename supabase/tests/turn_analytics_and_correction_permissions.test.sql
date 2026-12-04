-- Run with psql -v ON_ERROR_STOP=1 against a disposable migrated database.
begin;

create function pg_temp.assert_turn_analytics(condition boolean, detail text)
returns void language plpgsql as $$
begin
  if condition is distinct from true then
    raise exception '%', detail;
  end if;
end;
$$;

select set_config('app.skip_rollup_trigger', 'true', true);
insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-000000000011', 'turn-host@example.invalid'),
  ('10000000-0000-4000-8000-000000000012', 'turn-guest@example.invalid');
insert into public.profiles (id, player_name, display_name) values
  ('10000000-0000-4000-8000-000000000011', 'TurnHost', 'TurnHost'),
  ('10000000-0000-4000-8000-000000000012', 'TurnGuest', 'TurnGuest');

insert into public.games (id, host_profile_id, winner_profile_id, created_at, finished_at)
values
  ('20000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000011', '2026-12-01', '2026-12-01'),
  ('20000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000012', '2026-12-02', '2026-12-02');

insert into public.game_participants (
  id, game_id, profile_id, player_name_snapshot, start_order, is_winner,
  total_prestige, direct_prestige, objective_prestige, score, contracts, failures
) values
  ('30000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000011', 'TurnHost', 0, true, 8, 11, 1, 14, 2, 1),
  ('30000000-0000-4000-8000-000000000012', '20000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000012', 'TurnGuest', 1, false, 4, 4, 0, 9, 1, 0),
  ('30000000-0000-4000-8000-000000000013', '20000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000011', 'TurnHost', 0, false, 5, 4, 1, 15, 2, 0),
  ('30000000-0000-4000-8000-000000000014', '20000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000012', 'TurnGuest', 1, true, 11, 11, 0, 21, 2, 0);

insert into public.game_rounds (
  game_id, participant_id, round_index, meta_type, linked_round_index,
  prestige, objective_count, objective_prestige, contracts, failures
) values
  -- The loss marker is stored after a later gain but applies to the third turn.
  ('20000000-0000-4000-8000-000000000011', '30000000-0000-4000-8000-000000000011', 0, 'main', null, 3, 0, 0, 1, 0),
  ('20000000-0000-4000-8000-000000000011', '30000000-0000-4000-8000-000000000012', 1, 'main', null, 4, 0, 0, 1, 0),
  ('20000000-0000-4000-8000-000000000011', '30000000-0000-4000-8000-000000000011', 2, 'main', null, 1, 0, 0, 0, 1),
  ('20000000-0000-4000-8000-000000000011', '30000000-0000-4000-8000-000000000011', 3, 'bonusObjective', 2, 0, 1, 1, 0, 0),
  ('20000000-0000-4000-8000-000000000011', '30000000-0000-4000-8000-000000000012', 4, 'main', null, 0, 0, 0, 0, 0),
  ('20000000-0000-4000-8000-000000000011', '30000000-0000-4000-8000-000000000011', 5, 'main', null, 7, 0, 0, 1, 0),
  ('20000000-0000-4000-8000-000000000011', '30000000-0000-4000-8000-000000000011', 6, 'prestigeLoss', 2, -6, 0, 0, 0, 0),
  -- Older rows may be untagged, have sparse indices and store objective prestige only.
  ('20000000-0000-4000-8000-000000000012', '30000000-0000-4000-8000-000000000013', 0, null, null, -1, 0, 0, 1, 0),
  ('20000000-0000-4000-8000-000000000012', '30000000-0000-4000-8000-000000000014', 1, null, null, 4, 0, 0, 1, 0),
  ('20000000-0000-4000-8000-000000000012', '30000000-0000-4000-8000-000000000013', 2, null, null, 5, 0, 1, 1, 0),
  ('20000000-0000-4000-8000-000000000012', '30000000-0000-4000-8000-000000000014', 8, null, null, 7, 0, 0, 1, 0);

select private.admin_refresh_analytics('10000000-0000-4000-8000-000000000011');
select pg_temp.assert_turn_analytics(
  (payload #>> '{statsScreen,roundPhaseStats,early,avgPrestigePerRound}')::numeric = 3
  and (payload #>> '{statsScreen,roundPhaseStats,early,avgContractsPerRound}')::numeric = 0.8
  and (payload #>> '{statsScreen,consistencyProfile,zeroRoundPct}')::numeric = 0
  and (payload #>> '{statsScreen,paceProfile,avgFirstHalf}')::numeric = 1
  and (payload #>> '{statsScreen,paceProfile,avgSecondHalf}')::numeric = 6.5
  and (payload #>> '{statsScreen,overview,halftimeProfile,leadCount}')::int = 0,
  'phase rates, consistency and halftime must use played main turns')
from public.personal_stats_rollups where profile_id = '10000000-0000-4000-8000-000000000011';

select pg_temp.assert_turn_analytics(
  not has_function_privilege('authenticated', 'public.correct_completed_game(uuid,jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.correct_completed_game(uuid,jsonb)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.correct_completed_game_v2(uuid,jsonb,timestamptz)', 'EXECUTE'),
  'signed-in callers must use the revision-checked correction route');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000011', true);
do $test$
declare
  insights jsonb := public.get_insights_screen();
  cards jsonb := insights #> '{correlations,personal}';
begin
  perform pg_temp.assert_turn_analytics(
    (select card->'value' = 'null'::jsonb from jsonb_array_elements(cards) as card where card->>'key' = 'baseRate'),
    'loss and objective side rows must not turn two zero base rates into a correlation');
  perform pg_temp.assert_turn_analytics(
    (select (card->>'value')::numeric = -1 from jsonb_array_elements(cards) as card where card->>'key' = 'lateLeadConversion'),
    'the late-game checkpoint must use actual turns, including untagged historical turns');
end;
$test$;
reset role;

select private.refresh_all_elo_snapshots();
create temporary table rated_turn_history on commit drop as
select row->>'playerId' as player_id, row->'currentElo' as rating, row->'avgDelta' as average_delta
from public.global_stats_rollups as rollup, jsonb_array_elements(rollup.payload->'rows') as row
where rollup.key = 'elo_leaderboard'
  and row->>'playerId' in ('10000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000012');

-- Express the same on-turn prestige sequence with an already absorbed loss.
-- The winning player's prestige progresses 3, 3, 1, 1, 8 in both encodings.
delete from public.game_rounds
where game_id = '20000000-0000-4000-8000-000000000011' and meta_type in ('prestigeLoss', 'bonusObjective');
update public.game_rounds
set prestige = -3, objective_count = 1, objective_prestige = 1
where game_id = '20000000-0000-4000-8000-000000000011' and round_index = 2;
select private.refresh_all_elo_snapshots();
select pg_temp.assert_turn_analytics(
  count(*) = 2 and bool_and(rating = row->'currentElo' and average_delta = row->'avgDelta'),
  'ELO must use the floored turn history with no loss debt or phantom turns')
from public.global_stats_rollups as rollup
cross join lateral jsonb_array_elements(rollup.payload->'rows') as row
join rated_turn_history as before on before.player_id = row->>'playerId'
where rollup.key = 'elo_leaderboard';

set local role authenticated;
do $test$
declare
  game_id constant uuid := '20000000-0000-4000-8000-000000000012';
  correction jsonb;
begin
  select jsonb_build_object(
    'host_profile_id', g.host_profile_id,
    'winner_profile_id', g.winner_profile_id,
    'participants', (
      select jsonb_agg(to_jsonb(gp)) from public.game_participants as gp where gp.game_id = g.id
    ),
    'rounds', (
      select jsonb_agg(to_jsonb(gr) || jsonb_build_object('participant_id', gp.profile_id))
      from public.game_rounds as gr join public.game_participants as gp on gp.id = gr.participant_id
      where gr.game_id = g.id
    )
  ) into correction from public.games as g where g.id = game_id;

  perform pg_temp.assert_turn_analytics(
    public.correct_completed_game_v2(game_id, correction, null) = game_id,
    'a host with the current revision must still be able to correct a game');

  begin
    perform public.correct_completed_game_v2(game_id, correction, null);
    raise exception 'the correction route accepted a stale revision';
  exception when raise_exception then
    if sqlerrm not like 'This game was corrected elsewhere.%' then raise; end if;
  end;
end;
$test$;
reset role;

rollback;
