-- Run with psql -v ON_ERROR_STOP=1 against a disposable migrated database.
-- The replay snapshot from get_chart_dataset publishes Direct Efficiency per
-- contract and Assist Efficiency per assist (migration 20261210084301), as
-- engine/gameEngine.ts getDirectEfficiency / getAssistEfficiency define them.
begin;

create function pg_temp.assert_replay_efficiency(condition boolean, detail text)
returns void language plpgsql as $$
begin
  if condition is distinct from true then
    raise exception '%', detail;
  end if;
end;
$$;

select set_config('app.skip_rollup_trigger', 'true', true);
insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-000000000021', 'replay-host@example.invalid'),
  ('10000000-0000-4000-8000-000000000022', 'replay-guest@example.invalid');
insert into public.profiles (id, player_name, display_name) values
  ('10000000-0000-4000-8000-000000000021', 'ReplayHost', 'ReplayHost'),
  ('10000000-0000-4000-8000-000000000022', 'ReplayGuest', 'ReplayGuest');

insert into public.games (id, host_profile_id, winner_profile_id, status, created_at, finished_at)
values ('20000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000021',
        '10000000-0000-4000-8000-000000000021', 'finished', '2026-12-09', '2026-12-09');

-- The third seat has no account, so the replay keys it by its participant id.
insert into public.game_participants (id, game_id, profile_id, player_name_snapshot, start_order) values
  ('30000000-0000-4000-8000-000000000021', '20000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000021', 'ReplayHost', 0),
  ('30000000-0000-4000-8000-000000000022', '20000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000022', 'ReplayGuest', 1),
  ('30000000-0000-4000-8000-000000000023', '20000000-0000-4000-8000-000000000021', null, 'ReplaySeat', 2);

insert into public.game_rounds (
  game_id, participant_id, round_index, meta_type, prestige, contracts, failures,
  assist_recipients, assist_prestige_recipients
) values
  ('20000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000021', 0, 'main', 6, 1, 0,
   '{"10000000-0000-4000-8000-000000000022": 1}', '{"10000000-0000-4000-8000-000000000022": 3}'),
  ('20000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000022', 1, 'main', 3, 1, 0,
   '{"10000000-0000-4000-8000-000000000021": 1}', '{"10000000-0000-4000-8000-000000000021": 5}'),
  ('20000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000023', 2, 'main', 2, 0, 0, '{}', '{}'),
  ('20000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000021', 3, 'main', 5, 1, 0, '{}', '{}'),
  ('20000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000022', 4, 'main', 0, 0, 1, '{}', '{}'),
  ('20000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000023', 5, 'main', 0, 0, 1, '{}', '{}'),
  ('20000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000021', 6, 'main', 0, 0, 0,
   '{"30000000-0000-4000-8000-000000000023": 1}', '{"30000000-0000-4000-8000-000000000023": 3}'),
  ('20000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000022', 7, 'main', 5, 1, 0, '{}', '{}'),
  ('20000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000023', 8, 'main', 0, 0, 0, '{}', '{}');

-- Final totals after nine turns (three each):
--   host:  direct 11, 2 contracts, 2 assists, 5 received
--   guest: direct 8,  2 contracts, 1 assist,  3 received
--   seat:  direct 2,  0 contracts, 0 assists, 3 received
-- Per turn these would be 11/3, 5/3, 8/3, 1, 2/3 and 1; integer division
-- would turn 5.5 and 2.5 into 5 and 2.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000021', true);
do $test$
declare
  replay jsonb := public.get_chart_dataset(
    'replay_chart', selected_game_id => '20000000-0000-4000-8000-000000000021'
  ) #> '{data,replay}';
  final_snapshot jsonb := replay -> (jsonb_array_length(replay) - 1) -> 'snapshot';
  host jsonb := final_snapshot -> '10000000-0000-4000-8000-000000000021';
  guest jsonb := final_snapshot -> '10000000-0000-4000-8000-000000000022';
  seat jsonb := final_snapshot -> '30000000-0000-4000-8000-000000000023';
begin
  perform pg_temp.assert_replay_efficiency(jsonb_array_length(replay) = 9,
    format('expected nine replay steps, got %s', jsonb_array_length(replay)));

  perform pg_temp.assert_replay_efficiency(
    (host->>'directEfficiency')::numeric = 5.5 and (guest->>'directEfficiency')::numeric = 4,
    format('direct efficiency must be direct prestige per contract: host %s, guest %s',
      host->>'directEfficiency', guest->>'directEfficiency'));
  perform pg_temp.assert_replay_efficiency(
    (host->>'assistEfficiency')::numeric = 2.5 and (guest->>'assistEfficiency')::numeric = 3,
    format('assist efficiency must be assist prestige received per assist: host %s, guest %s',
      host->>'assistEfficiency', guest->>'assistEfficiency'));
  perform pg_temp.assert_replay_efficiency(
    (seat->>'directEfficiency')::numeric = 0 and (seat->>'assistEfficiency')::numeric = 0,
    format('with no contracts or assists both efficiencies must be 0: direct %s, assist %s',
      seat->>'directEfficiency', seat->>'assistEfficiency'));

  -- Kept as 20261204141330 defined them: net prestige is total prestige and
  -- support balance is assist prestige received minus direct prestige.
  perform pg_temp.assert_replay_efficiency(
    (host->>'netPrestige')::numeric = 16 and (host->>'supportBalance')::numeric = -6
      and (seat->>'netPrestige')::numeric = 5 and (seat->>'supportBalance')::numeric = 1,
    format('net prestige and support balance must keep their definitions: host %s/%s, seat %s/%s',
      host->>'netPrestige', host->>'supportBalance', seat->>'netPrestige', seat->>'supportBalance'));
end;
$test$;
reset role;

rollback;
