-- Run with psql -v ON_ERROR_STOP=1 against a disposable database with the app migrations.
begin;

create function pg_temp.assert_log(condition boolean, detail text)
returns void language plpgsql as $$
begin
  if condition is distinct from true then
    raise exception '%', detail;
  end if;
end;
$$;

-- Runs a statement that must fail with the given SQLSTATE.
create function pg_temp.assert_refused(statement text, expected text, detail text)
returns void language plpgsql as $$
begin
  execute statement;
  raise exception 'expected a refusal: %', detail using errcode = 'P0004';
exception
  when sqlstate 'P0004' then raise;
  when others then
    if sqlstate <> expected then
      raise exception '%: expected %, got % (%)', detail, expected, sqlstate, sqlerrm;
    end if;
end;
$$;

insert into auth.users (id, email) values
  ('1000000d-0000-4000-8000-000000000001', 'log-host@example.invalid'),
  ('1000000d-0000-4000-8000-000000000002', 'log-friend@example.invalid'),
  ('1000000d-0000-4000-8000-000000000003', 'log-stranger@example.invalid');
insert into public.profiles (id, player_name, display_name) values
  ('1000000d-0000-4000-8000-000000000001', 'LogHost', 'LogHost'),
  ('1000000d-0000-4000-8000-000000000002', 'LogFriend', 'LogFriend'),
  ('1000000d-0000-4000-8000-000000000003', 'LogStranger', 'LogStranger');

-- Games are normally saved by a function that checks passcodes first.
set local session_replication_role = replica;
insert into public.games (id, host_profile_id, winner_profile_id, finished_at)
select ('2000000d-0000-4000-8000-00000000000' || n)::uuid,
  '1000000d-0000-4000-8000-000000000001', '1000000d-0000-4000-8000-000000000001', now()
from generate_series(1, 3) as n;
insert into public.game_participants (game_id, profile_id, player_name_snapshot, start_order, is_winner)
select g.id, p.id, p.player_name, right(p.id::text, 1)::int - 1, p.player_name = 'LogHost'
from public.games as g
cross join public.profiles as p
where g.id::text like '2000000d%' and p.player_name in ('LogHost', 'LogFriend');
set local session_replication_role = origin;

select pg_temp.assert_log(
  not has_table_privilege('anon', 'public.online_game_logs', 'SELECT')
  and not has_table_privilege('anon', 'public.online_game_logs', 'INSERT')
  and not has_table_privilege('authenticated', 'public.online_game_logs', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.online_game_logs', 'DELETE')
  and not has_table_privilege('authenticated', 'public.online_game_logs', 'TRUNCATE')
  and not has_column_privilege('authenticated', 'public.online_game_logs', 'created_at', 'INSERT'),
  'signed-in players may only read and add');
select pg_temp.assert_log(
  not exists (
    select 1 from pg_catalog.pg_proc
    where pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and prosrc ilike '%online_game_logs%')
  and not exists (
    select 1 from pg_catalog.pg_views
    where schemaname in ('public', 'private') and definition ilike '%online_game_logs%'),
  'no function or view may use this table');

set local role authenticated;
select set_config('request.jwt.claim.sub', '1000000d-0000-4000-8000-000000000001', true);
insert into public.online_game_logs (game_id, first_seat, log) values
  ('2000000d-0000-4000-8000-000000000001', 1, '{"v": 1}'),
  ('2000000d-0000-4000-8000-000000000002', 0, '{"v": 1}');
select pg_temp.assert_log((select count(*) = 2 from public.online_game_logs), 'the host sees both logs');
select pg_temp.assert_refused($sql$
  insert into public.online_game_logs (game_id, first_seat, log)
  values ('2000000d-0000-4000-8000-000000000001', 0, '{"v": 1}')$sql$, '23505', 'the same game twice');
select pg_temp.assert_refused($sql$
  insert into public.online_game_logs (game_id, first_seat, log)
  values ('2000000d-0000-4000-8000-000000000003', 5, '{"v": 1}')$sql$, '23514', 'a sixth seat');
select pg_temp.assert_refused($sql$
  insert into public.online_game_logs (game_id, first_seat, log)
  values ('2000000d-0000-4000-8000-000000000003', 0, '{"v": 2}')$sql$, '23514', 'another version');
select pg_temp.assert_refused($sql$
  insert into public.online_game_logs (game_id, first_seat, log)
  values ('2000000d-0000-4000-8000-000000000003', 0,
    jsonb_build_object('v', 1, 'padding', repeat('x', 262144)))$sql$, '23514', 'a log that is too large');
select pg_temp.assert_refused($sql$
  insert into public.online_game_logs (game_id, first_seat, log)
  values ('2000000d-0000-4000-8000-000000000009', 0, '{"v": 1}')$sql$, '42501', 'a game that does not exist');
select pg_temp.assert_refused(
  $sql$update public.online_game_logs set first_seat = 2$sql$, '42501', 'changing a saved log');

-- A friend who played reads it but does not add one. A stranger sees nothing.
select set_config('request.jwt.claim.sub', '1000000d-0000-4000-8000-000000000002', true);
select pg_temp.assert_log((select count(*) = 2 from public.online_game_logs), 'a player in the game sees its log');
select pg_temp.assert_refused($sql$
  insert into public.online_game_logs (game_id, first_seat, log)
  values ('2000000d-0000-4000-8000-000000000003', 0, '{"v": 1}')$sql$, '42501', 'a log for somebody else''s game');
select set_config('request.jwt.claim.sub', '1000000d-0000-4000-8000-000000000003', true);
select pg_temp.assert_log((select count(*) = 0 from public.online_game_logs), 'others see nothing');

reset role;
set local role anon;
select pg_temp.assert_refused('select 1 from public.online_game_logs', '42501', 'signed-out reading');
reset role;

-- Deleting a game takes its log along and nothing else.
delete from public.games where id = '2000000d-0000-4000-8000-000000000001';
select pg_temp.assert_log(
  (select array_agg(game_id) = array['2000000d-0000-4000-8000-000000000002'::uuid] from public.online_game_logs),
  'only the deleted game loses its log');

-- A deleted account can still hold a token for an hour. It adds nothing.
update public.profiles set deleted_at = now() where id = '1000000d-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', '1000000d-0000-4000-8000-000000000001', true);
select pg_temp.assert_refused($sql$
  insert into public.online_game_logs (game_id, first_seat, log)
  values ('2000000d-0000-4000-8000-000000000003', 0, '{"v": 1}')$sql$, '42501', 'a deleted account');
reset role;

rollback;
