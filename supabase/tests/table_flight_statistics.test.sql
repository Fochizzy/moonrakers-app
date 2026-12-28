-- Run against a disposable schema with test.flight_statistics set to synthetic.
begin;
do $fixture$
declare
  viewer uuid := gen_random_uuid(); partner uuid := gen_random_uuid(); outsider uuid := gen_random_uuid();
  gid uuid; saved uuid; s0 uuid; s1 uuid; j int; t int; ix int; leadseat int; party jsonb; turns jsonb; missions jsonb;
  r jsonb; comparison jsonb; baseline jsonb; rowdata jsonb; fixture_games uuid[] := '{}';
begin
  if current_setting('test.flight_statistics',true) is distinct from 'synthetic' then
    raise exception 'Requires a disposable flight statistics fixture';
  end if;
  if has_function_privilege('anon','public.get_table_flight_statistics(integer)','execute')
    or has_function_privilege('authenticated','private.flight_report(integer)','execute')
    or has_function_privilege('authenticated','private.flight_deck_metrics(integer)','execute')
    or has_function_privilege('anon','public.get_table_flight_comparison(integer)','execute')
    or has_function_privilege('anon','public.get_game_outcome_comparison()','execute')
    or has_function_privilege('anon','public.get_my_game_flight_summary(uuid)','execute')
    or has_function_privilege('anon','public.get_my_card_turn_examples(integer,boolean,uuid,integer)','execute')
    or has_function_privilege('authenticated','private.flight_sample(integer,text,uuid)','execute')
    or has_function_privilege('authenticated','private.flight_report(integer,text,uuid)','execute')
    or has_function_privilege('authenticated','private.flight_deck_metrics(integer,text,uuid)','execute')
    or has_table_privilege('authenticated','private.flight_verified_seats','select') then
    raise exception 'Unexpected access to private data';
  end if;
  insert into public.profiles(id,player_name) values(viewer,'Flight Fixture A'),(partner,'Flight Fixture B'),(outsider,'Flight Fixture C');
  for j in 1..6 loop
    gid:=gen_random_uuid(); saved:=gen_random_uuid(); s0:=gen_random_uuid(); s1:=gen_random_uuid(); ix:=0;
    fixture_games:=array_append(fixture_games,gid);
    insert into public.games(id,host_profile_id,client_game_id,target_prestige,winner_profile_id,status,created_at,finished_at)
      values(saved,viewer,gid,10,viewer,'finished',now()-interval '1 hour',now());
    -- Seat 1 sat first. The viewer is original Table seat 0.
    insert into public.game_participants(id,game_id,profile_id,start_order,player_name_snapshot,is_winner)
      values(s0,saved,viewer,1,'Flight Fixture A',true),(s1,saved,partner,0,'Flight Fixture B',false);
    insert into private.table_statistics_games(game_id,version,started_at,finished_at,seat_count,first_seat,from_turn,through_turn,complete,opening_credits,report_digest)
      values(gid,1,now()-interval '1 hour',now(),2,1,0,18,true,array[2,2],decode(repeat('00',32),'hex'));
    insert into private.table_statistics_decks values(gid,0,0),(gid,1,0),(gid,0,1),(gid,1,17);
    insert into private.table_statistics_deck_cards values(gid,0,0,'reactor',7),(gid,0,0,'miss',3),
      (gid,1,0,'reactor',6),(gid,1,0,'miss',3),(gid,1,0,'w-flight-test',1),(gid,1,0,'w-pip-harrow',1),
      (gid,0,1,'reactor',7),(gid,0,1,'miss',3),
      (gid,0,1,case when j%2=0 then 'w-sh-rez-vondu' else 'w-b-ada-massa' end,1),
      (gid,0,1,case when j%2=0 then 'w-ov-io-mk8' else 'w-b-bill-bendo' end,1),
      (gid,0,1,'w-st-dibla',1),(gid,0,1,'reactorPlus',2),
      (gid,1,17,'reactor',4),(gid,1,17,'miss',3),(gid,1,17,'w-flight-test',1),(gid,1,17,'shieldX',1),
      (gid,1,17,'w-pip-harrow',1),(gid,1,17,'w-bt-finneal-lee',1),(gid,1,17,'w-st-salatar',1);
    turns:='[]'; missions:='[]';
    for t in 1..18 loop
      leadseat:=t%2;
      party:=jsonb_build_array(jsonb_build_object('seat',leadseat,'prestige',1-leadseat,'credits',2*(1-leadseat),'hazards',0,'gave',jsonb_build_object('damage',2)));
      if t=18 then party:=party||jsonb_build_array(jsonb_build_object('seat',1,'prestige',1,'credits',3,'hazards',2,'gave',jsonb_build_object('shield',1))); end if;
      missions:=missions||jsonb_build_array(jsonb_build_object('turn',t,'leader',leadseat,'mission','c-flight-test','outcome',case when leadseat=0 then 'success' else 'fail' end,'crew',party));
      turns:=turns||jsonb_build_array(jsonb_build_object('n',t,'seat',leadseat,'action','success','prestige',1,
        'helpers',case when t=18 then '[{"seat":1,"prestige":1}]'::jsonb else '[]'::jsonb end,
        'objectives',case when t=2 then '{"0":1}'::jsonb else '{}'::jsonb end,
        'losses',case when t=18 then '{"1":2}'::jsonb else '{}'::jsonb end));
      insert into private.table_statistics_turns values(gid,t,leadseat,0);
      insert into private.table_statistics_balances values(gid,t,0,4),(gid,t,1,2);
      insert into private.table_statistics_missions(game_id,mission_index,turn_no,attempt,contract_id,leader_seat,status,play_order)
        values(gid,t*3-2,t,t,'c-flight-test',leadseat,'chosen','{}'),
          (gid,t*3-1,t,t,'c-flight-test',leadseat,'ordered',case when t=18 then array[0,1] else array[leadseat] end),
          (gid,t*3,t,t,'c-flight-test',leadseat,case when leadseat=0 then 'success' else 'fail' end,'{}');
      ix:=ix+1;
      insert into private.table_statistics_events values(gid,ix,t,'decision',leadseat,'c-flight-test',1,'mission:option',false);
      if t=1 then
        insert into private.table_statistics_events values
          (gid,ix+1,t,'bought',0,'w-flight-test',3,'row:crew',false),
          (gid,ix+2,t,'bought',0,'p-flight-test',4,'row:part',false),
          (gid,ix+3,t,'objective',0,'o-private-test',1,'offered',false),
          (gid,ix+4,t,'objective',0,'o-private-test',1,'kept',false),
          (gid,ix+5,t,'event',-1,'e-policy',1,'policy',false);
        ix:=ix+5;
      elsif t=2 then
        insert into private.table_statistics_events values
          (gid,ix+1,t,'played',0,'reactor',1,'play',false),(gid,ix+2,t,'played',0,'thruster',1,'play',false),
          (gid,ix+3,t,'played',0,'w-flight-test',1,'play',false),(gid,ix+4,t,'objective',0,'o-private-test',1,'autoClaim',false),
          (gid,ix+5,t,'decision',0,'e-policy',1,'vote:for',false),(gid,ix+6,t,'decision',-1,'e-policy',1,'policy:passed',false),
          (gid,ix+7,t,'earn',0,'c-flight-test',2,'contract:leader',false),(gid,ix+8,t,'decision',0,'',1,'destination:henko',false),
          (gid,ix+9,t,'discarded',0,'w-flight-test',1,'armory:exchange',false),
          (gid,ix+10,t,'discarded',1,'w-flight-test',1,'rep:exchange',false),
          (gid,ix+11,t,'discarded',0,'p-flight-test',1,'rep:exchange',false),
          (gid,ix+12,t,'discarded',0,'w-free-test',1,'bonus:declined',false),
          (gid,ix+13,t,'gained',0,'w-free-test',1,'row:crew',false),
          (gid,ix+14,t,'bought',1,'p-zero-test',0,'row:part',false),
          (gid,ix+15,t,'decision',0,'e-second-policy',1,'vote:for',false),
          (gid,ix+16,t,'decision',1,'e-second-policy',1,'vote:against',false),
          (gid,ix+17,t,'decision',0,'e-second-policy',1,'vote:withdrawn',false),
          (gid,ix+18,t,'decision',-1,'e-second-policy',1,'policy:rejected',false);
        ix:=ix+18;
      elsif t=16 then
        insert into private.table_statistics_events values
          (gid,ix+1,t,'discarded',0,'w-free-test',1,'transfer:to1',false),
          (gid,ix+2,t,'gained',1,'w-free-test',1,'transfer:from0',false),
          (gid,ix+3,t,'replaced',1,'p-zero-test',1,'owned:part',false),
          (gid,ix+4,t,'discarded',1,'w-free-test',1,'owned:crew',false);
        ix:=ix+4;
      end if;
    end loop;
    insert into private.table_statistics_negotiations values(gid,1,18,18,0,1,'agreed',1,3,0,2,0,0,false);
    insert into private.table_statistics_hazards values(gid,1,18,18,1,'roll',2,3,null,false),(gid,2,18,18,1,'final',2,2,2,false);
    insert into public.online_game_logs(game_id,first_seat,log) values(saved,1,jsonb_build_object('v',1,'complete',true,'missions',missions,
      'cards','{"c-flight-test":{"name":"Test contract"},"w-flight-test":{"name":"Test crew"},"p-flight-test":{"name":"Passive test part"}}'::jsonb,
      'armory','[{"card":"w-flight-test","from":1,"to":1,"outcome":"bought"},{"card":"p-flight-test","from":1,"to":1,"outcome":"bought"}]'::jsonb));
    insert into private.flight_score_ledgers values(gid,turns,0,10,'[]');
    insert into private.flight_verified_seats values(gid,0,viewer);
  end loop;
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  set local role authenticated;
  r:=public.get_table_flight_statistics(2);
  if public.get_my_card_turn_examples(3,false) <> '[]'::jsonb then raise exception 'Wrong table size for examples'; end if;
  select x into strict rowdata from jsonb_array_elements(public.get_my_card_turn_examples(2,false,fixture_games[1],16)) x;
  if rowdata->>'action' <> 'Traded out' or rowdata->>'card' <> 'w-flight-test' or rowdata->>'turn' <> '2'
    or rowdata->>'own' <> 'true' or rowdata->>'mission' <> 'Test contract' or rowdata->>'outcome' <> 'success'
    then raise exception 'Incorrect focused event %',rowdata; end if;
  if public.get_my_card_turn_examples(2,true,fixture_games[1],4) <> '[]'::jsonb then raise exception 'Private draft appeared as an example'; end if;
  if (r->>'games')::int<>6 or (r->>'verified')::int<>6 then raise exception 'Roster rotation or coverage failed'; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='net' and x->>'name'='Helper';
  if rowdata#>>'{values,0}' is null or (rowdata#>>'{values,0}')::numeric<>-1 then raise exception 'Net helper payout %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='parts' and x->>'card'='p-flight-test';
  if rowdata#>>'{values,0}' is null or (rowdata->>'n')::int<8 then raise exception 'Passive rating missing %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='crew' and x->>'card'='w-flight-test';
  if rowdata#>>'{values,0}' is null then raise exception 'Crew rating missing'; end if;
  if exists(select 1 from jsonb_array_elements(r->'rows') x where x->>'section'='purchase' and x->>'card'='p-flight-test') then raise exception 'Passive part counted as unused'; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='purchase';
  if (rowdata#>>'{values,1}')::numeric is distinct from 1 or (rowdata#>>'{values,2}')::numeric is distinct from 1 then raise exception 'First direct use %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='hazards';
  if rowdata->'values' is distinct from '[12,18,12,12,12,6]'::jsonb then raise exception 'First vs final hazard values %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='late';
  if (rowdata->>'n')::int is distinct from 6 or (rowdata#>>'{values,0}')::numeric is distinct from 1 then raise exception 'Late assist %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='objectives';
  if (rowdata#>>'{values,1}')::numeric is distinct from 1 then raise exception 'Objective scoring %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='decks';
  if (rowdata#>>'{values,1}')::numeric<=0 or (rowdata#>>'{values,2}')::numeric<=0 then raise exception 'Miss fraction or opening %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='crewMarket' and x->>'card'='w-flight-test';
  if (rowdata->>'n')::int is distinct from 18 or (rowdata#>>'{values,0}')::int is distinct from 6
    or (rowdata#>>'{values,1}')::int is distinct from 12 or abs((rowdata#>>'{values,2}')::numeric-2.0/3)>0.000001
    or (rowdata#>>'{values,3}')::int is distinct from 6 or (rowdata#>>'{values,4}')::int is distinct from 6
    or (rowdata#>>'{values,6}')::int is distinct from 2 or (rowdata#>>'{values,8}')::numeric is distinct from 0.5 then
    raise exception 'Crew purchase and swap rate %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='crewMarket' and x->>'card'='w-free-test';
  if rowdata->'values' is distinct from '[0,0,null,0,0,6,1,0,0,0,0,6]'::jsonb or (rowdata->>'n')::int<>0 then raise exception 'Free take or decline counted as trade %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='partMarket' and x->>'card'='p-zero-test';
  if rowdata->'values' is distinct from '[6,0,0,0,0,0,1,1,1,0,0,6]'::jsonb then raise exception 'Discounted purchase or installed replacement misclassified %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='cardMoves' and x->>'card'='w-free-test';
  if rowdata->'values' is distinct from '[0,6,6,0,6,6]'::jsonb then raise exception 'Gifts, exchanges and removals %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='policies' and x->>'card'='e-second-policy';
  if rowdata->'values' is distinct from '[0,0,0,6]'::jsonb then raise exception 'Withdrawn ballots %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='advancedWins' and x->>'name'='Reactor +';
  if (rowdata->>'n')::int is distinct from 12 or abs((rowdata#>>'{values,0}')::numeric-1)>0.000001
    or (rowdata#>>'{values,4}')::numeric is distinct from 1 or (rowdata#>>'{values,5}')::numeric is distinct from 0
    or abs((rowdata#>>'{values,1}')::numeric-2.0/15)>0.000001 then raise exception 'Advanced association or share %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='advancedWins' and x->>'name' like 'Shield %' and x->>'name' not like '%+';
  if (rowdata#>>'{values,6}')::int is distinct from 0 or rowdata#>>'{values,0}' is not null then raise exception 'Future upgrade leaked into midgame %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='deckOutcomes' and x->>'name'='Midgame / Winners';
  if (rowdata#>>'{values,0}')::numeric is distinct from 15 or (rowdata#>>'{values,5}')::numeric is distinct from 1
    or (rowdata#>>'{values,7}')::numeric is distinct from 1 or (rowdata#>>'{values,9}')::numeric is distinct from 1
    or abs((rowdata#>>'{values,11}')::numeric-2.0/3)>0.000001 then raise exception 'Crew class counts/share %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='missionOutcomes' and x->>'name'='2-player party / Successful';
  if (rowdata->>'n')::int is distinct from 6 or (rowdata#>>'{values,0}')::numeric is distinct from 27 then raise exception 'Pooled allied mission deck %',rowdata; end if;
  select x into rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='missionLinks' and x->>'name'='Solo / All action-granting crew';
  if (rowdata#>>'{values,0}')::numeric is null or (rowdata#>>'{values,0}')::numeric<0.99 then raise exception 'Mission action crew association %',rowdata; end if;
  -- Every midgame deck has exactly one single-refund crew. Its share is
  -- smaller in winners' larger decks. Double-return crew vary in the opposite direction.
  select x into strict rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='crewActionWins' and x->>'name'='1 action only';
  if (rowdata#>>'{values,0}')::numeric is null or (rowdata#>>'{values,0}')::numeric>-.999
    or abs((rowdata#>>'{values,1}')::numeric-1.0/15)>.000001 or abs((rowdata#>>'{values,2}')::numeric-1.0/11)>.000001
    or (rowdata#>>'{values,6}')::int<>12 or rowdata#>>'{values,5}' is not null then raise exception 'One-action deck share %',rowdata; end if;
  select x into strict rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='crewActionWins' and x->>'name'='2+ actions only';
  if (rowdata#>>'{values,0}')::numeric is null or (rowdata#>>'{values,0}')::numeric<.999
    or (rowdata#>>'{values,9}')::int<>6 or (rowdata#>>'{values,10}')::int<>6 or (rowdata#>>'{values,11}')::int<>6 then raise exception 'Multi-action win link %',rowdata; end if;
  select x into strict rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='crewActionWins' and x->>'name'='Variable action return';
  if rowdata#>>'{values,0}' is not null or (rowdata#>>'{values,6}')::int<>0 then raise exception 'Late acquisition appeared at midgame %',rowdata; end if;
  select x into strict rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='missionOutcomes' and x->>'name'='2-player party / Successful';
  if (rowdata#>>'{values,15}')::numeric<>2 or abs((rowdata#>>'{values,16}')::numeric-2.0/27)>.000001
    or (rowdata#>>'{values,17}')::numeric<>2 or (rowdata#>>'{values,19}')::numeric<>1 then raise exception 'Pooled crew returns %',rowdata; end if;
  select x into strict rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='crewActionMissions' and x->>'name'='Solo / 2+ actions only';
  if (rowdata#>>'{values,0}')::numeric is null or (rowdata#>>'{values,0}')::numeric<.999 or (rowdata->>'n')::int<>102 then raise exception 'Multi-action solo missions %',rowdata; end if;
  select x into strict rowdata from jsonb_array_elements(r->'rows') x where x->>'section'='crewActionMissions' and x->>'name'='2-player party / 1 action only';
  if rowdata#>>'{values,0}' is not null or (rowdata#>>'{values,9}')::int<>0 or (rowdata#>>'{values,11}')::int<>0 then raise exception 'Missing failure comparison %',rowdata; end if;
  if jsonb_array_length(public.get_table_flight_statistics(3)->'rows')<>0 then raise exception 'Table size filter'; end if;
  comparison:=public.get_table_flight_comparison(2);
  baseline:=comparison->'global';
  select x into strict rowdata from jsonb_array_elements(public.get_my_game_flight_summary(fixture_games[1])->'rows') x where x->>'section'='crewActionWins' and x->>'name'='1 action only';
  if rowdata->>'n'<>'1' or abs((rowdata#>>'{values,1}')::numeric-1.0/15)>.000001 then raise exception 'Selected game midpoint %',rowdata; end if;
  if comparison#>>'{yours,games}'<>'6' or baseline->>'games'<>'6' then raise exception 'Personal/global coverage'; end if;
  select x into strict rowdata from jsonb_array_elements(comparison#>'{yours,rows}') x where x->>'section'='crewActionWins' and x->>'name'='1 action only';
  if (rowdata->>'n')::int<>6 or rowdata#>>'{values,0}' is not null or rowdata#>>'{values,11}'<>'0' then raise exception 'Other player counted in personal win share %',rowdata; end if;
  select x into strict rowdata from jsonb_array_elements(comparison#>'{yours,rows}') x where x->>'section'='crewMarket' and x->>'card'='w-flight-test';
  if (rowdata->>'n')::int<>12 or (rowdata#>>'{values,1}')::int<>6 then raise exception 'Seat-specific trade-outs %',rowdata; end if;
  select x into strict rowdata from jsonb_array_elements(comparison#>'{yours,rows}') x where x->>'section'='missionOutcomes' and x->>'name'='2-player party / Successful';
  if (rowdata->>'n')::int<>6 or (rowdata#>>'{values,0}')::numeric<>27 then raise exception 'Partner cards lost from personal party %',rowdata; end if;
  if exists(select 1 from jsonb_array_elements(baseline->'rows') x where x->>'section'='objectives') or baseline::text like '%Flight Fixture%' then raise exception 'Identity or private draft escaped into global aggregates'; end if;
  if public.get_game_outcome_comparison()#>>'{yours,finishes}'<>'6' or public.get_game_outcome_comparison()#>>'{global,finishes}'<>'12' then raise exception 'Wrong win-rate denominator'; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  set local role authenticated;
  comparison:=public.get_table_flight_comparison(2);
  if (comparison#>>'{yours,games}')::int<>0 or jsonb_array_length(comparison#>'{yours,rows}')<>0 or comparison->'global' is distinct from baseline or public.get_my_game_flight_summary(fixture_games[1]) is not null then raise exception 'Global depends on audience or unrelated seats leak'; end if;
  if public.get_my_card_turn_examples(2,false,fixture_games[1],16) <> '[]'::jsonb
    or public.get_my_card_turn_examples(2,true) <> '[]'::jsonb then raise exception 'Nonparticipant received card history'; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  update private.table_statistics_games set complete=false where game_id=any(fixture_games[1:2]);
  set local role authenticated;
  select x into strict rowdata from jsonb_array_elements(public.get_table_flight_statistics(2)->'rows') x
    where x->>'section'='crewActionWins' and x->>'name'='2+ actions only';
  if rowdata#>>'{values,0}' is not null or (rowdata#>>'{values,9}')::int<>4 then raise exception 'Published below five independent games %',rowdata; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',partner::text,true);
  set local role authenticated;
  if exists(select 1 from jsonb_array_elements(public.get_table_flight_statistics(2)->'rows') x where x->>'section'='objectives') then raise exception 'Private draft crossed seats'; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  set local role authenticated;
  if jsonb_array_length(public.get_table_flight_statistics(2)->'rows')<>0 then raise exception 'Unrelated viewer received data'; end if;
  reset role;
end $fixture$;

-- Ten separate three-seat games give one player five wins and five other finishes.
-- Each game has only one personal deck. Its correlation must span comparable games.
do $personal$
declare
  viewer uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  saved uuid; gid uuid; won boolean; i integer; j integer; rowdata jsonb; result jsonb;
begin
  insert into public.profiles(id,player_name) values(viewer,'Personal test'),(b,'Benchmark B'),(c,'Benchmark C');
  for i in 1..10 loop
    saved:=gen_random_uuid(); gid:=gen_random_uuid(); won:=i<=5;
    insert into public.games(id,host_profile_id,client_game_id,target_prestige,winner_profile_id,status,created_at,finished_at)
      values(saved,viewer,gid,10,case when won then viewer else b end,'finished',now(),now());
    insert into public.game_participants(id,game_id,profile_id,start_order,player_name_snapshot,is_winner)
      values(gen_random_uuid(),saved,viewer,0,'Personal test',won),(gen_random_uuid(),saved,b,1,'Benchmark B',not won),(gen_random_uuid(),saved,c,2,'Benchmark C',false);
    insert into private.table_statistics_games(game_id,version,started_at,finished_at,seat_count,first_seat,from_turn,through_turn,complete,opening_credits,report_digest)
      values(gid,1,now(),now(),3,0,0,10,true,array[2,2,2],decode(repeat('00',32),'hex'));
    for j in 0..2 loop
      insert into private.table_statistics_decks values(gid,j,0);
      insert into private.table_statistics_deck_cards values(gid,j,0,'reactor',10);
    end loop;
    insert into private.table_statistics_deck_cards values
      (gid,2,0,'thruster',1),(gid,2,0,'thrusterPlus',1),(gid,2,0,'reactorPlus',1),(gid,2,0,'reactorX',1),
      (gid,2,0,'w-st-klar',1),(gid,2,0,'w-b-lee-van-cribb',1),(gid,2,0,'w-lee-van-cribb',1),
      (gid,2,0,'w-st-namari',1),(gid,2,0,'w-kurt-bilar',1),(gid,2,0,'w-ov-anka-kramer',1),
      (gid,2,0,'w-ov-io-l1-on',1),(gid,2,0,'w-in-omnitus',1),(gid,2,0,'w-sh-jes-ofra',1);
    if won then insert into private.table_statistics_deck_cards values(gid,0,0,'w-pip-harrow',2); end if;
    insert into public.online_game_logs(game_id,first_seat,log) values(saved,0,'{"v":1,"complete":true,"missions":[],"armory":[],"cards":{}}');
  end loop;
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  set local role authenticated;
  result:=public.get_table_flight_comparison(3);
  select x into strict rowdata from jsonb_array_elements(result#>'{yours,rows}') x where x->>'section'='crewActionWins' and x->>'name'='1 action only';
  if abs((rowdata#>>'{values,0}')::numeric-1)>.000001 or rowdata#>>'{values,0}' is null or rowdata->>'n'<>'10'
    or rowdata#>>'{values,10}'<>'5' or rowdata#>>'{values,11}'<>'5' then raise exception 'Personal cross-game estimate %',rowdata; end if;
  select x into strict rowdata from jsonb_array_elements(result#>'{yours,rows}') x where x->>'section'='crewDrawWins' and x->>'name'='1 draw only';
  if rowdata#>>'{values,0}' is null or abs((rowdata#>>'{values,0}')::numeric-1)>.000001 then raise exception 'Draw in personal wins %',rowdata; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',c::text,true);
  set local role authenticated;
  result:=public.get_table_flight_comparison(3);
  for rowdata in select x from jsonb_array_elements(result#>'{yours,rows}') x where x->>'section'='crewDrawWins' loop
    if abs((rowdata#>>'{values,2}')::numeric*23 - case rowdata->>'name'
        when '1 draw only' then 1 when '2+ draws only' then 3 when 'Variable card draw' then 2
        when 'Crew without card draw' then 3 when 'Crew drawing on play' then 3 when 'Conditional draw crew' then 3
        when 'All draw-capable cards' then 9 when 'All action-granting cards' then 17
        when 'Crew capable of actions and draw' then 2 end)>.000001 then raise exception 'Draw source classification %',rowdata; end if;
  end loop;
  select x into strict rowdata from jsonb_array_elements(result#>'{yours,rows}') x where x->>'section'='drawBalanceWins' and x->>'name'='More action sources';
  if rowdata->>'n'<>'10' then raise exception 'Action and draw balance %',rowdata; end if;
  select x into strict rowdata from jsonb_array_elements(result#>'{yours,rows}') x
    where x->>'section'='strategyEngineGame' and x->>'name'='1/2';
  if rowdata->>'n'<>'10' or rowdata->'values'<>'[1,2,0,10]'::jsonb then raise exception 'Same-deck action/draw pair %',rowdata; end if;
  reset role;
end $personal$;
do $decisions$
declare
  viewer uuid; gid uuid; saved uuid; j jsonb; r jsonb; g jsonb; radar jsonb;
begin
  select p.id into strict viewer from public.profiles p where p.player_name='Flight Fixture A';
  select game.client_game_id,game.id into strict gid,saved from public.games game
    join private.table_statistics_games metrics on metrics.game_id=game.client_game_id and metrics.complete
    where game.host_profile_id=viewer and exists(select from private.table_statistics_decks d where d.game_id=game.client_game_id)
    order by game.id limit 1;
  insert into private.table_statistics_events values
    (gid,15000,2,'decision',0,'c-flight-test',2,'stop:hand',false),
    (gid,15001,2,'decision',0,'c-flight-test',0,'stopHand:hand',false),
    (gid,15002,3,'decision',1,'c-flight-test',1,'short:damage',false),
    (gid,15003,4,'decision',0,'w-b-sella-pelleon',1,'effect:use',false),
    (gid,15004,4,'decision',0,'w-b-sella-pelleon',2,'effect:draw',false),
    (gid,15005,4,'decision',0,'w-b-sella-pelleon',1,'effect:drawPlayed',false),
    (gid,15006,4,'decision',0,'w-b-sella-pelleon',1,'effect:actions',false),
    (gid,15007,5,'decision',0,'p-test-old',1,'refill:p-test-new',false),
    (gid,15008,5,'discarded',0,'p-test-old',1,'armory:exchange',false),
    (gid,15009,5,'stock',-1,'p-test-old',-1,'row:part',false),
    (gid,15010,5,'stock',-1,'p-test-new',1,'row:part',false),
    (gid,15011,6,'bought',1,'p-test-new',4,'row:part',false),
    (gid,15012,6,'stock',-1,'p-test-new',-1,'row:part',false),
    (gid,15013,7,'discarded',0,'w-test-old',1,'rep:exchange',false),
    (gid,15014,7,'stock',-1,'w-test-old',-1,'row:crew',false),
    (gid,15015,7,'stock',-1,'w-test-new',1,'row:crew',false),
    (gid,15016,7,'gained',0,'w-test-new',1,'row:crew',false),
    (gid,15017,7,'stock',-1,'w-test-new',-1,'row:crew',false);
  if has_function_privilege('anon','public.get_flight_decision_radar(integer)','execute') or
    has_function_privilege('authenticated','private.flight_decision_rows(integer,text,uuid)','execute') then raise exception 'Decision data grants'; end if;
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  j:=private.flight_decision_rows(null,'yours',saved);g:=private.flight_decision_rows(null,'global',saved);
  if exists(select from jsonb_array_elements(g) x where x ? 'turns') then raise exception 'Global turn disclosure'; end if;
  select x into strict r from jsonb_array_elements(j) x where x->>'section'='turnStops' and x->>'name' like 'Actions left%';
  if (r#>>'{values,0}')::numeric<>1 or r#>>'{turns,0,gameId}'<>saved::text or r#>>'{turns,0,turn}'<>'2' then raise exception 'Stop %',r; end if;
  if exists(select from jsonb_array_elements(j) x where x->>'section'='missionShortfalls') then raise exception 'Shortfall attributed to nonparticipant'; end if;
  select x into strict r from jsonb_array_elements(g) x where x->>'section'='missionShortfalls' and x->>'name' like '%One unit';
  if (r#>>'{values,3}')::numeric<>1 then raise exception 'Failure margin %',r; end if;
  select x into strict r from jsonb_array_elements(j) x where x->>'section'='cardEffects' and x->>'card'='w-b-sella-pelleon';
  if (r#>>'{values,4}')::numeric<>0.5 or r#>>'{values,1}'<>'1' then raise exception 'Resolved draw %',r; end if;
  select x into strict r from jsonb_array_elements(j) x where x->>'section'='armoryRefills' and x->>'relatedCard'='p-test-new';
  if r#>>'{values,1}'<>'1' or (r#>>'{values,5}')::numeric<>1 then raise exception 'Another seat claimed refill %',r; end if;
  select x into strict r from jsonb_array_elements(j) x where x->>'section'='armoryRefills' and x->>'relatedCard'='w-test-new';
  if r#>>'{values,0}'<>'1' or (r#>>'{values,5}')::numeric<>0 then raise exception 'Same-turn legacy refill %',r; end if;
  select x into strict r from jsonb_array_elements(j) x where x->>'section'='upgradeCopies' and x->>'card'='reactorPlus' and x->>'name' like '%2+ copies';
  if (r#>>'{values,0}')::numeric<>1 or r#>>'{values,4}'<>'1' or (r#>>'{values,6}')::int=0 then raise exception 'Midgame cohort %',r; end if;
  select x into strict r from jsonb_array_elements(j) x where x->>'section'='upgradeCopies' and x->>'card'='reactorPlus' and x->>'name' like '%1 copy';
  if r->>'n'<>'0' or r#>'{values,0}'<>'null'::jsonb then raise exception 'Missing copy bucket %',r; end if;
  set local role authenticated;
  radar:=public.get_flight_decision_radar(2);
  if radar#>'{yours,hand}'<>'[1,1,1]'::jsonb or radar#>'{yours,drawn}'<>'[1,2,1]'::jsonb or (radar->'yours')?'short'
    or radar#>'{global,short}'<>'[1,1,1]'::jsonb then raise exception 'Radar scopes %',radar; end if;
  r:=public.get_my_flight_radar_game(2,saved::text);
  if r->>'selectedId' is distinct from saved::text or r#>'{samples,hand}' is distinct from '[1,1,1]'::jsonb
    or r#>'{samples,drawn}' is distinct from '[1,2,1]'::jsonb or (r->'samples')?'short'
    or not exists(select from jsonb_array_elements(r->'games') x where x->>'id'=saved::text and x->>'size'='2')
    then raise exception 'Selected-seat radar %',r; end if;
  if public.get_my_flight_radar_game(2,gid::text)->>'selectedId' is distinct from saved::text
    or public.get_my_flight_radar_game(3,saved::text)->>'selectedId' is not null
    or public.get_my_flight_radar_game(2,'unavailable')->'samples' is distinct from '{}'::jsonb
    then raise exception 'Radar game selection'; end if;
  r:=public.get_my_flight_radar_game(2,null);
  if r->>'selectedId' is distinct from r#>>'{games,0,id}' then raise exception 'Latest eligible game'; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  set local role authenticated;
  r:=public.get_my_flight_radar_game(2,saved::text);
  if r is distinct from '{"games":[],"selectedId":null,"samples":{}}'::jsonb then raise exception 'Other seat radar disclosure'; end if;
  reset role;
  if has_function_privilege('anon','public.get_my_flight_radar_game(integer,text)','execute')
     or has_function_privilege('anon','private.my_flight_radar_game(integer,text)','execute')
     then raise exception 'Unexpected public radar access'; end if;
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  if private.flight_share_band(0,10)<>0 or private.flight_share_band(1,10)<>1 or private.flight_share_band(2,10)<>2
    or private.flight_share_band(3,10)<>3 or has_function_privilege('authenticated','private.flight_share_band(numeric,numeric)','execute')
    then raise exception 'Share bin bounds or privileges'; end if;
  insert into private.table_statistics_events values
    (gid,15200,5,'decision',1,'c-flight-test',1,'short:shield',false),
    (gid,15201,5,'decision',1,'c-flight-test',1,'short:damage',false),
    (gid,15202,7,'decision',1,'c-flight-test',2,'short:shield',false),
    (gid,15203,9,'decision',1,'c-flight-test',1,'short:shield',false),
    (gid,15204,6,'bought',0,'w-b-ada-massa',6,'row:crew',false),
    (gid,15205,7,'bought',0,'w-b-ada-massa',6,'row:crew',false),
    (gid,15206,12,'bought',1,'w-b-ada-massa',6,'row:crew',false),
    (gid,15207,13,'bought',1,'w-b-ada-massa',6,'row:crew',false),
    (gid,15208,18,'gained',0,'w-b-ada-massa',1,'row:crew',false);
  j:=private.flight_decision_rows(null,'yours',saved); g:=private.flight_decision_rows(null,'global',saved);
  select x into strict r from jsonb_array_elements(g) x where x->>'section'='strategyShortParty' and x->>'name'='1';
  if r->>'n'<>'4' then raise exception 'Every measured failure is in the denominator %',r; end if;
  select x into strict r from jsonb_array_elements(g) x where x->>'section'='strategyShortContract' and x->>'name'='shield';
  if r->>'n'<>'1' or r->>'card'<>'c-flight-test' or r->'values'<>'[1]'::jsonb then raise exception 'Exact one shield and contract %',r; end if;
  if exists(select from jsonb_array_elements(j) x where x->>'section' in ('strategyShortContract','strategyShortParty')
      or (x->>'section'='strategyPaid' and x->>'card'='w-b-ada-massa' and x->>'name'='2')) then raise exception 'Other seat or free gain counted'; end if;
  select x into strict r from jsonb_array_elements(j) x where x->>'section'='strategyStageCoverage' and x->>'name'='2';
  if r->>'n'<>'1' then raise exception 'Covered stage with no personal purchase %',r; end if;
  select x into strict r from jsonb_array_elements(g) x where x->>'section'='strategyPaid' and x->>'card'='w-b-ada-massa' and x->>'name'='1';
  if r->>'n'<>'2' then raise exception 'Middle-stage purchases %',r; end if;
  select x into strict r from jsonb_array_elements(j) x where x->>'section'='strategyPaid' and x->>'card'='w-b-ada-massa' and x->>'name'='0';
  if r->>'n'<>'1' then raise exception 'Inclusive stage boundary %',r; end if;
  j:=private.flight_deck_metrics(null,'yours',saved); g:=private.flight_deck_metrics(null,'global',saved);
  if (select sum((x->>'n')::int) from jsonb_array_elements(j) x where x->>'section'='strategyEngineMission')<>9
    or (select sum((x->>'n')::int) from jsonb_array_elements(g) x where x->>'section'='strategyEngineMission')<>18
    then raise exception 'One pre-launch party per mission'; end if;
  if not exists(select from jsonb_array_elements(g) x where x->>'section'='strategyEngineMission' and (x->>'n')::int>1)
    or exists(select from jsonb_array_elements(g) x where x->>'section'='strategyEngineMission' and (x#>>'{values,3}')::int is distinct from 1)
    then raise exception 'A game must count only once per mission deck mix'; end if;
end $decisions$;

rollback;
