-- Empty rollback-only synthetic database, after the private statistics and
-- reputation migrations. Set test.table_statistics_fixture to 'synthetic'.
do $test$
declare
  live_game uuid := gen_random_uuid();
  archive_game uuid := gen_random_uuid();
  started timestamptz := '2026-12-03 12:00:00+00';
  finished timestamptz := '2026-12-03 12:10:00+00';
  report jsonb := '{
    "v":1,"from":0,"through":2,"seats":3,"complete":true,
    "opening":[2,2,2],"turns":[[1,0,4,2,2,2],[2,1,4,2,2,2]],
    "decks":[[0,0,{}],[0,1,{}],[0,2,{}]],"missions":[],"negotiations":[],"hazards":[],
    "events":[
      [1,"decision",0,"faction:henko:1:1",2,"repSpend:bonus:action:thruster",false],
      [1,"decision",0,"faction:komek:2:1",1,"repSpend:bonus:action:thruster",false],
      [1,"decision",0,"faction:henko:1:3",5,"repGain:ally:c-alpha",false],
      [1,"decision",0,"faction:komek:2:4",1,"repGain:reward:c-alpha",false],
      [1,"decision",2,"faction:magnomi:0:5",1,"repGain:trade",true],
      [1,"decision",1,"faction:komek:2:6",1,"repGain:crew:w-1",false],
      [1,"decision",0,"faction:henko:1:7",1,"repGain:part:p-2",false],
      [2,"decision",2,"faction:sorelia:1:8",1,"repLoss:failure:c-beta",true],
      [2,"decision",0,"faction:ventus:1:9",1,"repGain:choice",false],
      [2,"decision",0,"faction:henko:1:10",1,"repSpend:reduce:c-3:flex",false],
      [2,"decision",0,"faction:henko:1:11",6,"repGain:trade",false],
      [2,"decision",0,"faction:henko:1:12",0,"repSpend:credit",false],
      [2,"decision",0,"faction:henko:0:13",1,"repGain:trade",false],
      [2,"decision",0,"faction:henko:3:14",1,"repGain:trade",false],
      [2,"decision",0,"faction:invalid:1:15",1,"repSpend:credit",false],
      [2,"decision",0,"faction:henko:1:999999999999999999",1,"repSpend:credit",false],
      [2,"decision",0,"faction:henko:1:17",1,"repSpend:unknown",false],
      [2,"decision",0,"faction:henko:1:19",1,"repSpend:credit",false],
      [2,"decision",0,"faction:henko:1:4",1,"repSpend:credit",false],
      [2,"decision",0,"c-4",1,"mission:rep",false],
      [2,"earn",0,"faction:henko:1:21",1,"repGain:trade",false]
    ]
  }';
  archive_report jsonb := report || '{"events":[],"complete":false}'::jsonb;
  archived_tid tid;
  receipt jsonb;
  role_name text;
  invalid record;
  rejected integer := 0;
  relation_name text;
begin
  if current_setting('test.table_statistics_fixture',true) is distinct from 'synthetic'
     or exists (select 1 from private.table_statistics_games)
     or exists (select 1 from public.games) then raise exception 'Requires an empty synthetic fixture'; end if;

  if not (select relrowsecurity from pg_class where oid='private.table_statistics_reputation_archive'::regclass)
    or ('security_invoker=true' = any((select reloptions from pg_class
        where oid='private.table_statistics_reputation'::regclass)::text[])) is not true
    then raise exception 'Missing RLS or invoker rights'; end if;
  foreach role_name in array array['anon','authenticated','service_role'] loop
    foreach relation_name in array array['private.table_statistics_reputation_archive','private.table_statistics_reputation'] loop
      if has_table_privilege(role_name,relation_name,'SELECT,INSERT,UPDATE,DELETE')
        then raise exception 'Direct grant on %',relation_name; end if;
    end loop;
    if has_function_privilege(role_name,'private.table_reputation_source_valid(text)','execute')
      or has_function_privilege(role_name,'private.check_table_reputation_archive()','execute')
      then raise exception 'Unexpected helper grant'; end if;
    begin
      execute format('set local role %I',role_name);
      perform 1 from private.table_statistics_reputation;
      raise exception 'Read permitted for %',role_name;
    exception when insufficient_privilege then null; end;
    begin
      execute format('set local role %I',role_name);
      insert into private.table_statistics_reputation_archive
        values(archive_game,1,1,1,0,1,'henko',1,'repGain:trade',false);
      raise exception 'Write permitted for %',role_name;
    exception when insufficient_privilege then null; end;
  end loop;
  raise notice 'PASS archive RLS, view invoker rights and no client or direct service grants';

  set local role service_role;
  perform public.record_table_statistics(live_game,started,finished,0,report);
  reset role;
  if (select count(*) from private.table_statistics_reputation where game_id=live_game) <> 10
    or (select sum(payment_total) from private.table_statistics_reputation where game_id=live_game) <> 4
    or (select sum(signed_change) from private.table_statistics_reputation where category='gain') <> 10
    or (select sum(signed_change) from private.table_statistics_reputation where category='spend') <> -4
    or not exists (select 1 from private.table_statistics_reputation where event_index=8
        and category='loss' and signed_change=-1 and reason='failure' and detail='c-beta' and ai)
    or not exists (select 1 from private.table_statistics_reputation where event_index=1
        and origin='live' and faction='henko' and detail='action:thruster' and group_index=1 and payment_total=3)
    or not exists (select 1 from private.table_statistics_reputation where event_index=2
        and faction='komek' and group_index=1 and payment_total is null)
    or not exists (select 1 from private.table_statistics_reputation where event_index=10 and detail='c-3:flex')
    or exists (select 1 from private.table_statistics_reputation where event_index>10)
    then raise exception 'Live change, cap, group, detail or reason mismatch'; end if;
  raise notice 'PASS live gains up to five, losses, one split payment, nested details and malformed event exclusion';

  perform public.record_table_statistics(archive_game,started,finished,0,archive_report);
  update private.table_statistics_games set origin='archived_replay' where game_id=archive_game;
  select ctid into archived_tid from private.table_statistics_games where game_id=archive_game;
  insert into private.table_statistics_reputation_archive
    (game_id,frame_index,change_index,turn_no,seat,other_seat,faction,amount,source,ai)
  values
    (archive_game,2,1,1,2,0,'sorelia',5,'repGain:choice',null),
    (archive_game,556,1,2,0,1,'henko',2,'repSpend:bonus:crew',false),
    (archive_game,556,2,2,0,2,'komek',1,'repSpend:bonus:crew',false),
    (archive_game,556,3,2,2,1,'henko',1,'repLoss:failure:c-4',true);
  receipt := public.record_table_statistics(archive_game,started,finished,0,archive_report);
  if receipt is distinct from jsonb_build_object('gameId',archive_game,'recorded',true)
    or archived_tid is distinct from (select ctid from private.table_statistics_games where game_id=archive_game)
    or exists (select 1 from private.table_statistics_events where game_id=archive_game)
    or (select count(*) from private.table_statistics_reputation where origin='archived_replay') <> 4
    or (select sum(signed_change) from private.table_statistics_reputation where game_id=archive_game) <> 1
    or not exists (select 1 from private.table_statistics_reputation where game_id=archive_game
        and frame_index=2 and change_index=1 and reason='choice' and detail is null and ai is null)
    or not exists (select 1 from private.table_statistics_reputation where game_id=archive_game
        and group_index=556 and change_index=1 and payment_total=3 and event_index is null)
    then raise exception 'Archive projection or immutability mismatch'; end if;
  raise notice 'PASS archived choice, unknown controller, frame ordering, split totals, unchanged core report and exact retry';

  for invalid in select * from (values
    (live_game,3,1,1,0,1,'henko',1,'repGain:trade'),
    (gen_random_uuid(),3,1,1,0,1,'henko',1,'repGain:trade'),
    (archive_game,2,1,1,2,0,'sorelia',5,'repGain:choice'),
    (archive_game,-1,1,1,0,1,'henko',1,'repGain:trade'),
    (archive_game,3,0,1,0,1,'henko',1,'repGain:trade'),
    (archive_game,3,1,3,0,1,'henko',1,'repGain:trade'),
    (archive_game,3,1,1,3,1,'henko',1,'repGain:trade'),
    (archive_game,3,1,1,0,3,'henko',1,'repGain:trade'),
    (archive_game,3,1,1,0,0,'henko',1,'repGain:trade'),
    (archive_game,3,1,1,0,1,'unknown',1,'repGain:trade'),
    (archive_game,3,1,1,0,1,'henko',0,'repGain:trade'),
    (archive_game,3,1,1,0,1,'henko',6,'repGain:trade'),
    (archive_game,3,1,1,0,1,'henko',1,'repGain:ally'),
    (archive_game,3,1,1,0,1,'henko',1,'repLoss:credit'),
    (archive_game,3,1,1,0,1,'henko',1,'repSpend:unknown'),
    (archive_game,3,1,1,0,1,'henko',1,'repSpend:trade:bad detail'),
    (archive_game,3,1,1,0,1,'henko',1,'repGain:crew:'||repeat('x',80))
  ) as bad(g,f,c,t,s,o,h,a,r) loop
    begin
      insert into private.table_statistics_reputation_archive
        values(invalid.g,invalid.f,invalid.c,invalid.t,invalid.s,invalid.o,invalid.h,invalid.a,invalid.r,false);
      raise exception 'Accepted malformed archive change %',rejected+1;
    exception when check_violation or unique_violation or foreign_key_violation then rejected:=rejected+1; end;
  end loop;
  if (select count(*) from private.table_statistics_reputation_archive) <> 4 then raise exception 'Partial rows'; end if;
  delete from private.table_statistics_games where game_id=archive_game;
  if exists (select 1 from private.table_statistics_reputation_archive)
    or (select count(*) from private.table_statistics_reputation where game_id=live_game) <> 10
    then raise exception 'Archive cascade mismatch'; end if;
  raise notice 'PASS % rejected archive changes, cascade confined to archive',rejected;
  raise notice 'ALL TESTS PASSED';
end;
$test$;
