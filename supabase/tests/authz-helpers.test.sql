-- authz.* encodes who may see what (docs/access-model.md).
do $$
declare
  v_alpha uuid := tests.create_player('AuthzAlpha');
  v_bravo uuid := tests.create_player('AuthzBravo');   -- shares a group with alpha
  v_charlie uuid := tests.create_player('AuthzCharlie'); -- played one game with alpha, no group
  v_delta uuid := tests.create_player('AuthzDelta');   -- a stranger in another group
  v_echo uuid := tests.create_player('AuthzEcho');     -- delta's group mate
  v_guest uuid;
  v_group uuid;
  v_other_group uuid;
  v_shared_game uuid;
  v_other_game uuid;
begin
  v_group := tests.create_group(v_alpha, 'Alpha Table', array[v_bravo]);
  v_other_group := tests.create_group(v_delta, 'Delta Table', array[v_echo]);
  v_guest := tests.create_guest('AuthzGuest', v_alpha);
  v_shared_game := tests.seed_finished_game(v_alpha, array[v_alpha, v_charlie], array[10, 8]);
  v_other_game := tests.seed_finished_game(v_delta, array[v_delta, v_echo], array[7, 11], v_other_group);

  perform tests.as_user(v_alpha);
  perform tests.assert_true(authz.can_view_profile(v_alpha), 'a player sees themselves');
  perform tests.assert_true(authz.can_view_profile(v_bravo), 'a player sees group mates');
  perform tests.assert_true(authz.can_view_profile(v_charlie), 'a player sees people they played with');
  perform tests.assert_true(authz.can_view_profile(v_guest), 'a player sees guests they created');
  perform tests.assert_false(authz.can_view_profile(v_delta), 'a player does not see strangers');
  perform tests.assert_false(authz.can_view_profile(v_echo), 'a player does not see strangers'' group mates');
  perform tests.assert_true(authz.can_view_group(v_group), 'a member sees their group');
  perform tests.assert_false(authz.can_view_group(v_other_group), 'a stranger does not see another group');
  perform tests.assert_true(authz.can_view_game(v_shared_game), 'a participant sees the game');
  perform tests.assert_false(authz.can_view_game(v_other_game), 'a stranger does not see another group''s game');
  perform tests.assert_ok(format('select authz.assert_can_view_profile(%L)', v_bravo), 'assert passes for a group mate');
  perform tests.assert_raises(format('select authz.assert_can_view_profile(%L)', v_delta),
    'assert refuses a stranger', '42501');

  perform tests.as_user(v_echo);
  perform tests.assert_true(authz.can_view_game(v_other_game), 'a group member sees the group''s games');
  perform tests.assert_false(authz.can_view_profile(v_alpha), 'visibility is not global');

  perform tests.as_anon();
  perform tests.assert_raises(format('select authz.can_view_profile(%L)', v_alpha),
    'anon cannot use the helpers', '42501');
end
$$;
