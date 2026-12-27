-- Only future deliveries change. Existing private AI records stay private and
-- cannot be re-registered as ranked games. The service-only public wrapper,
-- its grants and the authenticated manual save remain unchanged.
create or replace function private.persist_table_game(
  p_result jsonb, p_profiles uuid[], p_payload jsonb, p_actor uuid
) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  table_id uuid := (p_result->>'gameId')::uuid;
  players jsonb := p_result->'players';
  concessions jsonb := coalesce(p_result->'concessions', '[]'::jsonb);
  seat_count int := jsonb_array_length(players);
  first_seat int := (p_result->>'firstSeat')::int;
  winner_seat int := (p_result->>'winner')::int;
  started timestamptz := (p_result->>'startedAt')::timestamptz;
  finished timestamptz := (p_result->>'finishedAt')::timestamptz;
  ranked_target int := (p_result->>'target')::int;
  roster jsonb := p_payload->'participants';
  turns jsonb := p_payload->'rounds';
  owner_id uuid := coalesce(p_actor, p_profiles[1]);
  ids uuid[];
  profile uuid;
  game_key uuid;
  winner_id uuid;
  has_ai boolean;
  has_replacement boolean;
  game_ending text := 'played_out';
  added int;
  previous_skip text := current_setting('app.skip_rollup_trigger', true);
begin
  if table_id is null or (p_result @> '{"kind":"moonrakers-table-result","v":1}') is not true
    or p_result->>'endReason' is not null
    or not coalesce(seat_count between 2 and 5 and first_seat between 0 and seat_count-1
      and winner_seat between 0 and seat_count-1 and ranked_target in (10,15)
      and isfinite(started) and isfinite(finished) and started <= finished
      and jsonb_array_length(p_result->'turns') between 1 and 1000, false)
    or array_ndims(p_profiles) is distinct from 1 or array_lower(p_profiles,1) <> 1
    or cardinality(p_profiles) <> seat_count
    or not exists (select 1 from unnest(p_profiles) u(id) where id is not null)
    or exists (select 1 from unnest(p_profiles) u(id) where id is not null group by id having count(*) > 1)
    or exists (
      select 1 from jsonb_array_elements(players) with ordinality as s(item,n)
      where (item->>'seat')::int is distinct from n-1
        or jsonb_typeof(item->'ai') is distinct from 'boolean'
        or ((item->>'ai')::boolean and p_profiles[n] is not null)
    ) then raise exception 'Invalid Table result or seat map'; end if;

  if exists (
    select 1 from jsonb_array_elements(concessions) as c(item)
    where ((item->>'seat')::int between 0 and seat_count-1 and item->>'mode' in ('out','ai')) is not true
      or ((item->>'turn')::int between 1 and jsonb_array_length(p_result->'turns')) is not true
      or ((item->>'turnsPlayed')::int between 0 and (item->>'turn')::int-1) is not true
      or ((item->>'prestige')::int >= 0) is not true
      or (item->>'mode' = 'out' and (item->>'seat')::int = winner_seat)
  ) or (select count(distinct (item->>'seat')::int) from jsonb_array_elements(concessions) as c(item))
       <> jsonb_array_length(concessions)
    or not exists (
      select 1 from jsonb_array_elements(players) as s(item)
      where not (item->>'ai')::boolean and not exists (
        select 1 from jsonb_array_elements(concessions) as c(change)
        where change->>'seat' = item->>'seat'
      )
    ) then raise exception 'Incomplete Table game'; end if;

  -- Share the draft/finalization lock. Check the global client ID before any
  -- write, including duplicates sent by a different participant or device.
  perform pg_advisory_xact_lock(hashtextextended(table_id::text, 11505));
  select g.id into game_key from public.games g where g.client_game_id = table_id for update;
  -- A human handing the seat to AI is a concession. A native bot or any
  -- other seat playing AI turns still disqualifies the entire ranked game.
  has_replacement := exists (select 1 from jsonb_array_elements(concessions) as c(change)
                             where change->>'mode' = 'ai');
  has_ai := exists (
    select 1 from jsonb_array_elements(players) as s(item)
    where (item->>'ai')::boolean or ((item->>'aiTurns')::int > 0 and not exists (
      select 1 from jsonb_array_elements(concessions) as c(change)
      where change->>'mode' = 'ai' and change->>'seat' = item->>'seat'
    ))
  );

  if has_ai then
    if p_payload is not null or p_actor is not null or game_key is not null then
      raise exception 'AI game cannot be ranked';
    end if;
    ids := array_remove(p_profiles, null);
  else
    if has_replacement and seat_count - jsonb_array_length(concessions) = 1 then
      game_ending := 'last_standing';
    end if;
    if exists (select 1 from public.ai_crew_games a where a.game_id = table_id)
      or (p_actor is null and array_position(p_profiles, null) is not null)
      or (p_actor is not null and (p_actor = any(p_profiles)) is not true)
      or jsonb_array_length(roster) is distinct from seat_count
      or jsonb_typeof(turns) is distinct from 'array'
      -- A completed game may contain only replacement-led turns with no
      -- human actions or rewards. The raw Table turns must still be present.
      or (jsonb_array_length(turns) = 0 and (
        not has_replacement or exists (
          select 1 from jsonb_array_elements(p_result->'turns') as t(r)
          where not exists (
            select 1 from jsonb_array_elements(concessions) as c(change)
            where change->>'mode' = 'ai' and change->>'seat' = r->>'seat'
              and (r->>'n')::int >= (change->>'turn')::int
          )
        ) or exists (
          select 1 from jsonb_array_elements(roster) as s(item)
          where (item->>'total_prestige')::numeric is distinct from 0
             or (item->>'score')::numeric is distinct from 0
        )
      ))
      or (p_payload->>'host_profile_id')::uuid is distinct from owner_id
      or (p_payload->>'client_game_id')::uuid is distinct from table_id
      or (p_payload->>'created_at')::timestamptz is distinct from started
      or (p_payload->>'finished_at')::timestamptz is distinct from finished
      or p_payload->>'group_id' is not null
      or p_payload->>'end_reason' is distinct from game_ending then
      raise exception 'Invalid verified human game';
    end if;

    -- Payload order starts with the first turn. Table ownership never rotates.
    select array_agg((item->>'profile_id')::uuid order by (n-1+first_seat)%seat_count)
    into ids from jsonb_array_elements(roster) with ordinality as s(item,n);
    -- Keep a winning human even in a tie. Only a winning replacement
    -- invokes the companion's prestige, score and starting-order tiebreaks.
    if exists (select 1 from jsonb_array_elements(concessions) as c(change)
               where (change->>'seat')::int = winner_seat and change->>'mode' = 'ai') then
      select pos into winner_seat
      from jsonb_array_elements(roster) with ordinality as s(item,n)
      cross join lateral (select ((n-1+first_seat)%seat_count)::int as pos) as seat
      where not exists (
        select 1 from jsonb_array_elements(concessions) as c(change)
        where (change->>'seat')::int = pos
      )
      order by (players->pos->>'finalPrestige')::int desc, (item->>'score')::numeric desc, n
      limit 1;
    end if;
    winner_id := ids[winner_seat+1];
    if (select count(distinct id) from unnest(ids) as u(id)) <> seat_count
      or (p_payload->>'winner_profile_id')::uuid is distinct from winner_id
      or exists (
        select 1 from jsonb_array_elements(roster) with ordinality as s(item,n)
        cross join lateral (select ((n-1+first_seat)%seat_count)::int as pos) as seat
        left join jsonb_array_elements(concessions) with ordinality as c(change,seq)
          on (change->>'seat')::int = pos
        where (item->>'start_order')::int is distinct from n-1
          or (p_profiles[pos+1] is not null and p_profiles[pos+1] <> ids[pos+1])
          or (item->>'total_prestige')::numeric is distinct from
             coalesce((change->>'prestige')::numeric, (players->pos->>'finalPrestige')::numeric)
          or (item->>'concession_order')::int is distinct from seq
          or (item->>'conceded_after_round')::int is distinct from (change->>'turnsPlayed')::int
          or (change is not null and ((change->>'turnsPlayed')::int > (
            select count(*) from jsonb_array_elements(turns) as t(r)
            where r->>'participant_id' = item->>'profile_id' and r->>'meta_type' = 'main'
          ) or item->>'concession_reason' is distinct from 'conceded'))
      ) then raise exception 'Invalid seat, winner or concession'; end if;

    -- After the departure a main row is only an anchor for another human's
    -- benefits. The first such row can reconcile prestige spent or gained
    -- mid-turn. Never award an AI contract, failure or assist to the leaver.
    if has_replacement and exists (
      select 1 from (
        select r, row_number() over (partition by r->>'participant_id' order by n) as played
        from jsonb_array_elements(turns) with ordinality as t(r,n)
        where r->>'meta_type' = 'main'
      ) as mains
      join jsonb_array_elements(concessions) as c(change)
        on ids[1+(change->>'seat')::int] = (r->>'participant_id')::uuid
      where played > (change->>'turnsPlayed')::int and (
        (r->>'contracts')::int <> 0 or (r->>'failures')::int <> 0
        or r->'assist_recipients' <> '{}'::jsonb
        or (r->>'objective_count')::int <> 0 or (r->>'objective_prestige')::numeric <> 0
        or (r->>'head_to_head_score_bonus')::numeric <> 0
        or (played > 1+(change->>'turnsPlayed')::int and (r->>'prestige')::numeric <> 0)
      )
    ) then raise exception 'Invalid post-concession credit'; end if;

    -- A fixed number of rounds or an exhausted contract deck has no target.
    if p_result->>'rounds' is not null or (game_ending = 'played_out'
        and (players->winner_seat->>'finalPrestige')::int < ranked_target) then
      ranked_target := null;
    end if;
    if (p_payload->>'target_prestige')::int is distinct from ranked_target then
      raise exception 'Invalid Table target';
    end if;
    if game_key is not null then
      if (select count(*) from public.game_participants where game_id = game_key) <> seat_count
        or exists (
          select 1 from public.game_participants gp where gp.game_id = game_key
          and (gp.start_order not between 0 and seat_count-1
            or gp.profile_id is distinct from ids[1+(gp.start_order+first_seat)%seat_count])
        ) then raise exception 'Stored game has different seats'; end if;
      -- A user may have corrected the game. Never replace it on redelivery.
      return jsonb_build_object('gameId', game_key, 'alreadyLogged', true);
    end if;
  end if;

  -- Coordinate all participants with delete_my_profile. Take row locks in
  -- stable order so a guest claim cannot change a reference during the save.
  for profile in select id from unnest(ids) u(id) order by id loop
    perform private.refuse_deleted_profile(profile);
    perform 1 from public.profiles p where p.id = profile and p.deleted_at is null
      and (not p.is_guest or array_position(p_profiles, profile) is null) for key share;
    if not found then raise exception 'Table participant unavailable'; end if;
  end loop;

  if has_ai then
    -- One private record per linked human on an otherwise unranked table.
    if exists (
      select 1 from public.ai_crew_games a where a.game_id = table_id
      and (p_profiles[a.seat+1] is distinct from a.profile_id or a.result <> p_result)
    ) then raise exception 'AI game conflicts with earlier delivery'; end if;
    insert into public.ai_crew_games(profile_id, game_id, seat, result)
    select id, table_id, n-1, p_result from unnest(p_profiles) with ordinality as s(id,n)
    where id is not null on conflict (profile_id, game_id) do nothing;
    get diagnostics added = row_count;
    return jsonb_build_object('gameId', table_id, 'alreadyLogged', added = 0);
  end if;

  -- Consume only the per-game passcode approvals for manually chosen seats.
  -- No authorization is manufactured for linked players or for future games.
  for profile in select ids[i] from generate_subscripts(ids,1) as s(i) where p_profiles[i] is null loop
    delete from private.player_add_authorizations a
    where a.host_profile_id = p_actor and a.subject_profile_id = profile
      and a.draft_id = table_id and a.expires_at > clock_timestamp();
    if not found then
      raise exception 'Unlinked player passcode required' using errcode = '42501';
    end if;
  end loop;

  -- JSON keys identify profiles. Only the stored round FK identifies a seat.
  if exists (
    select 1 from jsonb_array_elements(turns) with ordinality as t(r,n)
    where (r->>'round_index')::int is distinct from n-1
      or ((r->>'participant_id')::uuid = any(ids)) is not true
      or isfinite((r->>'created_at')::timestamptz) is not true
      or (r->>'meta_type' in ('main','bonusObjective','prestigeLoss','headToHeadFirstPlace','headToHeadSecondPlace')) is not true
      or case when r->>'meta_type' = 'main' then r->>'linked_round_index' is not null
              else ((r->>'linked_round_index')::int between 0 and n-2
                and turns->((r->>'linked_round_index')::int)->>'meta_type' = 'main') is not true end
      or jsonb_typeof(r->'assist_recipients') is distinct from 'object'
      or jsonb_typeof(r->'assist_prestige_recipients') is distinct from 'object'
      or exists (
        select 1 from jsonb_object_keys((r->'assist_recipients') || (r->'assist_prestige_recipients')) as a(k)
        where not (k = any(ids::text[])) or k = r->>'participant_id'
      )
  ) then raise exception 'Invalid Table round or assist'; end if;

  -- The storage contract follows 20261204065655. Save original timestamps,
  -- and keep this path separate from the authenticated manual save functions.
  perform set_config('app.skip_rollup_trigger','true',true);
  insert into public.games(host_profile_id, client_game_id, status, created_at, finished_at,
                           winner_profile_id, target_prestige, end_reason)
  values (owner_id, table_id, 'finished', started, finished, winner_id, ranked_target, game_ending)
  returning id into game_key;

  insert into public.game_participants(
    game_id, profile_id, player_name_snapshot, display_name_snapshot, color_snapshot,
    assigned_card_art_index_snapshot, start_order, total_prestige, direct_prestige,
    assist_prestige_received, objective_prestige, score, assists, failures, contracts,
    is_winner, conceded_after_round, concession_order, concession_reason
  )
  select game_key, p.id, p.player_name, p.display_name,
         players->((first_seat+s.start_order)%seat_count)->>'color', p.assigned_card_art_index,
         s.start_order, s.total_prestige, s.direct_prestige, s.assist_prestige_received,
         s.objective_prestige, s.score, s.assists, s.failures, s.contracts, p.id = winner_id,
         s.conceded_after_round, s.concession_order, s.concession_reason
  from jsonb_to_recordset(roster) as s(
    profile_id uuid, start_order int, total_prestige numeric, direct_prestige numeric,
    assist_prestige_received numeric, objective_prestige numeric, score numeric, assists int,
    failures int, contracts int, conceded_after_round int, concession_order int, concession_reason text
  ) join public.profiles p on p.id = s.profile_id;
  perform set_config('app.skip_rollup_trigger',coalesce(previous_skip,''),true);

  insert into public.game_rounds(
    game_id, participant_id, round_index, prestige, contracts, failures, assist_recipients,
    assist_prestige_recipients, objective_count, objective_prestige, created_at
  )
  select game_key, gp.id, r.round_index, r.prestige, r.contracts, r.failures,
         r.assist_recipients, r.assist_prestige_recipients, r.objective_count,
         r.objective_prestige, r.created_at
  from jsonb_to_recordset(turns) as r(
    participant_id uuid, round_index int, prestige numeric, contracts int, failures int,
    assist_recipients jsonb, assist_prestige_recipients jsonb, objective_count int,
    objective_prestige numeric, created_at timestamptz
  ) join public.game_participants gp on gp.game_id = game_key and gp.profile_id = r.participant_id;
  perform private.apply_completed_game_round_meta(game_key, p_payload);
  if p_result->'log' is not null then
    insert into public.online_game_logs(game_id, first_seat, log)
    values (game_key, first_seat, p_result->'log');
  end if;

  -- Elo reads the personal totals, then adds eloProfile to the fresh payload.
  -- A failure rolls the whole game back. The Table retains the delivery.
  for profile in select id from unnest(ids) u(id) order by id loop
    perform private.admin_refresh_analytics(profile);
    perform private.post_process_analytics(profile);
  end loop;
  perform private.refresh_all_elo_snapshots();
  return jsonb_build_object('gameId', game_key, 'alreadyLogged', false);
end;
$$;

revoke all on function private.persist_table_game(jsonb, uuid[], jsonb, uuid)
  from public, anon, authenticated, service_role;
