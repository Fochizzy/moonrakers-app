-- Checks the test helpers themselves, so a failure elsewhere is not a
-- harness problem.
do $$
declare
  v_alpha uuid := tests.create_player('HarnessAlpha');
  v_bravo uuid := tests.create_player('HarnessBravo');
  v_group uuid;
  v_game uuid;
begin
  v_group := tests.create_group(v_alpha, 'Harness Table', array[v_bravo]);
  v_game := tests.seed_finished_game(v_alpha, array[v_alpha, v_bravo], array[12, 9], v_group);

  perform tests.assert_count(format('select 1 from public.game_participants where game_id = %L', v_game), 2,
    'seeded game has both participants');
  perform tests.assert_count(format('select 1 from public.game_rounds where game_id = %L', v_game), 6,
    'seeded game has three turns per player');
  perform tests.assert_eq(
    (select winner_profile_id from public.games where id = v_game), v_alpha, 'highest prestige wins');
  perform tests.assert_eq(
    (select sum(prestige) from public.game_rounds r join public.game_participants p on p.id = r.participant_id
      where p.profile_id = v_bravo and r.game_id = v_game), 9::numeric, 'turn prestige sums to the final value');

  perform tests.as_user(v_bravo);
  perform tests.assert_eq(auth.uid(), v_bravo, 'as_user sets auth.uid()');
  perform tests.assert_eq(current_user::text, 'authenticated', 'as_user switches to the authenticated role');

  perform tests.as_anon();
  perform tests.assert_eq(auth.uid(), null::uuid, 'anon has no auth.uid()');
  perform tests.assert_eq(current_user::text, 'anon', 'as_anon switches to the anon role');
  perform tests.assert_raises('select public.get_stats_screen()', 'anon cannot call analytics RPCs', '42501');

  perform tests.as_postgres();
  perform tests.assert_eq(current_user::text, 'postgres', 'as_postgres returns to the superuser');
  perform tests.assert_raises('select 1/0', 'assert_raises sees errors', '22012');
  perform tests.assert_ok('select 1', 'assert_ok accepts a statement that succeeds');
end
$$;
