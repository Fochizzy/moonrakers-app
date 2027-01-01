-- Run against a disposable schema with test.flight_statistics set to synthetic.
-- One finished two-player game: seat 0 leads seven solo contracts and completes six.
begin;
do $fixture$
declare
  viewer uuid:=gen_random_uuid(); partner uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  gid uuid:=gen_random_uuid(); saved uuid:=gen_random_uuid(); t int; missions jsonb:='[]'; turns jsonb:='[]';
  r jsonb; j jsonb; x jsonb; failed boolean;
begin
  if current_setting('test.flight_statistics',true) is distinct from 'synthetic' then raise exception 'Requires a disposable flight statistics fixture'; end if;
  insert into public.profiles(id,player_name) values(viewer,'Graph Fixture A'),(partner,'Graph Fixture B'),(outsider,'Graph Fixture C');
  insert into public.games(id,host_profile_id,client_game_id,target_prestige,winner_profile_id,status,created_at,finished_at)
    values(saved,viewer,gid,10,viewer,'finished',now()-interval '1 hour',now());
  insert into public.game_participants(id,game_id,profile_id,start_order,player_name_snapshot,is_winner)
    values(gen_random_uuid(),saved,viewer,0,'Graph Fixture A',true),(gen_random_uuid(),saved,partner,1,'Graph Fixture B',false);
  insert into private.table_statistics_games(game_id,version,started_at,finished_at,seat_count,first_seat,from_turn,through_turn,complete,opening_credits,report_digest)
    values(gid,1,now()-interval '1 hour',now(),2,0,0,18,true,array[2,2],decode(repeat('00',32),'hex'));
  -- Before turn 5 the viewer holds ten cards; from turn 5, twelve with a two-draw crew added.
  insert into private.table_statistics_decks values(gid,0,0),(gid,1,0),(gid,0,5);
  insert into private.table_statistics_deck_cards values(gid,0,0,'reactor',7),(gid,0,0,'miss',3),(gid,1,0,'reactor',7),(gid,1,0,'miss',3),
    (gid,0,5,'reactor',7),(gid,0,5,'miss',2),(gid,0,5,'w-b-sella-pelleon',1),(gid,0,5,'w-ov-io-mk8',1),(gid,0,5,'reactorPlus',1);
  for t in 1..18 loop
    insert into private.table_statistics_turns values(gid,t,(t+1)%2,0);
    failed:=t=13;
    if t%2=1 and t<=13 then missions:=missions||jsonb_build_array(jsonb_build_object('turn',t,'leader',0,'mission','c-graph','outcome',case when failed then 'fail' else 'success' end,
      'crew',jsonb_build_array(jsonb_build_object('seat',0,'prestige',case when failed then 0 else 2 end,'credits',case when failed then 0 else 1 end,'hazards',1)))); end if;
    -- The party lost one prestige to hazards on turn 3.
    turns:=turns||jsonb_build_array(jsonb_build_object('n',t,'seat',(t+1)%2,'losses',case when t=3 then '{"0":1}'::jsonb else '{}'::jsonb end));
  end loop;
  -- A partner-led flight with the viewer helping: the viewer ran out of actions, the partner completed it.
  missions:=missions||jsonb_build_array(jsonb_build_object('turn',14,'leader',1,'mission','c-allied','outcome','success',
    'crew','[{"seat":1,"prestige":2,"credits":1,"hazards":0},{"seat":0,"prestige":1,"credits":0,"hazards":0}]'::jsonb));
  insert into private.table_statistics_events(game_id,event_index,turn_no,kind,seat,card_id,amount,source,ai) values
    (gid,1,3,'bought',0,'w-b-sella-pelleon',3,'row:crew',false),
    (gid,2,3,'bought',0,'w-ov-io-mk8',3,'row:crew',false),
    (gid,3,3,'bought',0,'p-graph-passive',4,'row:part',false),
    (gid,4,7,'played',0,'w-b-sella-pelleon',1,'play',false),
    (gid,5,7,'played',0,'w-ov-io-mk8',1,'play',false),
    (gid,6,7,'decision',0,'w-b-sella-pelleon',2,'effect:draw',false),
    (gid,7,7,'decision',0,'w-b-sella-pelleon',1,'effect:drawPlayed',false),
    (gid,8,9,'played',0,'w-b-sella-pelleon',1,'play',false),
    (gid,9,13,'decision',0,'c-graph',0,'stop:actions',false),
    (gid,10,13,'decision',0,'c-graph',2,'stopHand:actions',false),
    (gid,11,13,'decision',0,'c-graph',1,'short:shield',false),
    (gid,12,14,'decision',0,'c-allied',0,'stop:actions',false),
    (gid,13,14,'bought',1,'w-b-ada-massa',3,'row:crew',false),
    (gid,14,17,'bought',0,'w-graph-late',3,'row:crew',false);
  insert into public.online_game_logs(game_id,first_seat,log) values(saved,0,jsonb_build_object('v',1,'complete',true,'missions',missions,
    'cards','{"c-graph":{"name":"Graph contract"},"c-allied":{"name":"Allied contract"},"w-b-sella-pelleon":{"name":"Sella Pelleon"}}'::jsonb,'armory','[]'::jsonb));
  insert into private.flight_score_ledgers values(gid,turns,0,10,'[]');
  insert into private.flight_verified_seats values(gid,0,viewer);

  if has_function_privilege('anon','public.get_flight_payoff(integer)','execute')
    or has_function_privilege('anon','public.get_flight_combo_steps(integer,integer)','execute')
    or has_function_privilege('anon','public.get_my_deck_timeline(uuid)','execute')
    or has_function_privilege('anon','public.get_my_final_builds(uuid)','execute')
    or has_function_privilege('anon','public.get_my_graph_turns(integer,text,uuid)','execute')
    or has_function_privilege('authenticated','private.flight_graph_games(integer)','execute')
    or has_function_privilege('authenticated','private.flight_chart_turn(uuid,integer,integer,jsonb)','execute')
    then raise exception 'Unexpected graph data access'; end if;
  perform set_config('request.jwt.claim.sub',viewer::text,true);

  -- Six of seven missions in one game: 85.7%, 6 of 7 attempts, 1 distinct game.
  select v into strict r from jsonb_array_elements(private.flight_report(2,'yours',null)->'rows') v
    where v->>'section'='net' and v->>'card'='c-graph' and v->>'name'='Solo leader';
  if r->>'n'<>'7' or round((r#>>'{values,2}')::numeric,3)<>0.857 or r#>>'{values,3}'<>'6' or r#>>'{values,4}'<>'1' then raise exception 'Six of seven %',r; end if;
  if round((r#>>'{values,0}')::numeric,4)<>round(11/7.0,4) or round((r#>>'{values,5}')::numeric,4)<>round(12/7.0,4)
    or round((r#>>'{values,6}')::numeric,4)<>round(1/7.0,4) then raise exception 'Net prestige calculation %',r; end if;

  set local role authenticated;
  -- Drilldown: exactly those seven missions, with the hazard loss.
  j:=public.get_my_graph_turns(2,'contract/c-graph/Solo leader',null);
  if jsonb_array_length(j)<>7 or (select count(*) from jsonb_array_elements(j) v where v->>'outcome'='success')<>6
    or (select sum((v->>'lost')::numeric) from jsonb_array_elements(j) v)<>1 or j#>>'{0,gameId}'<>saved::text then raise exception 'Contract drilldown %',j; end if;
  if jsonb_array_length(public.get_my_graph_turns(3,'contract/c-graph/Solo leader',null))<>0 then raise exception 'Table size ignored'; end if;
  if jsonb_array_length(public.get_my_graph_turns(null,'contract/c-graph/Solo leader',saved))<>7
    or jsonb_array_length(public.get_my_graph_turns(null,'contract/c-graph/Helper',saved))<>0 then raise exception 'Role or game filter'; end if;
  if jsonb_array_length(public.get_my_graph_turns(2,'gap/1/shield',null))<>1 or jsonb_array_length(public.get_my_graph_turns(2,'gap/1/damage',null))<>0
    or jsonb_array_length(public.get_my_graph_turns(2,'gap/2/shield',null))<>0 then raise exception 'Shortfall drilldown'; end if;
  if public.get_my_graph_turns(2,'radar/actions',null)#>>'{0,turn}'<>'13' then raise exception 'Radar drilldown %',public.get_my_graph_turns(2,'radar/actions',null); end if;
  if public.get_my_graph_turns(2,'nonsense',null)<>'[]'::jsonb then raise exception 'Unknown key'; end if;

  -- Timeline.
  -- Final builds: the last deck snapshot and the parts still installed, for every seat.
  r:=public.get_my_final_builds(saved);
  if r->>'you'<>'0' or r->>'nomad'<>'false' or r#>'{seats,0,cards}'<>'{"reactor":7,"miss":2,"reactorPlus":1,"w-b-sella-pelleon":1,"w-ov-io-mk8":1}'::jsonb
    or r#>'{seats,0,parts}'<>'["p-graph-passive"]'::jsonb or r#>'{seats,1,cards}'<>'{"reactor":7,"miss":3}'::jsonb or r#>'{seats,1,parts}'<>'[]'::jsonb
    or r#>>'{seats,0,won}'<>'true' then raise exception 'Final builds %',r; end if;
  r:=public.get_my_deck_timeline(saved);
  if jsonb_array_length(r->'missions')<>8 or r->>'you'<>'0' or r->>'measured'<>'true' then raise exception 'Timeline %',r; end if;
  -- Turn 5 uses the deck from before turn 5; turn 7 includes the turn-5 snapshot.
  if (r#>'{missions,2,decks,0}')<>'[0,10,0,0,0,0,0,0,0,0,0]'::jsonb or r#>>'{missions,3,decks,0,1}'<>'12' then raise exception 'Pre-mission deck %',r->'missions'; end if;
  select v into strict x from jsonb_array_elements(r->'missions') v where v->>'turn'='13';
  if x#>>'{stops,0,reason}'<>'actions' or x#>>'{stops,0,playable}'<>'2' or x->'short'<>'[["shield",1]]'::jsonb then raise exception 'Stop and shortfall %',x; end if;
  select v into strict x from jsonb_array_elements(r->'missions') v where v->>'turn'='14';
  if x->>'outcome'<>'success' or x#>>'{stops,0,seat}'<>'0' or x->'short'<>'null'::jsonb then raise exception 'Teammate completion %',x; end if;
  if (select count(*) from jsonb_array_elements(r->'changes') v where v->>'seat'='0' and v->>'kind'='bought')<>4 then raise exception 'Changes %',r->'changes'; end if;

  -- Payoff: bought turn 3; flights on 5, 7, 9... First use is the second later flight.
  r:=public.get_flight_payoff(2);
  select v into strict x from jsonb_array_elements(r->'rows') v where v->>'scope'='yours' and v->>'card'='w-b-sella-pelleon';
  if x->>'stage'<>'0' or x->'values'<>'[1,1,1,0,1,1,1,1,0,0,2,1]'::jsonb then raise exception 'Payoff %',x; end if;
  select v into strict x from jsonb_array_elements(r->'rows') v where v->>'scope'='yours' and v->>'card'='w-graph-late';
  if x->>'stage'<>'2' or x->'values'<>'[1,1,0,0,0,0,0,0,1,0,0,0]'::jsonb then raise exception 'Unused and too-late purchase %',x; end if;
  select v into strict x from jsonb_array_elements(r->'rows') v where v->>'scope'='yours' and v->>'card'='p-graph-passive';
  -- Only turn 5 shares its third, role and party size with flights (1 and 3) before the install.
  if x->>'passive'<>'true' or x#>>'{values,2}'<>'6' or x#>>'{values,3}'<>'5' or x#>>'{values,4}'<>'1' or (x#>>'{values,6}')::numeric<>1 or (x#>>'{values,7}')::numeric<>0.5 then raise exception 'Passive part %',x; end if;
  if exists(select from jsonb_array_elements(r->'rows') v where v->>'scope'='yours' and v->>'card'='w-b-ada-massa') then raise exception 'Another seat counted as yours'; end if;

  -- Combos: two crew and one passive part were active together on turn 7.
  r:=public.get_flight_combo_steps(2,1);
  if not r->'passive' @> '["p-graph-passive"]'::jsonb or not exists(select from jsonb_array_elements(r->'combos') v where jsonb_array_length(v->'cards')=3) then raise exception 'Combos %',r; end if;
  select v into strict x from jsonb_array_elements(r->'rows') v where v->>'scope'='yours' and v->>'basis'='active' and v->>'added'='w-ov-io-mk8'
    and v->'cards'='["w-b-sella-pelleon","w-ov-io-mk8"]'::jsonb;
  if x#>'{values,0}'<>'1'::jsonb or x#>'{values,1}'<>'1'::jsonb or x#>'{values,2}'<>'1'::jsonb or x#>'{values,4}'<>'1'::jsonb then raise exception 'Active comparison %',x; end if;
  select v into strict x from jsonb_array_elements(r->'rows') v where v->>'scope'='yours' and v->>'basis'='owned' and v->>'added'='w-ov-io-mk8'
    and v->'cards'='["w-b-sella-pelleon","w-ov-io-mk8"]'::jsonb;
  if (x#>>'{values,1}')::int<=1 or x#>'{values,4}'<>'0'::jsonb then raise exception 'Owned is wider than active %',x; end if;
  reset role;

  -- The same plays must still be visible after a human concedes.
  update public.games set end_reason='last_standing' where id=saved;
  update public.game_participants set concession_order=1,conceded_after_round=8,concession_reason='conceded'
    where game_id=saved and profile_id=partner;
  update private.flight_score_ledgers set concessions='[{"mode":"out","turn":18,"seat":1}]' where game_id=gid;
  if not exists(select from private.flight_graph_games(2) where game=gid)
    or public.get_my_flight_radar_game(2,gid::text)->>'selectedId' is distinct from saved::text
    or jsonb_array_length(public.get_my_graph_turns(2,'contract/c-graph/Solo leader',saved))<>7
    or not exists(select from jsonb_array_elements(public.get_flight_payoff(2)->'rows') v
      where v->>'scope'='yours' and v->>'card'='w-b-sella-pelleon')
    then raise exception 'Human concession excluded from statistics'; end if;

  -- Someone who did not play sees no game details.
  perform set_config('request.jwt.claim.sub',outsider::text,true); set local role authenticated;
  if public.get_my_final_builds(saved) is not null or public.get_my_deck_timeline(saved) is not null or public.get_my_graph_turns(2,'contract/c-graph/Solo leader',saved)<>'[]'::jsonb
    or exists(select from jsonb_array_elements(public.get_flight_payoff(2)->'rows') v where v->>'scope'='yours') then raise exception 'Another player''s game was disclosed'; end if;
  reset role;

  -- A computer turn keeps the game out of cohort charts.
  update private.table_statistics_turns set ai_mask=2 where game_id=gid and turn_no=2;
  if exists(select from private.flight_graph_games(2) where game=gid) then raise exception 'Computer play counted as human'; end if;
end $fixture$;
rollback;
