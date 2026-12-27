-- Empty synthetic database only. Run the migration and this fixture in a
-- rollback-only transaction with test.table_registration_fixture='synthetic'.
-- This test refreshes only synthetic snapshots to provide an independent oracle.
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  seats uuid[] := array[b,c,a];
  draft uuid := gen_random_uuid();
  game uuid;
  lookup uuid;
  ended timestamptz;
  totals integer[];
  before_ratings jsonb;
  after_ratings jsonb;
  current_ratings jsonb;
  states jsonb;
  result jsonb;
  expected jsonb;
  old_tid tid;
  i integer;
  fn text := 'public.table_quarterly_elo(uuid,uuid[],integer)';
begin
  if current_setting('test.table_registration_fixture',true) is distinct from 'synthetic'
    or exists (select 1 from public.games) or exists (select 1 from public.profiles)
    then raise exception 'Requires empty synthetic database'; end if;
  if has_function_privilege('anon',fn,'execute') or has_function_privilege('authenticated',fn,'execute')
    or not has_function_privilege('service_role',fn,'execute')
    or has_function_privilege('service_role','private.table_quarterly_elo_source()','execute')
    or has_function_privilege('authenticated','private.replay_table_quarter(uuid,uuid[],timestamptz,timestamptz)','execute')
    then raise exception 'Incorrect Elo grants'; end if;
  begin
    set local role anon;
    perform public.table_quarterly_elo(draft,seats,2);
    raise exception 'Anonymous read';
  exception when insufficient_privilege then null; end;
  begin
    set local role authenticated;
    perform public.table_quarterly_elo(draft,seats,2);
    raise exception 'Client read';
  exception when insufficient_privilege then null; end;
  set local role service_role;
  result := public.table_quarterly_elo(draft,seats,2);
  reset role;
  if result is distinct from '{"status":"pending"}'::jsonb then raise exception 'Missing game must be pending'; end if;
  raise notice 'PASS service-only pending result and client denials';

  -- Rotate first seat 2 into stored order A, B, C. Include an older quarter,
  -- a called game without round detail, the target concession game with turns,
  -- a later win at the same timestamp, and a new quarter immediately afterward.
  set local time zone 'America/Los_Angeles';
  perform set_config('app.skip_rollup_trigger','true',true);
  insert into public.profiles(id,player_name,display_name)
    values (a,'SyntheticA','AliasA'),(b,'SyntheticB','AliasB'),(c,'SyntheticC','AliasC');
  for i in 1..5 loop
    game := ('30000000-0000-4000-8000-00000000000'||i)::uuid;
    lookup := case when i=3 then draft else gen_random_uuid() end;
    ended := case i
      when 1 then '2026-09-30 23:59:59+00'::timestamptz
      when 2 then '2026-10-01 00:00:00+00'::timestamptz
      when 5 then '2027-01-01 00:00:00+00'::timestamptz
      else '2026-12-31 23:59:59+00'::timestamptz end;
    totals := case i when 2 then array[2,6,1] when 3 then array[10,3,7] else array[1,2,10] end;
    insert into public.games(id,host_profile_id,client_game_id,status,created_at,finished_at,
                             winner_profile_id,target_prestige,end_reason)
    values (game,a,lookup,'finished',ended-interval '10 minutes',ended,
            case i when 2 then b when 3 then a else c end,10,case when i=2 then 'called' else 'played_out' end);
    insert into public.game_participants(game_id,profile_id,player_name_snapshot,start_order,
      total_prestige,direct_prestige,score,is_winner,concession_order,conceded_after_round,concession_reason)
    select game,id,'Synthetic'||n,n-1,totals[n],totals[n],totals[n],
           id=case i when 2 then b when 3 then a else c end,
           case when i=3 and id=c then 1 end,case when i=3 and id=c then 1 end,
           case when i=3 and id=c then 'conceded' end
    from unnest(array[a,b,c]) with ordinality p(id,n);
    if i=3 then
      insert into public.game_rounds(game_id,participant_id,round_index,prestige,meta_type,created_at)
      select game,id,2-start_order,total_prestige,'main',ended
      from public.game_participants where game_id=game;
    end if;
    perform private.refresh_all_elo_snapshots();
    if i>=2 then
      select jsonb_object_agg(r->>'playerId',r->'currentElo') into states
      from public.global_stats_rollups g,
        lateral jsonb_array_elements(g.payload->'quarters') q,
        lateral jsonb_array_elements(q->'rows') r
      where g.key='elo_leaderboard' and q->>'key'='2026-Q4';
      if i=2 then before_ratings := states;
      elsif i=3 then after_ratings := states;
      elsif i=4 then current_ratings := states;
      elsif states is distinct from current_ratings then raise exception 'Quarter did not reset'; end if;
    end if;
  end loop;
  if after_ratings is null or before_ratings is null or current_ratings is null
    or current_ratings=after_ratings or before_ratings=after_ratings
    then raise exception 'Official snapshots failed to exercise all three states'; end if;

  select jsonb_build_object('status','ready','quarter','Q4 2026','rows',
    jsonb_agg(jsonb_build_object('seat',n-1,'name',p.player_name,
      'rating',current_ratings->id_list.id::text,
      'delta',(after_ratings->>id_list.id::text)::integer-(before_ratings->>id_list.id::text)::integer)
      order by n)) into expected
  from unnest(seats) with ordinality id_list(id,n) join public.profiles p on p.id=id_list.id;
  select ctid into old_tid from public.global_stats_rollups where key='elo_leaderboard';
  set local role service_role;
  result := public.table_quarterly_elo(draft,seats,2);
  reset role;
  if result is distinct from expected then raise exception 'Ratings mismatch, got % expected %',result,expected; end if;
  raise notice 'PASS current quarterly ratings and exact target deltas match official before/after snapshots: %',result;
  if public.table_quarterly_elo(draft,array[b,null,a],2) is distinct from (expected #- '{rows,1}')
    or public.table_quarterly_elo(draft,array[null,null,null]::uuid[],2) <> '{"status":"unrated"}'::jsonb
    or public.table_quarterly_elo(draft,array[b,a,c],2) <> '{"status":"unrated"}'::jsonb
    or public.table_quarterly_elo(draft,array[b,b,a],2) <> '{"status":"unrated"}'::jsonb
    or public.table_quarterly_elo(draft,array[b,a],1) <> '{"status":"unrated"}'::jsonb
    or public.table_quarterly_elo(draft,seats,1) <> '{"status":"unrated"}'::jsonb
    or public.table_quarterly_elo(draft,seats,2) is distinct from expected
    or old_tid is distinct from (select ctid from public.global_stats_rollups where key='elo_leaderboard')
    then raise exception 'Unexpected seat attribution or refresh'; end if;
  raise notice 'PASS rotation, unlinked privacy, wrong seat guards, UTC rollover, called game, concessions, tied dates and read-only retries';
  raise notice 'ALL TESTS PASSED';
end;
$test$;
