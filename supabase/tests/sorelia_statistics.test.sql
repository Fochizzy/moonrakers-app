-- Run in a disposable database with the application migrations applied.
begin;
do $fixture$
declare
  viewer uuid:=gen_random_uuid(); partner uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  game uuid; saved uuid; sample jsonb; result jsonb; my_games uuid[]:='{}'; i integer;
begin
  if current_setting('test.flight_statistics',true) is distinct from 'synthetic' then raise exception 'Disposable fixture required'; end if;
  if has_function_privilege('authenticated','private.sorelia_flight_rows(integer,text,uuid)','execute')
    or has_function_privilege('anon','private.sorelia_flight_rows(integer,text,uuid)','execute') then raise exception 'Private helper is exposed'; end if;
  insert into public.profiles(id,player_name) values(viewer,'Sorelia fixture A'),(partner,'Sorelia fixture B'),(outsider,'Sorelia fixture C');
  for i in 1..7 loop
    game:=gen_random_uuid(); saved:=gen_random_uuid(); my_games:=array_append(my_games,saved);
    insert into public.games(id,host_profile_id,client_game_id,target_prestige,winner_profile_id,status,created_at,finished_at)
      values(saved,partner,game,10,partner,'finished',now()-interval '1 hour',now());
    insert into public.game_participants(id,game_id,profile_id,start_order,player_name_snapshot,is_winner)
      values(gen_random_uuid(),saved,partner,0,'Pilot B',true),(gen_random_uuid(),saved,case when i=4 then outsider else viewer end,1,'Pilot C',false);
    insert into private.table_statistics_games(game_id,version,started_at,finished_at,seat_count,first_seat,from_turn,through_turn,complete,opening_credits,report_digest)
      values(game,1,now()-interval '1 hour',now(),2,1,0,4,i<>5,array[2,2],decode(repeat('00',32),'hex'));
    insert into private.table_statistics_turns select game,t,(t%2)::smallint,(case when i=6 then 1 else 0 end)::smallint from generate_series(1,4)t;
    if i<>3 then insert into private.table_statistics_events values(game,1,0,'stock',-1,'',10,'deck:proto',false); end if;
    if i=1 then insert into private.table_statistics_events values(game,2,0,'decision',-1,'',1,'sorelia:coverage',false),
      (game,3,3,'decision',1,'c-no-anomaly-detected',2,'sorelia:unlock',false),(game,4,3,'gained',1,'p-no-the-conductor',1,'deck:proto',false),
      (game,5,3,'decision',1,'reactor',1,'sorelia:bonusCard',false); end if;
    insert into private.table_statistics_missions(game_id,mission_index,turn_no,attempt,contract_id,leader_seat,status,play_order)
      values(game,1,1,1,'c-no-anomaly-detected',1,'fail','{}');
    if i in (1,7) then insert into private.table_statistics_missions(game_id,mission_index,turn_no,attempt,contract_id,leader_seat,status,play_order)
      values(game,2,3,2,'c-no-anomaly-detected',1,'success','{}'); end if;
    insert into public.online_game_logs(game_id,first_seat,log) values(saved,1,jsonb_build_object('v',1,'complete',true,'cards','{}'::jsonb,'armory','[]'::jsonb,
      'missions',case when i=1 then '[{"mission":"c-no-anomaly-detected","place":"Sorelia","outcome":"success","crew":[{"prestige":2}]},{"mission":"after","place":"Sorelia","outcome":"success","crew":[{"prestige":2},{"prestige":1}]}]'::jsonb else '[]'::jsonb end));
  end loop;
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  sample:=private.sorelia_flight_rows(2,'yours',my_games[1]);
  select value->'values' into result from jsonb_array_elements(sample) where value->>'section'='soreliaUnlocks';
  if result is distinct from '[1,1,0,2,0.5]'::jsonb then raise exception 'Wrong attempts or eligibility: %',result; end if;
  select value->'values' into result from jsonb_array_elements(sample) where value->>'section'='soreliaRewards';
  if result is distinct from '[5,3,1,1,1,1]'::jsonb then raise exception 'Wrong ledger or reward provenance: %',result; end if;
  sample:=private.sorelia_flight_rows(2,'yours',my_games[2]);
  if exists(select 1 from jsonb_array_elements(sample) where value->>'section'='soreliaTiming') then raise exception 'Locked game is timed'; end if;
  select value->'values' into result from jsonb_array_elements(sample) where value->>'section'='soreliaRewards';
  if result->4 is distinct from 'null'::jsonb then raise exception 'Unknown older bonus counts must stay unknown'; end if;
  for i in 3..6 loop
    if private.sorelia_flight_rows(2,'yours',my_games[i])<>'[]' then raise exception 'Ineligible personal game %',i; end if;
  end loop;
  if private.sorelia_flight_rows(2,'global',my_games[4])='[]' or private.sorelia_flight_rows(3,'global',my_games[4])<>'[]' then raise exception 'Wrong global size filter'; end if;
  select value->'values' into result from jsonb_array_elements(private.sorelia_flight_rows(2,'tables',my_games[7])) where value->>'section'='soreliaTiming';
  if result is distinct from '[2,2,2]'::jsonb then raise exception 'Wrong legacy unlock round: %',result; end if;
  perform set_config('request.jwt.claim.sub','',true);
  if private.sorelia_flight_rows(2,'global',my_games[1])<>'[]' then raise exception 'Signed-out private report'; end if;
end $fixture$;
rollback;
