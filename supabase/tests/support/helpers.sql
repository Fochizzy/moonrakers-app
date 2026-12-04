-- Test helpers, loaded into the test database after every migration has been
-- replayed. Never part of a migration: this schema exists only in tests.
--
-- Switching identity (all three are transaction-local, and test files run as
-- one transaction):
--   select tests.as_user(tests.create_player('alpha'));  -- authenticated, auth.uid() = that user
--   select tests.as_anon();                              -- signed-out visitor
--   select tests.as_service();                           -- service_role (bypasses RLS)
--   select tests.as_postgres();                          -- back to the superuser
--
-- Assertions raise an exception (failing the file) with the message given:
--   tests.assert_true(cond, msg)            tests.assert_false(cond, msg)
--   tests.assert_eq(actual, expected, msg)  tests.assert_count(query, n, msg)
--   tests.assert_raises(statement, msg [, sqlstate [, message_like]])
--   tests.assert_ok(statement, msg)
--
-- Seeding (as the superuser, bypassing RLS and the RPCs):
--   tests.create_user(email)                 auth user only
--   tests.create_player(player_name [, color]) auth user plus profile, returns the id
--   tests.create_guest(player_name, created_by) guest profile without an auth user
--   tests.create_group(owner, name, members uuid[]) group with owner and members
--   tests.seed_finished_game(host, players uuid[], prestige int[] [, group_id] [, finished_at])
create schema if not exists tests;
grant usage on schema tests to public;

create or replace function tests.create_user(p_email text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, email_confirmed_at)
  values (v_id, coalesce(p_email, v_id::text || '@example.test'), now());
  return v_id;
end
$$;

create or replace function tests.create_player(p_player_name text, p_color text default 'blue')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  v_id := tests.create_user(lower(p_player_name) || '@example.test');
  insert into public.profiles (id, player_name, display_name, favorite_color)
  values (v_id, p_player_name, p_player_name, p_color);
  return v_id;
end
$$;

-- Guest profiles have no auth user. Columns that exist only in later
-- migrations are set through dynamic SQL so this helper keeps working.
create or replace function tests.create_guest(p_player_name text, p_created_by uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  execute 'insert into public.profiles (id, player_name, display_name, favorite_color, is_guest, created_by)
           values ($1, $2, $2, ''green'', true, $3)'
    using v_id, p_player_name, p_created_by;
  return v_id;
end
$$;

create or replace function tests.create_group(p_owner uuid, p_name text, p_members uuid[] default '{}')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid;
  v_member uuid;
  v_position int := 0;
begin
  insert into public.groups (created_by, name) values (p_owner, p_name) returning id into v_group;
  foreach v_member in array array_prepend(p_owner, p_members) loop
    if not exists (select 1 from public.group_members where group_id = v_group and profile_id = v_member) then
      insert into public.group_members (group_id, profile_id, position) values (v_group, v_member, v_position);
      v_position := v_position + 1;
    end if;
  end loop;
  return v_group;
end
$$;

-- A finished game hosted by p_host. p_players are seated in array order
-- (start_order 0..n-1); p_prestige gives each player's final prestige, and the
-- highest prestige wins. Each player gets three turns whose prestige sums to
-- the final value. Returns the game id. Analytics rollups are NOT refreshed:
-- call the refresh you are testing explicitly.
create or replace function tests.seed_finished_game(
  p_host uuid,
  p_players uuid[],
  p_prestige int[],
  p_group uuid default null,
  p_finished_at timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game uuid := gen_random_uuid();
  v_winner uuid;
  v_participant uuid;
  v_index int;
  v_turn int;
  v_round int := 0;
  v_share int;
  v_names jsonb;
begin
  if coalesce(array_length(p_players, 1), 0) <> coalesce(array_length(p_prestige, 1), 0) then
    raise exception 'seed_finished_game: players and prestige arrays differ in length';
  end if;
  select p_players[i] into v_winner
  from generate_subscripts(p_prestige, 1) as i
  order by p_prestige[i] desc, i
  limit 1;

  insert into public.games (id, host_profile_id, group_id, status, winner_profile_id, created_at, finished_at)
  values (v_game, p_host, p_group, 'finished', v_winner, p_finished_at - interval '1 hour', p_finished_at);

  for v_index in 1 .. array_length(p_players, 1) loop
    select jsonb_build_object('player_name', pr.player_name, 'color', coalesce(pr.favorite_color, 'blue'))
      into v_names
    from public.profiles pr
    where pr.id = p_players[v_index];

    insert into public.game_participants (
      game_id, profile_id, start_order, total_prestige, is_winner,
      player_name_snapshot, display_name_snapshot, color_snapshot
    )
    values (
      v_game, p_players[v_index], v_index - 1, p_prestige[v_index], p_players[v_index] = v_winner,
      v_names ->> 'player_name', v_names ->> 'player_name', v_names ->> 'color'
    )
    returning id into v_participant;

    for v_turn in 1 .. 3 loop
      v_share := case when v_turn < 3 then p_prestige[v_index] / 3 else p_prestige[v_index] - 2 * (p_prestige[v_index] / 3) end;
      v_round := v_round + 1;
      insert into public.game_rounds (game_id, participant_id, round_index, prestige, created_at)
      values (v_game, v_participant, (v_turn - 1) * array_length(p_players, 1) + v_index - 1, v_share,
              p_finished_at - interval '1 hour' + make_interval(mins => v_round));
    end loop;
  end loop;
  return v_game;
end
$$;

create or replace function tests._claims(p_user uuid, p_role text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'sub', p_user,
    'role', p_role,
    'email', (select u.email from auth.users u where u.id = p_user),
    'is_anonymous', false,
    'app_metadata', coalesce((select u.raw_app_meta_data from auth.users u where u.id = p_user), '{}'::jsonb)
  )::text
$$;

create or replace function tests.as_user(p_user uuid)
returns uuid
language plpgsql
as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', tests._claims(p_user, 'authenticated'), true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'authenticated', true);
  return p_user;
end
$$;

create or replace function tests.as_anon()
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end
$$;

create or replace function tests.as_service()
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end
$$;

create or replace function tests.as_postgres()
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end
$$;

create or replace function tests.assert_true(p_condition boolean, p_message text)
returns void
language plpgsql
as $$
begin
  if p_condition is not true then
    raise exception 'assertion failed: %', p_message;
  end if;
end
$$;

create or replace function tests.assert_false(p_condition boolean, p_message text)
returns void
language plpgsql
as $$
begin
  if p_condition is not false then
    raise exception 'assertion failed: % (expected false, got %)', p_message, coalesce(p_condition::text, 'null');
  end if;
end
$$;

create or replace function tests.assert_eq(p_actual anyelement, p_expected anyelement, p_message text)
returns void
language plpgsql
as $$
begin
  if p_actual is distinct from p_expected then
    raise exception 'assertion failed: %: expected %, got %',
      p_message, coalesce(p_expected::text, 'null'), coalesce(p_actual::text, 'null');
  end if;
end
$$;

create or replace function tests.assert_count(p_query text, p_expected bigint, p_message text)
returns void
language plpgsql
as $$
declare
  v_count bigint;
begin
  execute format('select count(*) from (%s) as counted', p_query) into v_count;
  if v_count is distinct from p_expected then
    raise exception 'assertion failed: %: expected % rows, got %', p_message, p_expected, v_count;
  end if;
end
$$;

-- Runs p_statement and fails unless it raises. When p_sqlstate is given the
-- error must have that SQLSTATE; when p_message_like is given its message
-- must match that LIKE pattern. The statement's effects are rolled back.
create or replace function tests.assert_raises(
  p_statement text,
  p_message text,
  p_sqlstate text default null,
  p_message_like text default null
)
returns void
language plpgsql
as $$
declare
  v_state text;
  v_text text;
begin
  begin
    execute p_statement;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_text = message_text;
    if p_sqlstate is not null and v_state <> p_sqlstate then
      raise exception 'assertion failed: %: expected SQLSTATE %, got % (%)', p_message, p_sqlstate, v_state, v_text;
    end if;
    if p_message_like is not null and v_text not like p_message_like then
      raise exception 'assertion failed: %: expected an error like %, got %', p_message, p_message_like, v_text;
    end if;
    return;
  end;
  raise exception 'assertion failed: %: statement did not raise: %', p_message, p_statement;
end
$$;

create or replace function tests.assert_ok(p_statement text, p_message text)
returns void
language plpgsql
as $$
declare
  v_text text;
begin
  execute p_statement;
exception when others then
  get stacked diagnostics v_text = message_text;
  raise exception 'assertion failed: %: statement raised %: %', p_message, sqlstate, v_text;
end
$$;

grant execute on all functions in schema tests to public;
