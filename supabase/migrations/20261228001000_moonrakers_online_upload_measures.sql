-- A manually attributed Table upload has the same authority as a hand entry.
-- The app checks the current unlinked roster before calling. No Table account,
-- participant grant or permanent group authorization is created here.
create function public.save_online_game_upload(payload jsonb, p_first_seat integer, p_log jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  draft uuid := (payload->>'client_game_id')::uuid;
  roster jsonb := payload->'participants';
  turns jsonb := payload->'rounds';
  started timestamptz := (payload->>'created_at')::timestamptz;
  finished timestamptz := (payload->>'finished_at')::timestamptz;
  group_key uuid := (payload->>'group_id')::uuid;
  ids uuid[];
  player uuid;
  saved uuid;
  affected integer;
begin
  if actor is null or (payload->>'host_profile_id')::uuid is distinct from actor or draft is null
     or jsonb_typeof(roster) is distinct from 'array' or jsonb_typeof(turns) is distinct from 'array'
     or (jsonb_array_length(roster) between 2 and 5 and p_first_seat between 0 and jsonb_array_length(roster)-1
         and isfinite(started) and isfinite(finished) and started <= finished
         and finished <= clock_timestamp() + interval '1 minute'
         and payload->>'end_reason' in ('played_out','last_standing')) is not true then
    raise exception 'Invalid online upload';
  end if;
  select array_agg((item->>'profile_id')::uuid order by n)
    into ids from jsonb_array_elements(roster) with ordinality as p(item,n);
  if (actor = any(ids)) is not true or ((payload->>'winner_profile_id')::uuid = any(ids)) is not true
     or (select count(distinct id) from unnest(ids) as p(id)) <> cardinality(ids)
     or exists (select 1 from jsonb_array_elements(roster) with ordinality as p(item,n)
                where (item->>'start_order')::int is distinct from n-1) then
    raise exception 'Invalid online roster';
  end if;

  -- Same serialization key as Table registration and the completed-game trigger.
  -- Even after an intervening correction, no retry updates an existing game.
  perform pg_advisory_xact_lock(hashtextextended(draft::text,11505));
  select id into saved from public.games where client_game_id = draft for update;
  if found then
    if (select array_agg(profile_id order by start_order) from public.game_participants
        where game_id = saved) is distinct from ids then
      raise exception 'Stored game has different seats';
    end if;
    return jsonb_build_object('gameId',saved,'alreadyLogged',true);
  end if;

  if group_key is not null and
     (select array_agg(profile_id order by profile_id) from public.group_members where group_id = group_key)
        is distinct from (select array_agg(id order by id) from unnest(ids) as p(id)) then
    raise exception 'Group roster changed';
  end if;
  -- A saved group may categorize the upload. Every other seat still requires
  -- its own current passcode grant for this specific game.
  for player in select id from unnest(ids) as p(id) order by id loop
    perform private.refuse_deleted_profile(player);
    perform 1 from public.profiles where id = player and deleted_at is null for key share;
    if not found then raise exception 'Participant unavailable'; end if;
    if player = actor then continue; end if;
    perform 1 from private.player_add_authorizations
      where host_profile_id = actor and draft_id = draft and subject_profile_id = player and expires_at > clock_timestamp()
      for update;
    if not found then raise exception 'Player authorization expired. Re-enter the player passcode'; end if;
  end loop;

  -- Table saves a whole-second offset, which can round a final turn up by 500ms.
  if jsonb_array_length(turns) > 12000 or exists (
    select 1 from (
      select item,n,(item->>'created_at')::timestamptz as played,
             lag((item->>'created_at')::timestamptz,1,started) over (order by n) as prior
      from jsonb_array_elements(turns) with ordinality as r(item,n)
    ) as t
    where (item->>'round_index')::int is distinct from n-1
       or ((item->>'participant_id')::uuid = any(ids)) is not true
       or (played between prior and finished + interval '500 milliseconds') is not true
       or jsonb_typeof(item->'assist_recipients') is distinct from 'object'
       or jsonb_typeof(item->'assist_prestige_recipients') is distinct from 'object'
       or exists (select 1 from jsonb_object_keys((item->'assist_recipients') || (item->'assist_prestige_recipients')) as a(k)
                  where k = item->>'participant_id' or not (k = any(ids::text[])))
       or (item->>'meta_type' in ('main','bonusObjective','prestigeLoss','headToHeadFirstPlace','headToHeadSecondPlace')) is not true
       or case when item->>'meta_type' = 'main' then item->>'linked_round_index' is not null
               else ((item->>'linked_round_index')::int between 0 and n-2 and
                     turns->((item->>'linked_round_index')::int)->>'meta_type' = 'main') is not true end
  ) then raise exception 'Invalid online turns'; end if;
  -- Older results may have no log. A supplied log is part of the transaction.
  if p_log is not null and (
    jsonb_typeof(p_log) is distinct from 'object' or not (p_log @> '{"v":1}')
    or jsonb_typeof(p_log->'complete') is distinct from 'boolean'
    or jsonb_typeof(p_log->'from') is distinct from 'number'
    or jsonb_typeof(p_log->'cards') is distinct from 'object'
    or exists (select 1 from unnest(array['missions','armory','gained','upgrades']) as k(field)
               where jsonb_typeof(p_log->field) is distinct from 'array')
    or p_log - array['v','from','complete','missions','armory','gained','upgrades','cards','replay','concessions'] <> '{}'::jsonb
    or (p_log ? 'replay' and (p_log#>>'{replay,gameId}')::uuid is distinct from draft)
  ) then raise exception 'Invalid public game log'; end if;

  saved := public.save_completed_game_v2(payload);
  update public.games set finished_at = finished
    where id = saved and client_game_id = draft and host_profile_id = actor and created_at = started;
  if not found then raise exception 'Game identity changed'; end if;
  update public.game_rounds r set created_at = (item->>'created_at')::timestamptz
    from jsonb_array_elements(turns) as t(item)
    join public.game_participants p on p.game_id = saved and p.profile_id = (item->>'participant_id')::uuid
    where r.game_id = saved and r.participant_id = p.id and r.round_index = (item->>'round_index')::int;
  get diagnostics affected = row_count;
  if affected <> jsonb_array_length(turns) then raise exception 'Incomplete online turns'; end if;
  if p_log is not null then
    insert into public.online_game_logs(game_id, first_seat, log) values (saved, p_first_seat, p_log);
  end if;
  for player in select id from unnest(ids) as p(id) order by id loop
    perform private.admin_refresh_analytics(player);
    perform private.post_process_analytics(player);
  end loop;
  perform private.refresh_all_elo_snapshots();
  return jsonb_build_object('gameId',saved,'alreadyLogged',false);
end;
$$;

revoke all on function public.save_online_game_upload(jsonb,integer,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.save_online_game_upload(jsonb,integer,jsonb) to authenticated;
