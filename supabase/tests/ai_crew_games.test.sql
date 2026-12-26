-- Run with psql -v ON_ERROR_STOP=1 against a disposable database with the app migrations.
begin;

create function pg_temp.assert_ai(condition boolean, detail text)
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

create function pg_temp.sample_result(game_id uuid) returns jsonb language sql as $$
  select jsonb_build_object('kind', 'moonrakers-table-result', 'v', 1, 'gameId', game_id, 'winner', 0,
    'players', '[]'::jsonb, 'turns', '[]'::jsonb)
$$;

insert into auth.users (id, email) values
  ('1000000c-0000-4000-8000-000000000001', 'ai-owner@example.invalid'),
  ('1000000c-0000-4000-8000-000000000002', 'ai-other@example.invalid');
insert into public.profiles (id, player_name, display_name) values
  ('1000000c-0000-4000-8000-000000000001', 'AiOwner', 'AiOwner'),
  ('1000000c-0000-4000-8000-000000000002', 'AiOther', 'AiOther');

-- Everything rankings, ratings, history and stats are made from.
create function pg_temp.stats_fingerprint() returns text language sql as $$
  select md5(concat_ws('|',
    (select jsonb_agg(to_jsonb(t) order by t.id)::text from public.games t),
    (select jsonb_agg(to_jsonb(t) order by t.id)::text from public.game_participants t),
    (select jsonb_agg(to_jsonb(t) order by t.id)::text from public.game_rounds t),
    (select jsonb_agg(to_jsonb(t) order by t.profile_id)::text from public.user_game_drafts t),
    (select jsonb_agg(to_jsonb(t) order by t.key)::text from public.global_stats_rollups t),
    (select jsonb_agg(to_jsonb(t) order by t.profile_id)::text from public.personal_stats_rollups t)))
$$;
create temporary table before_ai as select pg_temp.stats_fingerprint() as fingerprint;

select pg_temp.assert_ai(
  not has_table_privilege('anon', 'public.ai_crew_games', 'SELECT')
  and not has_table_privilege('anon', 'public.ai_crew_games', 'INSERT')
  and not has_table_privilege('anon', 'public.ai_crew_games', 'DELETE')
  and not has_table_privilege('authenticated', 'public.ai_crew_games', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.ai_crew_games', 'TRUNCATE')
  and not has_column_privilege('authenticated', 'public.ai_crew_games', 'created_at', 'INSERT'),
  'only signed-in players may read, add and delete');
select pg_temp.assert_ai(
  not exists (
    select 1 from pg_catalog.pg_proc
    where pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and prosrc ilike '%ai_crew_games%'
      and proname <> 'remove_deleted_profile_ai_crew_games')
  and not exists (
    select 1 from pg_catalog.pg_views
    where schemaname in ('public', 'private') and definition ilike '%ai_crew_games%'),
  'no other function or view may use this table');

set local role authenticated;
select set_config('request.jwt.claim.sub', '1000000c-0000-4000-8000-000000000001', true);

insert into public.ai_crew_games (profile_id, game_id, seat, result) values
  ('1000000c-0000-4000-8000-000000000001', '2000000c-0000-4000-8000-000000000001', 0,
    pg_temp.sample_result('2000000c-0000-4000-8000-000000000001')),
  ('1000000c-0000-4000-8000-000000000001', '2000000c-0000-4000-8000-000000000002', 1,
    pg_temp.sample_result('2000000c-0000-4000-8000-000000000002'));
select pg_temp.assert_ai((select count(*) = 2 from public.ai_crew_games), 'the owner sees both games');

select pg_temp.assert_refused($sql$
  insert into public.ai_crew_games (profile_id, game_id, seat, result)
  values ('1000000c-0000-4000-8000-000000000001', '2000000c-0000-4000-8000-000000000001', 0,
    pg_temp.sample_result('2000000c-0000-4000-8000-000000000001'))$sql$, '23505', 'the same game twice');
select pg_temp.assert_refused($sql$
  insert into public.ai_crew_games (profile_id, game_id, seat, result)
  values ('1000000c-0000-4000-8000-000000000002', '2000000c-0000-4000-8000-000000000003', 0,
    pg_temp.sample_result('2000000c-0000-4000-8000-000000000003'))$sql$, '42501', 'a game for somebody else');
select pg_temp.assert_refused($sql$
  insert into public.ai_crew_games (profile_id, game_id, seat, result)
  values ('1000000c-0000-4000-8000-000000000001', '2000000c-0000-4000-8000-000000000003', 0,
    pg_temp.sample_result('2000000c-0000-4000-8000-000000000004'))$sql$, '23514', 'a result of another game');
select pg_temp.assert_refused($sql$
  insert into public.ai_crew_games (profile_id, game_id, seat, result)
  values ('1000000c-0000-4000-8000-000000000001', '2000000c-0000-4000-8000-000000000003', 5,
    pg_temp.sample_result('2000000c-0000-4000-8000-000000000003'))$sql$, '23514', 'a sixth seat');
select pg_temp.assert_refused($sql$
  insert into public.ai_crew_games (profile_id, game_id, seat, result)
  values ('1000000c-0000-4000-8000-000000000001', '2000000c-0000-4000-8000-000000000003', 0,
    pg_temp.sample_result('2000000c-0000-4000-8000-000000000003')
      || jsonb_build_object('padding', repeat('x', 262144)))$sql$, '23514', 'a result that is too large');
select pg_temp.assert_refused(
  $sql$update public.ai_crew_games set seat = 2$sql$, '42501', 'changing a saved game');

-- Another player cannot see or delete them, and may log the same game too.
select set_config('request.jwt.claim.sub', '1000000c-0000-4000-8000-000000000002', true);
select pg_temp.assert_ai((select count(*) = 0 from public.ai_crew_games), 'others see nothing');
delete from public.ai_crew_games;
insert into public.ai_crew_games (profile_id, game_id, seat, result) values
  ('1000000c-0000-4000-8000-000000000002', '2000000c-0000-4000-8000-000000000001', 2,
    pg_temp.sample_result('2000000c-0000-4000-8000-000000000001'));

select set_config('request.jwt.claim.sub', '1000000c-0000-4000-8000-000000000001', true);
select pg_temp.assert_ai((select count(*) = 2 from public.ai_crew_games), 'others delete nothing');
delete from public.ai_crew_games where game_id = '2000000c-0000-4000-8000-000000000001';
select pg_temp.assert_ai((select count(*) = 1 from public.ai_crew_games), 'the owner deletes one game');

reset role;
set local role anon;
select pg_temp.assert_refused('select 1 from public.ai_crew_games', '42501', 'signed-out reading');
reset role;

select pg_temp.assert_ai(
  (select fingerprint from before_ai) = pg_temp.stats_fingerprint(),
  'saving, listing and deleting must leave games, drafts and every rollup unchanged');

-- Deleting the account takes its games along and nobody else's.
set local role authenticated;
select public.delete_my_profile();
select pg_temp.assert_refused($sql$
  insert into public.ai_crew_games (profile_id, game_id, seat, result)
  values ('1000000c-0000-4000-8000-000000000001', '2000000c-0000-4000-8000-000000000003', 0,
    pg_temp.sample_result('2000000c-0000-4000-8000-000000000003'))$sql$, '42501', 'a deleted account');
reset role;
select pg_temp.assert_ai(
  (select array_agg(profile_id) = array['1000000c-0000-4000-8000-000000000002'::uuid] from public.ai_crew_games),
  'only the deleted account loses its games');

rollback;
