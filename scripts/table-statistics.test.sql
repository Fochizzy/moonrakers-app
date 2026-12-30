-- Only in a fresh, disposable synthetic database. Run this and the migration
-- inside a rollback-only transaction with test.table_statistics_fixture set
-- to 'synthetic'. Use the companion migrations and a local auth.uid() stub
-- reading request.jwt.claim.sub. All identities and approvals are synthetic.
do $test$
declare
  game uuid := gen_random_uuid();
  partial_game uuid := gen_random_uuid();
  opened timestamptz := '2026-01-04 20:00:00+00';
  finished timestamptz := '2026-01-04 21:04:00+00';
  rpc text := 'public.record_table_statistics(uuid,timestamptz,timestamptz,integer,jsonb)';
  report jsonb := '{
    "v":1, "from":0, "through":2, "seats":3, "complete":true,
    "opening":[5,5,5],"turns":[[1,2,4,7,5,5],[2,0,4,4,5,5]],
    "missions":[
      [1,1,"c-one",2,"chosen",[]],[1,1,"c-one",2,"withdraw",[]],
      [1,2,"c-two",2,"chosen",[]],[1,2,"c-two",2,"ordered",[1,2,0]],[1,2,"c-two",2,"success",[]],
      [2,3,"c-three",0,"chosen",[]],[2,3,"c-three",0,"contest",[0,2]],[2,3,"c-three",0,"fail",[]],
      [2,4,"c-four",0,"chosen",[]],[2,4,"c-four",0,"launch",[0]],[2,4,"c-four",0,"interrupted",[]]
    ],
    "negotiations":[
      [1,1,2,1,"offer",1,1,0,1,0,0,true],[1,1,1,1,"decline",0,0,0,0,0,0,false],
      [1,1,2,1,"withdraw",0,0,0,0,0,0,true],[1,2,1,1,"propose",1,1,0,2,0,0,false],
      [1,2,2,1,"counter",2,1,0,1,0,0,true],[1,2,1,1,"accept",2,1,0,1,0,0,false],
      [1,2,0,0,"pass",0,0,0,0,0,0,false],[1,2,2,1,"agreed",2,1,0,1,0,0,true],
      [1,2,2,2,"retain",1,2,3,4,5,6,true],[2,3,0,2,"replace",0,0,0,0,0,0,false],
      [2,3,2,2,"passTurn",0,0,0,0,0,0,true]
    ],
    "hazards":[
      [1,2,1,"roll",2,2,null,false],[1,2,1,"change",2,1,null,false],
      [1,2,1,"final",2,1,0,false],[2,3,2,"final",3,2,1,true],[2,4,0,"interrupted",1,1,null,false]
    ],
    "events":[
      [0,"stock",-1,"",0,"deck:part",false],
      [0,"stock",-1,"reactor",4,"deck:actions",false],
      [1,"played",2,"reactor",2,"mission:effect",true],
      [1,"earn",0,"",2,"contract:helper",false],
      [1,"bought",2,"crew-12",0,"armory:crew",true],
      [2,"spend",0,"reactor",-3,"armory:upgrade",false],
      [2,"stock",-1,"reactor",-1,"deck:actions",false],
      [2,"gained",0,"reactor",1,"upgrade",false],
      [2,"discarded",0,"thruster",-1,"upgrade",false],
      [2,"replaced",1,"crew-25",1,"armory:crew",false],
      [2,"event",-1,"event-33",1,"event:reveal",false],
      [2,"decision",-1,"event-33",0,"event:skip",false],
      [2,"decision",2,"event-33",1,"event:vote",true],
      [2,"objective",1,"objective-2",1,"objective:claim",false]
    ],
    "decks":[[0,0,{"thruster":1}],[0,1,{}],[0,2,{"reactor":2}],
             [1,2,{"reactor":2,"crew-12":1}],[2,0,{"reactor":1}],[2,2,{}]]
  }';
  partial_report jsonb := '{"v":1,"from":4,"through":8,"seats":2,"complete":false,
    "opening":[0,7],"turns":[[4,0,0,0,7]],"events":[[3,"stock",-1,"",40,"deck:crew",false],
      [4,"decision",0,"",1,"destination:henko",false],[4,"decision",0,"c-x",1,"mission:credits",false]],
    "missions":[[4,7,"c-early",0,"chosen",[]],[4,7,"c-early",0,"success",[]],[5,8,"c-cut",1,"chosen",[]]],
    "negotiations":[[5,8,1,0,"offer",10000,0,0,0,0,0,false]],"hazards":[[4,7,1,"final",2,2,0,false]],
    "decks":[[3,0,{}],[3,1,{"pilot":1}]]}';
  received jsonb;
  original_tid tid;
  invalid jsonb;
  relation record;
  table_count int := 0;
  view_count int := 0;
  rejections int := 0;
begin
  if current_setting('test.table_statistics_fixture',true) is distinct from 'synthetic'
    or exists (select 1 from private.table_statistics_games)
    or exists (select 1 from public.games) then
    raise exception 'Requires an empty, isolated statistics fixture';
  end if;

  if has_function_privilege('authenticated',rpc,'execute') or has_function_privilege('anon',rpc,'execute')
    or not has_function_privilege('service_role',rpc,'execute')
    or has_function_privilege('authenticated','private.table_stat_integer(jsonb,integer,integer)','execute')
    then raise exception 'Unexpected RPC grants'; end if;
  for relation in
    select oid, relname, relkind, relrowsecurity, reloptions from pg_class
    where relnamespace='private'::regnamespace and relname like 'table_statistics_%' and relkind in ('r','v')
  loop
    if has_table_privilege('anon',relation.oid,'SELECT,INSERT,UPDATE,DELETE')
       or has_table_privilege('authenticated',relation.oid,'SELECT,INSERT,UPDATE,DELETE')
       or has_table_privilege('service_role',relation.oid,'SELECT,INSERT,UPDATE,DELETE')
       then raise exception 'Direct grants on %',relation.relname; end if;
    if relation.relkind = 'r' then
      table_count := table_count+1;
      if not relation.relrowsecurity then raise exception 'Missing RLS'; end if;
    else
      view_count := view_count+1;
      if ('security_invoker=true' = any(relation.reloptions)) is not true then
        raise exception 'Missing invoker rights';
      end if;
    end if;
  end loop;
  if table_count <> 10 or (current_setting('server_version_num')::int >= 150000 and view_count <> 4)
    then raise exception 'Statistics relations missing'; end if;
  begin
    set local role authenticated;
    perform public.record_table_statistics(game,opened,finished,2,report);
    reset role;
    raise exception 'Ordinary user wrote statistics';
  exception when insufficient_privilege then null; end;
  begin
    set local role anon;
    perform public.record_table_statistics(game,opened,finished,2,report);
    reset role;
    raise exception 'Anonymous user wrote statistics';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS nine private RLS tables, % invoker views, no client grants, both RPC denials',view_count;

  -- Exercise the established companion save, including its participant
  -- authorization and round metadata, with no Table receipt or statistics.
  declare
    host_id uuid := gen_random_uuid();
    other_id uuid := gen_random_uuid();
    draft uuid := gen_random_uuid();
    saved uuid;
    payload jsonb;
  begin
    insert into public.profiles(id,player_name) values(host_id,'ManualA'),(other_id,'ManualB');
    insert into private.player_add_authorizations(host_profile_id,draft_id,subject_profile_id,expires_at)
    values(host_id,draft,other_id,now()+interval '1 hour');
    payload := jsonb_build_object(
      'host_profile_id',host_id,'client_game_id',draft,'winner_profile_id',host_id,
      'target_prestige',10,'end_reason','played_out',
      'participants',jsonb_build_array(
        jsonb_build_object('profile_id',host_id,'start_order',0,'player_name_snapshot','ManualA',
          'total_prestige',10,'direct_prestige',10,'contracts',1,'score',15),
        jsonb_build_object('profile_id',other_id,'start_order',1,'player_name_snapshot','ManualB',
          'total_prestige',2,'direct_prestige',2,'score',2)),
      'rounds',jsonb_build_array(
        jsonb_build_object('participant_id',host_id,'round_index',0,'prestige',10,'contracts',1,'meta_type','main'),
        jsonb_build_object('participant_id',other_id,'round_index',1,'prestige',2,'contracts',0,'meta_type','main')));
    perform set_config('request.jwt.claim.sub',host_id::text,true);
    set local role authenticated;
    saved := public.save_completed_game_v2(payload);
    reset role;
    perform set_config('request.jwt.claim.sub','',true);
    set constraints all immediate;
    if not exists (select 1 from public.games where id=saved and client_game_id=draft
                   and winner_profile_id=host_id and status='finished')
      or (select count(*) from public.game_participants where game_id=saved) <> 2
      or (select count(*) from public.game_rounds where game_id=saved) <> 2
      or exists (select 1 from private.player_add_authorizations where draft_id=draft)
      or exists (select 1 from private.table_statistics_games)
      then raise exception 'In-person save must work independently of Table statistics'; end if;
    raise notice 'PASS in-person authenticated save, two participants and rounds, approval consumed, no Table statistics';
  end;

  set local role service_role;
  received := public.record_table_statistics(game,opened,finished,2,report);
  reset role;
  select ctid into original_tid from private.table_statistics_games where game_id=game;
  if received is distinct from jsonb_build_object('recorded',true,'gameId',game)
    or (select count(*) from public.games) <> 1
    or exists (select 1 from public.games where client_game_id=game)
    or (select opening_credits from private.table_statistics_games where game_id=game) is distinct from array[5,5,5]
    or (select count(*) from private.table_statistics_balances where game_id=game) <> 6
    or (select count(*) from private.table_statistics_turns where game_id=game and ai_mask=4) <> 2
    or (select count(*) from private.table_statistics_events where game_id=game) <> 14
    or (select array_agg(kind order by event_index) from private.table_statistics_events
        where game_id=game and event_index>10) is distinct from array['event','decision','decision','objective']
    or not exists (select 1 from private.table_statistics_events where game_id=game and event_index=13
                   and card_id='event-33' and source='event:vote' and amount=1 and ai and seat=2)
    or not exists (select 1 from private.table_statistics_events where game_id=game and event_index=3
                   and amount=2 and kind='played' and seat=2 and ai)
    or not exists (select 1 from private.table_statistics_events where game_id=game and event_index=5
                   and amount=0 and kind='bought' and seat=2)
    then raise exception 'Lost an observation or created a game'; end if;
  if view_count=3 then
    if (select count(*) from private.table_statistics_played_cards) <> 1
      or (select count(*) from private.table_statistics_supply) <> 7
      or (select sum(amount) from private.table_statistics_credit_flow) <> -1
      then raise exception 'Wrong event partition'; end if;
  end if;

  if (select array_agg(status order by mission_index) from private.table_statistics_missions where game_id=game)
       is distinct from array['chosen','withdraw','chosen','ordered','success','chosen','contest','fail','chosen','launch','interrupted']
    or (select play_order from private.table_statistics_missions where game_id=game and status='ordered')
       is distinct from array[1,2,0]
    or not exists (
      select 1 from private.table_statistics_negotiations n join private.table_statistics_missions m
        on (m.game_id,m.chosen_attempt,m.turn_no)=(n.game_id,n.attempt,n.turn_no)
      where n.game_id=game and n.negotiation_index=9 and n.action='retain' and n.ai
        and n.actor_seat=2 and n.helper_seat=2 and m.contract_id='c-two'
        and array[n.prestige,n.credits,n.bonus,n.dice,n.rep,n.proto]=array[1,2,3,4,5,6])
    or (select array_agg(unblocked order by hazard_index) from private.table_statistics_hazards where game_id=game)
       is distinct from array[null,null,0,1,null]::integer[]
    then raise exception 'Mission, terms or hazard mismatch'; end if;
  raise notice 'PASS choice, withdrawal, ordered/contest/default launches, outcomes, negotiated terms and settled hazards';

  -- Latest snapshot covers turns with no change. An explicit empty snapshot
  -- ends the prior composition, even when there are no corresponding cards.
  if not exists (
    select 1 from private.table_statistics_deck_cards c where c.game_id=game and c.seat=0 and c.card_id='thruster'
      and c.turn_no=(select max(d.turn_no) from private.table_statistics_decks d
                     where d.game_id=game and d.seat=0 and d.turn_no<=1)
  ) or not exists (
    select 1 from private.table_statistics_decks d left join private.table_statistics_deck_cards c
      using (game_id,seat,turn_no)
    where d.game_id=game and d.seat=2 and d.turn_no=2 and c.card_id is null
  ) then raise exception 'Deck timeline mismatch'; end if;
  raise notice 'PASS unregistered game, seat balances, chronological plays and flows, opening stock, free purchase, sparse and empty decks';
  raise notice 'PASS event reveal, automatic skip, AI vote and objective in chronological order';

  if public.record_table_statistics(game,opened,finished,2,report) is distinct from received
    or original_tid is distinct from (select ctid from private.table_statistics_games where game_id=game)
    then raise exception 'Retry rewrote the report'; end if;
  begin
    perform public.record_table_statistics(game,opened,finished,2,jsonb_set(report,'{opening,0}','9'));
    raise exception 'Accepted changed report';
  exception when unique_violation then null; end;
  begin
    perform public.record_table_statistics(game,opened,finished+interval '1 second',2,report);
    raise exception 'Accepted changed finish';
  exception when unique_violation then null; end;
  perform public.record_table_statistics(partial_game,opened,finished,0,partial_report);
  perform public.record_table_statistics(gen_random_uuid(),opened,finished,0,
    jsonb_set(partial_report,'{turns}','[]'));
  if not exists (select 1 from private.table_statistics_games where game_id=partial_game
    and not complete and from_turn=4 and through_turn=8)
    then raise exception 'Missing partial coverage'; end if;
  raise notice 'PASS exact retry without rewrite, changed report and timestamp refused, truncated and empty partial reports';

  for invalid in select bad from (values
    (jsonb_set(report,'{events,0}','[0,"decision",0,"",1,"sorelia:coverage",false]')),
    (jsonb_set(report,'{events,1}','[0,"decision",-1,"",1,"sorelia:coverage",false]')),
    (report - 'missions'), (report - 'negotiations'), (report - 'hazards'),
    (report || '{"missions":null}'::jsonb), (report || '{"negotiations":{}}'::jsonb),
    (report || '{"hazards":false}'::jsonb),
    (jsonb_set(report,'{missions}',(select jsonb_agg(0) from generate_series(1,20001)))),
    (jsonb_set(report,'{negotiations}',(select jsonb_agg(0) from generate_series(1,20001)))),
    (jsonb_set(report,'{hazards}',(select jsonb_agg(0) from generate_series(1,20001)))),
    (report #- '{missions,0,5}'), (report #- '{negotiations,0,11}'), (report #- '{hazards,0,7}'),
    (jsonb_set(report,'{missions,0,1}','0')),
    (jsonb_set(report,'{missions,0,1}','20001')),
    (jsonb_set(report,'{missions,0,2}','"bad contract"')),
    (jsonb_set(report,'{missions,0,3}','3')),
    (jsonb_set(report,'{missions,0,4}','"launch"')),
    (jsonb_set(report,'{missions,1,4}','"unknown"')),
    (jsonb_set(report,'{missions,2,1}','1')),
    (jsonb_set(report,'{missions,3,0}','2')),
    (jsonb_set(report,'{missions,3,2}','"c-other"')),
    (jsonb_set(report,'{missions,3,3}','1')),
    (jsonb_set(report,'{missions,3,5}','[2,2]')),
    (jsonb_set(report,'{missions,3,5}','[0,1]')),
    (jsonb_set(report,'{missions,3,5}','[2,3]')),
    (jsonb_set(report,'{missions,3,5}','[2,"1"]')),
    (jsonb_set(report,'{missions,3,5}','[]')),
    (jsonb_set(report,'{missions,4,5}','[2]')),
    (jsonb_set(report,'{missions,4}',report#>'{missions,3}')),
    (jsonb_set(report,'{negotiations,0,0}','2')),
    (jsonb_set(report,'{negotiations,0,1}','5')),
    (jsonb_set(report,'{negotiations,0,2}','-1')),
    (jsonb_set(report,'{negotiations,0,3}','3')),
    (jsonb_set(report,'{negotiations,0,4}','"chat"')),
    (jsonb_set(report,'{negotiations,0,5}','10001')),
    (jsonb_set(report,'{negotiations,0,6}','-1')),
    (jsonb_set(report,'{negotiations,0,7}','"1"')),
    (jsonb_set(report,'{negotiations,0,8}','2.5')),
    (jsonb_set(report,'{negotiations,0,9}','null')),
    (jsonb_set(report,'{negotiations,0,10}','false')),
    (jsonb_set(report,'{negotiations,0,11}','1')),
    (jsonb_set(report,'{hazards,4,1}','5')),
    (jsonb_set(report,'{hazards,0,2}','3')),
    (jsonb_set(report,'{hazards,0,3}','"settled"')),
    (jsonb_set(report,'{hazards,0,4}','-1')),
    (jsonb_set(report,'{hazards,0,5}','10001')),
    (jsonb_set(report,'{hazards,0,6}','0')),
    (jsonb_set(report,'{hazards,2,6}','null')),
    (jsonb_set(report,'{hazards,2,6}','10001')),
    (jsonb_set(report,'{hazards,0,7}','"true"')),
    (report || '{"name":"not-a-field"}'::jsonb),
    (report || '{"v":2}'::jsonb),
    (report || '{"seats":"3"}'::jsonb),
    (report || '{"complete":1}'::jsonb),
    (report || '{"opening":[1,2]}'::jsonb),
    (report || '{"through":1001}'::jsonb),
    (report || '{"turns":[[1,0,1,1,1,1]]}'::jsonb),
    (jsonb_set(report,'{opening,1}','-1')),
    (jsonb_set(report,'{turns,1,0}','1')),
    (jsonb_set(report,'{turns,0,2}','8')),
    (jsonb_set(report,'{turns,0,3}','2.5')),
    (jsonb_set(report,'{decks,0,2}','{"space in key":1}')),
    (jsonb_set(report,'{decks,0,2}','{"reactor":0}')),
    (jsonb_set(report,'{decks,1,1}','0')),
    (report #- '{decks,1}'),
    (jsonb_set(report,'{events,0,2}','0')),
    (jsonb_set(report,'{events,2,1}','"chat"')),
    (jsonb_set(report,'{events,2,3}','""')),
    (jsonb_set(report,'{events,2,3}','"not a card"')),
    (jsonb_set(report,'{events,2,5}','"bad source"')),
    (jsonb_set(report,'{events,2,6}','0')),
    (jsonb_set(report,'{events,2,2}','3')),
    (jsonb_set(report,'{events,2,2}','-1')),
    (jsonb_set(report,'{events,3,4}','-1')),
    (jsonb_set(report,'{events,5,4}','1')),
    (jsonb_set(report,'{events,9,0}','1')),
    (jsonb_set(report,'{events,9,4}','1000001')),
    (jsonb_set(report,'{events,10,2}','0')),
    (jsonb_set(report,'{events,10,3}','""')),
    (jsonb_set(report,'{events,10,4}','2')),
    (jsonb_set(report,'{events,11,4}','-1')),
    (jsonb_set(report,'{events,12,2}','3')),
    (jsonb_set(report,'{events,12,3}','""')),
    (jsonb_set(report,'{events,13,2}','-1')),
    (jsonb_set(report,'{events,13,3}','""')),
    (jsonb_set(report,'{events,13,4}','0')),
    (jsonb_set(report,'{events,9,5}',to_jsonb(repeat('x',81)))),
    (jsonb_set(report,'{events}',(select jsonb_agg(report#>'{events,0}') from generate_series(1,20001)))),
    (jsonb_set(report,'{events,9,3}',to_jsonb(repeat('x',1048576))))
  ) as malformed(bad) loop
    begin
      perform public.record_table_statistics(gen_random_uuid(),opened,finished,2,invalid);
      raise exception 'Malformed statistics accepted at case %',rejections+1;
    exception when invalid_parameter_value or check_violation or unique_violation or foreign_key_violation then
      rejections := rejections+1;
    end;
  end loop;
  if (select count(*) from private.table_statistics_games) <> 3
    or (select count(*) from private.table_statistics_missions) <> 17
    or (select count(*) from private.table_statistics_negotiations) <> 13
    or (select count(*) from private.table_statistics_hazards) <> 7
    or (select count(*) from private.table_statistics_events) <> 20
    or not exists (select 1 from private.table_statistics_events where game_id=partial_game
                   and source='destination:henko' and seat=0 and kind='decision' and card_id='')
    or not exists (select 1 from private.table_statistics_events where game_id=partial_game
                   and source='mission:credits' and seat=0 and kind='decision' and card_id='c-x')
    or (select count(*) from private.table_statistics_balances) <> 8
    or (select count(*) from private.table_statistics_decks) <> 10
    then raise exception 'Partial rows persisted after failure'; end if;
  raise notice 'PASS % malformed reports rejected, no partial writes',rejections;

  game := gen_random_uuid();
  perform public.record_table_statistics(game,opened,finished,2,
    jsonb_insert(report,'{events,0}','[0,"decision",-1,"",1,"sorelia:coverage",false]'));
  if not exists (select from private.table_statistics_events where game_id=game and event_index=1
      and source='sorelia:coverage' and turn_no=0 and seat=-1)
    then raise exception 'Missing Nomad coverage marker'; end if;

  -- Objective lifecycle observations never contain private text or a hand.
  game := gen_random_uuid();
  perform public.record_table_statistics(game,opened,finished,2,jsonb_set(report,'{events}','[
    [1,"objective",0,"objective-a",1,"offered",false],
    [1,"objective",0,"objective-b",1,"offered",false],
    [1,"objective",0,"objective-a",1,"kept",false],
    [1,"objective",0,"objective-b",1,"declined",false],
    [2,"objective",0,"objective-a",1,"claim",false],
    [2,"objective",2,"objective-c",1,"autoClaim",true]]'));
  if (select array_agg(source order by event_index) from private.table_statistics_events
      where game_id=game and kind='objective') is distinct from
      array['offered','offered','kept','declined','claim','autoClaim']
    then raise exception 'Missing objective observation'; end if;
  raise notice 'PASS opening objective offers, kept and declined choices, manual and automatic claims';
  raise notice 'ALL TESTS PASSED';
end;
$test$;
