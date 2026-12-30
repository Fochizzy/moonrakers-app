-- Synthetic fixture for an isolated PostgreSQL single-user database only.
-- Run within a rollback-only transaction after loading the migration. Set
-- the test.table_registration_fixture session flag only in an empty test DB.
do $$
begin
  if current_setting('test.table_registration_fixture', true) is distinct from 'synthetic'
    or exists (select 1 from public.profiles) or exists (select 1 from public.games) then
    raise exception 'Use an empty synthetic fixture';
  end if;
end;
$$;

create function pg_temp.fail_late_refresh() returns trigger language plpgsql as $$
begin
  if new.key = 'elo_leaderboard' and current_setting('test.fail_elo', true) = 'yes' then
    raise exception 'Injected Elo failure';
  end if;
  return new;
end;
$$;

create trigger fail_late_refresh before insert or update on public.global_stats_rollups
  for each row execute function pg_temp.fail_late_refresh();

do $test$
declare
  a uuid := '10000000-0000-4000-8000-000000000001';
  b uuid := '10000000-0000-4000-8000-000000000002';
  c uuid := '10000000-0000-4000-8000-000000000003';
  guest uuid := '10000000-0000-4000-8000-000000000004';
  gid uuid := '20000000-0000-4000-8000-000000000001';
  second_id uuid := '20000000-0000-4000-8000-000000000002';
  ai_id uuid := '20000000-0000-4000-8000-000000000003';
  started timestamptz := '2025-03-31T23:50:00Z';
  finished timestamptz := '2025-03-31T23:55:00Z';
  raw jsonb;
  payload jsonb;
  outcome jsonb;
  game_key uuid;
  old_rounds uuid[];
  ai jsonb;
  replacement jsonb;
  ranked jsonb;
  ranked_id uuid := gen_random_uuid();
  fn text := 'public.register_table_game(jsonb,uuid[],jsonb,uuid)';
begin
  if has_function_privilege('anon',fn,'execute') or has_function_privilege('authenticated',fn,'execute')
    or not has_function_privilege('service_role',fn,'execute')
    or has_function_privilege('service_role','private.persist_table_game(jsonb,uuid[],jsonb,uuid)','execute')
    then raise exception 'Role grants differ'; end if;
  insert into public.profiles(id,player_name,is_guest) values
    (a,'SyntheticA',false),(b,'SyntheticB',false),(c,'SyntheticC',false),(guest,'SyntheticGuest',true);
  raw := jsonb_build_object(
    'kind','moonrakers-table-result','v',1,'code','TEST2345','gameId',gid,
    'startedAt',started,'finishedAt',finished,'firstSeat',1,'winner',1,'target',10,'rounds',null,
    'players','[{"seat":0,"name":"SyntheticB","color":"red","ai":false,"aiTurns":0,"finalPrestige":2},
                {"seat":1,"name":"SyntheticA","color":"blue","ai":false,"aiTurns":0,"finalPrestige":10},
                {"seat":2,"name":"SyntheticA","color":"green","ai":false,"aiTurns":0,"finalPrestige":0}]'::jsonb,
    'turns','[{"n":1,"seat":1,"prestige":10,"helpers":[{"seat":0,"prestige":1}],"objectives":{"0":1}}]'::jsonb,
    'concessions','[{"seat":2,"mode":"out","turn":1,"turnsPlayed":0,"prestige":0}]'::jsonb,
    'log','{"v":1}'::jsonb);
  payload := jsonb_build_object(
    'host_profile_id',a,'client_game_id',gid,'winner_profile_id',b,'created_at',started,'finished_at',finished,
    'target_prestige',10,'end_reason','played_out',
    'participants',(
      select jsonb_agg(jsonb_build_object(
        'profile_id',id,'start_order',n-1,'total_prestige',pts,'score',pts,
        'player_name_snapshot','Untrusted nickname','direct_prestige',case when id=b then 10 else 0 end,
        'assist_prestige_received',(id=a)::int,'objective_prestige',(id=a)::int,'assists',(id=a)::int,
        'contracts',(id=b)::int,'failures',0,'concession_order',case when id=c then 1 end,
        'conceded_after_round',case when id=c then 0 end,'concession_reason',case when id=c then 'conceded' end
      ) order by n) from unnest(array[b,c,a],array[10,0,2]) with ordinality as s(id,pts,n)),
    'rounds',(
      select jsonb_agg(jsonb_build_object(
        'round_index',n-1,'participant_id',id,'meta_type',case when id=b then 'main' else 'bonusObjective' end,
        'linked_round_index',case when id=a then 0 end,'created_at',finished,
        'prestige',case when id=b then 10 else 0 end,'contracts',(id=b)::int,'failures',0,
        'objective_count',(id=a)::int,'objective_prestige',(id=a)::int,
        'assist_recipients',case when id=b then jsonb_build_object(a,1) else '{}'::jsonb end,
        'assist_prestige_recipients',case when id=b then jsonb_build_object(a,1) else '{}'::jsonb end
      ) order by n) from unnest(array[b,a]) with ordinality as t(id,n)));

  begin
    perform public.register_table_game(raw,array[a,c,b],payload);
    raise exception 'Accepted swapped ownership';
  exception when raise_exception then if sqlerrm <> 'Invalid seat, winner or concession' then raise; end if; end;
  begin
    perform public.register_table_game(raw,array[a,b,null],payload);
    raise exception 'Accepted missing auto link';
  exception when raise_exception then if sqlerrm <> 'Invalid verified human game' then raise; end if; end;
  begin
    perform public.register_table_game(raw,array[a,b,c],jsonb_set(payload,'{rounds,0,assist_recipients}',jsonb_build_object(guest,1)));
    raise exception 'Accepted unknown assist';
  exception when raise_exception then if sqlerrm <> 'Invalid Table round or assist' then raise; end if; end;

  set local role service_role;
  outcome := public.register_table_game(raw,array[a,b,c],payload);
  reset role;
  set constraints all immediate;
  game_key := (outcome->>'gameId')::uuid;
  select array_agg(id order by round_index) into old_rounds from public.game_rounds where game_id = game_key;
  if (outcome->>'alreadyLogged')::boolean or not exists (
    select 1 from public.games where id=game_key and host_profile_id=a and winner_profile_id=b
      and finished_at=finished and created_at=started and client_game_id=gid
  ) or not exists (
    select 1 from public.game_participants where game_id=game_key and profile_id=b
      and is_winner and start_order=0 and player_name_snapshot='SyntheticB' and color_snapshot='blue'
  ) or not exists (
    select 1 from public.game_participants where game_id=game_key and profile_id=c
      and concession_order=1 and conceded_after_round=0 and start_order=1
  ) or cardinality(old_rounds) <> 2 or not exists (
    select 1 from public.game_rounds r join public.game_participants p on r.participant_id=p.id
    where r.game_id=game_key and p.profile_id=a and r.meta_type='bonusObjective'
      and r.linked_round_index=0 and r.created_at=finished
  ) or not exists (
    select 1 from public.game_rounds where game_id=game_key and meta_type='main'
      and assist_recipients=jsonb_build_object(a,1) and assist_prestige_recipients=jsonb_build_object(a,1)
  ) or not exists (select 1 from public.online_game_logs where game_id=game_key and first_seat=1)
    or (select count(*) from public.personal_stats_rollups ps where ps.payload ? 'eloProfile') <> 3
    or not exists (select 1 from public.global_stats_rollups g where key='elo_leaderboard'
        and (g.payload->'quarters')::text like '%2025-Q1%')
  then raise exception 'Incomplete ranked save'; end if;
  raise notice 'PASS service grants, automatic registration, identity, rotation, concession, metadata, assist, log, quarter and analytics';
  set constraints all deferred;

  update public.games set corrected_at=now(), target_prestige=12 where id=game_key;
  outcome := public.register_table_game(raw,array[a,b,c],payload);
  if outcome <> jsonb_build_object('gameId',game_key,'alreadyLogged',true)
    or (select target_prestige from public.games where id=game_key) <> 12
    or (select array_agg(id order by round_index) from public.game_rounds where game_id=game_key) <> old_rounds
  then raise exception 'Duplicate changed a corrected game'; end if;
  raise notice 'PASS repeat preserves corrected game and round IDs';

  raw := jsonb_set(raw,'{gameId}',to_jsonb(second_id));
  payload := jsonb_set(jsonb_set(replace(payload::text,c::text,guest::text)::jsonb,
    '{client_game_id}',to_jsonb(second_id)),'{host_profile_id}',to_jsonb(b));
  insert into private.player_add_authorizations(host_profile_id,draft_id,subject_profile_id,expires_at)
    values (b,gid,guest,now()+interval '1 hour'),(b,second_id,guest,now()-interval '1 hour');
  begin
    perform public.register_table_game(raw,array[a,b,null],payload,b);
    raise exception 'Accepted stale or wrong-game guest approval';
  exception when insufficient_privilege then if sqlerrm <> 'Unlinked player passcode required' then raise; end if; end;
  update private.player_add_authorizations set expires_at=now()+interval '1 hour' where draft_id=second_id;
  perform set_config('test.fail_elo','yes',true);
  begin
    perform public.register_table_game(raw,array[a,b,null],payload,b);
    raise exception 'Missed injected failure';
  exception when raise_exception then if sqlerrm <> 'Injected Elo failure' then raise; end if; end;
  perform set_config('test.fail_elo','no',true);
  if (select count(*) from public.games) <> 1 or (select count(*) from public.game_rounds) <> 2
    or (select count(*) from public.online_game_logs) <> 1
    or (select count(*) from private.player_add_authorizations) <> 2
    or exists (select 1 from public.personal_stats_rollups where profile_id=guest)
  then raise exception 'Partial result after rollback'; end if;
  outcome := public.register_table_game(raw,array[a,b,null],payload,b);
  if (outcome->>'alreadyLogged')::boolean or not exists (
    select 1 from public.games g join public.game_participants p on g.id=p.game_id
    where g.client_game_id=second_id and g.host_profile_id=b and p.profile_id=guest and p.start_order=1
  ) or exists (select 1 from private.player_add_authorizations where draft_id=second_id)
    or not exists (select 1 from private.player_add_authorizations where draft_id=gid)
    or not exists (select 1 from public.personal_stats_rollups ps where profile_id=guest and ps.payload ? 'eloProfile')
  then raise exception 'Manual guest save failed'; end if;
  raise notice 'PASS wrong-game and expired approvals, injected rollback, guest retry, exact approval consumption';

  -- A replacement and an unrelated AI turn still make a private AI game.
  ai := jsonb_set(jsonb_set(raw,'{gameId}',to_jsonb(ai_id)),'{concessions,0,mode}','"ai"');
  ai := jsonb_set(ai,'{players,0,aiTurns}','1');
  begin
    perform public.register_table_game(ai,array[a,b,c],payload);
    raise exception 'Ranked an AI game';
  exception when raise_exception then if sqlerrm <> 'AI game cannot be ranked' then raise; end if; end;
  outcome := public.register_table_game(ai,array[a,b,null],null);
  if outcome <> jsonb_build_object('gameId',ai_id,'alreadyLogged',false) then raise exception 'AI result ID'; end if;
  outcome := public.register_table_game(ai,array[a,b,c],null);
  if (outcome->>'alreadyLogged')::boolean or (select count(*) from public.ai_crew_games) <> 3
    or not exists (select 1 from public.ai_crew_games where profile_id=c and seat=2 and game_id=ai_id)
    or (select count(*) from public.games) <> 2 or (select count(*) from public.online_game_logs) <> 2
    or public.register_table_game(ai,array[a,b,c],null) <> jsonb_build_object('gameId',ai_id,'alreadyLogged',true)
  then raise exception 'Missing AI replacement, duplicate or unwanted ranked save'; end if;
  begin
    perform public.register_table_game(ai||'{"endReason":"last_standing"}',array[a,b,c],null);
    raise exception 'Accepted early ending';
  exception when raise_exception then if sqlerrm <> 'Invalid Table result or seat map' then raise; end if; end;
  replacement := jsonb_set(jsonb_set(ai,'{players,0,aiTurns}','0'),'{players,2,aiTurns}','1');
  replacement := jsonb_set(replacement,'{players,2,finalPrestige}','12') || '{"winner":2}'::jsonb;
  ranked := jsonb_set(jsonb_set(replace(payload::text,guest::text,c::text)::jsonb,
    '{client_game_id}',to_jsonb(ai_id)),'{host_profile_id}',to_jsonb(a));
  begin
    perform public.register_table_game(replacement,array[a,b,c],ranked);
    raise exception 'Backfilled a private AI record';
  exception when raise_exception then if sqlerrm <> 'Invalid verified human game' then raise; end if; end;
  replacement := jsonb_set(replacement,'{gameId}',to_jsonb(ranked_id));
  ranked := jsonb_set(ranked,'{client_game_id}',to_jsonb(ranked_id));
  begin
    perform public.register_table_game(replacement,array[a,b,c],jsonb_set(ranked,'{participants,1,total_prestige}','12'));
    raise exception 'Attributed the replacement final prestige to the human';
  exception when raise_exception then if sqlerrm <> 'Invalid seat, winner or concession' then raise; end if; end;
  begin
    perform public.register_table_game(replacement,array[a,b,c],jsonb_set(ranked,'{winner_profile_id}',to_jsonb(c)));
    raise exception 'Attributed the replacement win to the human';
  exception when raise_exception then if sqlerrm <> 'Invalid seat, winner or concession' then raise; end if; end;
  begin
    perform public.register_table_game(replacement,array[a,b,c],jsonb_set(ranked,'{rounds,0,participant_id}',to_jsonb(c)));
    raise exception 'Credited an AI contract';
  exception when raise_exception then if sqlerrm <> 'Invalid post-concession credit' then raise; end if; end;
  outcome := public.register_table_game(replacement,array[a,b,c],ranked);
  if (outcome->>'alreadyLogged')::boolean or not exists (
    select 1 from public.games g join public.game_participants p on g.id=p.game_id
    where g.client_game_id=ranked_id and g.winner_profile_id=b and g.end_reason='played_out'
      and p.profile_id=c and p.total_prestige=0 and p.conceded_after_round=0 and p.concession_order=1
  ) or exists (select 1 from public.ai_crew_games where game_id=ranked_id)
    or (public.register_table_game(replacement,array[a,b,c],ranked)->>'alreadyLogged')::boolean is distinct from true
  then raise exception 'Ranked concession winner mismatch'; end if;

  -- The only remaining human keeps a below-target win and original target.
  ranked_id := gen_random_uuid();
  replacement := jsonb_set(replacement,'{gameId}',to_jsonb(ranked_id));
  replacement := jsonb_set(replacement,'{players,1,aiTurns}','1') || '{"winner":1}'::jsonb;
  replacement := jsonb_set(replacement,'{players,2}',raw#>'{players,2}');
  replacement := jsonb_set(replacement,'{concessions}',
    (raw->'concessions') || '[{"seat":1,"mode":"ai","turn":1,"turnsPlayed":0,"prestige":0}]'::jsonb);
  ranked := ranked || jsonb_build_object('client_game_id',ranked_id,'end_reason','last_standing','winner_profile_id',a);
  ranked := jsonb_set(ranked,'{participants,0}',ranked#>'{participants,0}' ||
    '{"total_prestige":0,"score":0,"direct_prestige":0,"contracts":0,"concession_order":2,"conceded_after_round":0,"concession_reason":"conceded"}'::jsonb);
  ranked := jsonb_set(ranked,'{rounds,0}',ranked#>'{rounds,0}' ||
    '{"prestige":0,"contracts":0,"assist_recipients":{}}'::jsonb);
  outcome := public.register_table_game(replacement,array[a,b,c],ranked);
  if not exists (select 1 from public.games where client_game_id=ranked_id
      and end_reason='last_standing' and winner_profile_id=a and target_prestige=10)
    or not exists (select 1 from public.game_rounds where game_id=(outcome->>'gameId')::uuid
      and round_index=0 and assist_recipients='{}'::jsonb and assist_prestige_recipients=jsonb_build_object(a,1))
  then raise exception 'Last human or reward missing'; end if;
  -- The replacement played the only turn. Both active humans start and end
  -- tied at zero, so C wins as the earlier active player in the rotated order.
  ranked_id := gen_random_uuid();
  replacement := jsonb_set(replacement,'{players,0,finalPrestige}','0') || jsonb_build_object(
    'gameId',ranked_id,'concessions','[{"seat":1,"mode":"ai","turn":1,"turnsPlayed":0,"prestige":0}]'::jsonb,
    'turns','[{"n":1,"seat":1,"prestige":10,"helpers":[],"objectives":{}}]'::jsonb
  );
  ranked := (ranked - 'target_prestige') || jsonb_build_object(
    'client_game_id',ranked_id,'end_reason','played_out','winner_profile_id',c,'rounds','[]'::jsonb,
    'participants',(select jsonb_agg(jsonb_build_object(
      'profile_id',id,'start_order',n-1,'total_prestige',0,'direct_prestige',0,'score',0,
      'assist_prestige_received',0,'objective_prestige',0,'assists',0,'contracts',0,'failures',0,
      'concession_order',case when id=b then 1 end,'conceded_after_round',case when id=b then 0 end,
      'concession_reason',case when id=b then 'conceded' end
    ) order by n) from unnest(array[b,c,a]) with ordinality as humans(id,n))
  );
  begin
    perform public.register_table_game(replacement,array[a,b,c],jsonb_set(ranked,'{winner_profile_id}',to_jsonb(a)));
    raise exception 'Accepted a tiebreak by table seat instead of starting order';
  exception when raise_exception then if sqlerrm <> 'Invalid seat, winner or concession' then raise; end if; end;
  outcome := public.register_table_game(replacement,array[a,b,c],ranked);
  if not exists (select 1 from public.games where client_game_id=ranked_id
      and end_reason='played_out' and winner_profile_id=c and target_prestige is null)
    or exists (select 1 from public.game_rounds where game_id=(outcome->>'gameId')::uuid)
  then raise exception 'Expected zero human turns and starting-order tiebreak'; end if;

  -- All other humans left during setup. No rounds or prestige were earned.
  ranked_id := gen_random_uuid();
  replacement := replacement || jsonb_build_object(
    'gameId',ranked_id,'endReason','last_standing','winner',0,'target',15,
    'players','[{"seat":0,"ai":false,"aiTurns":0,"finalPrestige":0,"color":"red"},
                {"seat":1,"ai":false,"aiTurns":0,"finalPrestige":0,"color":"blue"},
                {"seat":2,"ai":false,"aiTurns":0,"finalPrestige":0,"color":"green"}]'::jsonb,
    'concessions','[{"seat":1,"turn":1,"mode":"out","turnsPlayed":0,"prestige":0},
                    {"seat":2,"turn":1,"mode":"out","turnsPlayed":0,"prestige":0}]'::jsonb,
    'turns','[{"n":1,"seat":1,"interrupted":true,"action":"base","prestige":0,"objectives":{},"losses":{}}]'::jsonb
  );
  ranked := jsonb_set(ranked,'{participants,1}',ranked#>'{participants,1}' ||
    '{"concession_order":2,"conceded_after_round":0,"concession_reason":"conceded"}'::jsonb)
    || jsonb_build_object('winner_profile_id',a,'client_game_id',ranked_id,'target_prestige',15,'end_reason','last_standing');
  begin
    perform public.register_table_game(jsonb_set(replacement,'{turns,0,interrupted}','false'),array[a,b,c],ranked);
    raise exception 'Accepted an omitted completed turn';
  exception when raise_exception then if sqlerrm <> 'Invalid verified human game' then raise; end if; end;
  outcome := public.register_table_game(replacement,array[a,b,c],ranked);
  if not exists (select from public.games where client_game_id=ranked_id and end_reason='last_standing'
      and winner_profile_id=a and target_prestige=15 and status='finished')
    or (select count(*) from public.game_participants where game_id=(outcome->>'gameId')::uuid and concession_order is not null)<>2
    or exists (select from public.game_rounds where game_id=(outcome->>'gameId')::uuid)
    or public.register_table_game(replacement,array[a,b,c],ranked)->>'alreadyLogged' is distinct from 'true'
  then raise exception 'Missing or duplicate last-standing Table win'; end if;
  raise notice 'PASS human concession, original target, no synthetic turns and idempotent retry';
  set constraints all immediate;
  raise notice 'PASS private AI separation, late seat, no backfill, concession, human rewards, last human, starting-order tie and zero human turns';
  raise notice 'ALL TESTS PASSED';
end;
$test$;
