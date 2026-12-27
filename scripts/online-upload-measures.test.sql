-- Run only in the empty synthetic rollback harness used for Table registration.
do $$
begin
  if current_setting('test.table_registration_fixture', true) is distinct from 'synthetic'
    or exists (select 1 from public.profiles) or exists (select 1 from public.games) then
    raise exception 'Use an empty synthetic fixture';
  end if;
end;
$$;

create function pg_temp.fail_upload_refresh() returns trigger language plpgsql as $$
begin
  if new.key = 'elo_leaderboard' and current_setting('test.fail_elo',true) = 'yes' then
    raise exception 'Injected upload Elo failure';
  end if;
  return new;
end;
$$;
create trigger fail_upload_refresh before insert or update on public.global_stats_rollups
  for each row execute function pg_temp.fail_upload_refresh();

do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  draft uuid := gen_random_uuid();
  started timestamptz := '2025-03-31T23:40:00Z';
  finished timestamptz := '2025-03-31T23:50:00Z';
  game jsonb;
  recap jsonb := '{"v":1,"from":0,"complete":true,"missions":[],"armory":[],"gained":[],"upgrades":[],"cards":{}}';
  outcome jsonb;
  saved uuid;
  fn text := 'public.save_online_game_upload(jsonb,integer,jsonb)';
begin
  if has_function_privilege('anon',fn,'execute') or has_function_privilege('service_role',fn,'execute')
    or not has_function_privilege('authenticated',fn,'execute') then raise exception 'Wrong grants'; end if;
  insert into public.profiles(id,player_name,is_guest) values (a,'SyntheticA',false),(b,'SyntheticB',false);
  game := jsonb_build_object('host_profile_id',a,'client_game_id',draft,'winner_profile_id',b,
    'created_at',started,'finished_at',finished,'end_reason','played_out','target_prestige',10,
    'participants',jsonb_build_array(
      jsonb_build_object('profile_id',a,'start_order',0,'player_name_snapshot','SyntheticA','total_prestige',1,'direct_prestige',1,'score',6,'contracts',1),
      jsonb_build_object('profile_id',b,'start_order',1,'player_name_snapshot','SyntheticB','total_prestige',10,'direct_prestige',10,'score',15,'contracts',1)),
    'rounds',jsonb_build_array(
      jsonb_build_object('participant_id',a,'round_index',0,'created_at',started+interval '5 minutes','prestige',1,'meta_type','main','contracts',1,
        'assist_recipients','{}'::jsonb,'assist_prestige_recipients','{}'::jsonb),
      jsonb_build_object('participant_id',b,'round_index',1,'created_at',finished,'prestige',10,'meta_type','main','contracts',1,
        'assist_recipients','{}'::jsonb,'assist_prestige_recipients','{}'::jsonb)));
  perform set_config('request.jwt.claim.sub',a::text,true);
  set local role authenticated;
  begin
    perform public.save_online_game_upload(game,1,recap);
    raise exception 'Missing passcode was accepted';
  exception when others then
    if sqlerrm not like 'Player authorization expired%' then raise; end if;
  end;
  reset role;
  insert into private.player_add_authorizations(host_profile_id,draft_id,subject_profile_id,expires_at)
    values (a,draft,b,now()+interval '1 hour');
  set local role authenticated;
  begin
    perform public.save_online_game_upload(jsonb_set(game,'{rounds,0,assist_recipients}',jsonb_build_object(gen_random_uuid(),1)),1,recap);
    raise exception 'Unexpected assist recipient';
  exception when others then
    if sqlerrm <> 'Invalid online turns' then raise; end if;
  end;
  begin
    perform public.save_online_game_upload(game,1,recap || '{"stats":{}}'::jsonb);
    raise exception 'Private payload accepted';
  exception when others then
    if sqlerrm <> 'Invalid public game log' then raise; end if;
  end;
  begin
    perform public.save_online_game_upload(jsonb_set(game,'{rounds,0,created_at}',to_jsonb(started-interval '1 second')),1,recap);
    raise exception 'Turn before game accepted';
  exception when others then
    if sqlerrm <> 'Invalid online turns' then raise; end if;
  end;
  perform set_config('test.fail_elo','yes',true);
  begin
    perform public.save_online_game_upload(game,1,recap);
    raise exception 'Injected failure was skipped';
  exception when others then
    if sqlerrm <> 'Injected upload Elo failure' then raise; end if;
  end;
  reset role;
  if exists(select 1 from public.games) or exists(select 1 from public.online_game_logs)
    or not exists(select 1 from private.player_add_authorizations where draft_id = draft)
    then raise exception 'Partial game or approval lost'; end if;
  perform set_config('test.fail_elo','no',true);
  set local role authenticated;
  outcome := public.save_online_game_upload(game,1,recap);
  saved := (outcome->>'gameId')::uuid;
  if outcome->>'alreadyLogged' is distinct from 'false' then raise exception 'Missing save'; end if;
  outcome := public.save_online_game_upload(game || jsonb_build_object('finished_at',finished+interval '1 day'),0,null);
  if outcome is distinct from jsonb_build_object('gameId',saved,'alreadyLogged',true) then raise exception 'Replay duplicated'; end if;
  reset role;
  if not exists(select 1 from public.games where id = saved and created_at = started and finished_at = finished)
    or (select array_agg(created_at order by round_index) from public.game_rounds where game_id = saved)
      is distinct from array[started+interval '5 minutes',finished]
    or not exists(select 1 from public.online_game_logs where game_id = saved and first_seat = 1 and log = recap)
    or exists(select 1 from private.player_add_authorizations where draft_id = draft)
    or (select count(*) from public.personal_stats_rollups where profile_id in (a,b)) <> 2
    then raise exception 'Wrong dates, log, approvals or rollups'; end if;
  raise notice 'PASS online upload dates, log, approvals, atomic rollups and unchanged retry';
end;
$test$;
