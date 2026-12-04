-- Corrections carry concessions and recalculate ELO on save.
--
-- A game reopened from History can now gain or lose a concession, and how it
-- ended (played out, called, won by concession) and its target can change with
-- it. public.correct_completed_game stores those fields and checks them with
-- the same rules a new save uses. It then rebuilds ELO in the same
-- transaction, so a saved correction and the ratings it implies always land
-- together. Before this, the rebuild depended on a separate call from the app
-- after the save, which could fail without the correction failing.
--
-- App versions from before concessions send no end_reason. Their corrections
-- keep the game's stored end reason, target and concessions, and are refused
-- if they would make a player who conceded the winner.
--
-- The full ELO rebuild takes under a second on the current data.

create or replace function public.correct_completed_game(target_game_id uuid, payload jsonb)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_host_id uuid := auth.uid();
  v_game_host_id uuid;
  v_winner_id uuid := nullif(payload->>'winner_profile_id', '')::uuid;
  v_existing_count int;
  v_payload_count int;
  v_payload_distinct_count int;
  v_sends_end boolean := payload ? 'end_reason';
  v_end_reason text := coalesce(nullif(payload->>'end_reason', ''), 'played_out');
  v_target int := nullif(payload->>'target_prestige', '')::int;
  v_conceder_count int;
  v_active_count int;
  v_active_best numeric;
  v_winner_prestige numeric;
begin
  if target_game_id is null then
    raise exception 'target_game_id is required';
  end if;

  select game.host_profile_id
  into v_game_host_id
  from public.games as game
  where game.id = target_game_id
    and game.status = 'finished';

  if v_game_host_id is null then
    raise exception 'finished game not found';
  end if;

  if v_host_id is null or v_game_host_id <> v_host_id then
    raise exception 'only the host can correct this game';
  end if;

  if nullif(payload->>'host_profile_id', '')::uuid is distinct from v_host_id then
    raise exception 'host_profile_id must match the authenticated profile';
  end if;

  select count(*)
  into v_existing_count
  from public.game_participants as participant
  where participant.game_id = target_game_id;

  select
    count(*),
    count(distinct nullif(participant.item->>'profile_id', '')::uuid)
  into v_payload_count, v_payload_distinct_count
  from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb)) as participant(item);

  if v_payload_count <> v_existing_count
    or v_payload_distinct_count <> v_existing_count
    or exists (
      select 1
      from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb)) as participant(item)
      where not exists (
        select 1
        from public.game_participants as existing
        where existing.game_id = target_game_id
          and existing.profile_id = nullif(participant.item->>'profile_id', '')::uuid
      )
    )
  then
    raise exception 'a corrected game must keep the same players';
  end if;

  if v_winner_id is not null and not exists (
    select 1
    from public.game_participants as participant
    where participant.game_id = target_game_id
      and participant.profile_id = v_winner_id
  ) then
    raise exception 'the winner must be one of the game''s players';
  end if;

  -- Target, end reason and concessions -------------------------------------
  if v_sends_end then
    if v_end_reason not in ('played_out', 'called', 'last_standing') then
      raise exception 'end_reason must be played_out, called or last_standing';
    end if;

    if v_target is not null and v_target not between 1 and 99 then
      raise exception 'target_prestige must be between 1 and 99';
    end if;

    select
      count(*) filter (where nullif(r.item->>'concession_order', '') is not null),
      count(*) filter (where nullif(r.item->>'concession_order', '') is null),
      max(coalesce((r.item->>'total_prestige')::numeric, 0))
        filter (where nullif(r.item->>'concession_order', '') is null),
      max(coalesce((r.item->>'total_prestige')::numeric, 0))
        filter (where nullif(r.item->>'profile_id', '')::uuid = v_winner_id)
    into v_conceder_count, v_active_count, v_active_best, v_winner_prestige
    from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb)) as r(item);

    if v_active_count = 0 then
      raise exception 'at least one participant must not have conceded';
    end if;

    if exists (
      select 1
      from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb)) as r(item)
      where nullif(r.item->>'concession_order', '') is not null
        and nullif(r.item->>'profile_id', '')::uuid = v_winner_id
    ) then
      raise exception 'a player who conceded cannot be the winner';
    end if;

    if exists (
      select 1
      from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb)) as r(item)
      where (nullif(r.item->>'concession_order', '') is null)
            <> (nullif(r.item->>'conceded_after_round', '') is null)
         or (nullif(r.item->>'concession_reason', '') is not null
             and nullif(r.item->>'concession_order', '') is null)
    ) then
      raise exception 'concession_order and conceded_after_round go together';
    end if;

    if v_conceder_count > 0 and (
      select array_agg((r.item->>'concession_order')::int order by (r.item->>'concession_order')::int)
      from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb)) as r(item)
      where nullif(r.item->>'concession_order', '') is not null
    ) is distinct from (select array_agg(i order by i) from generate_series(1, v_conceder_count) as i) then
      raise exception 'concession_order must run 1..k without gaps';
    end if;

    if exists (
      select 1
      from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb)) as r(item)
      where nullif(r.item->>'conceded_after_round', '') is not null
        and (
          (r.item->>'conceded_after_round')::int < 0
          or (r.item->>'conceded_after_round')::int > (
            select count(*)
            from jsonb_array_elements(coalesce(payload->'rounds', '[]'::jsonb)) as rr(round_item)
            where rr.round_item->>'participant_id' = r.item->>'profile_id'
          )
        )
    ) then
      raise exception 'conceded_after_round exceeds the turns saved for that player';
    end if;

    if v_end_reason = 'last_standing' and v_active_count <> 1 then
      raise exception 'last_standing needs exactly one player who did not concede';
    end if;

    if v_end_reason = 'last_standing' and not exists (
      select 1
      from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb)) as r(item)
      where nullif(r.item->>'concession_order', '') is null
        and nullif(r.item->>'profile_id', '')::uuid = v_winner_id
    ) then
      raise exception 'last_standing must be won by the player who did not concede';
    end if;

    if v_target is not null and v_end_reason = 'played_out'
       and coalesce(v_winner_prestige, 0) < v_target then
      raise exception 'a played-out game must be won at or above the target';
    end if;

    if v_target is not null and v_end_reason = 'called'
       and coalesce(v_active_best, 0) >= v_target then
      raise exception 'a called game cannot have a player at the target';
    end if;
  elsif v_winner_id is not null and exists (
    select 1
    from public.game_participants as participant
    where participant.game_id = target_game_id
      and participant.profile_id = v_winner_id
      and participant.concession_order is not null
  ) then
    -- An older app keeps the stored concessions; its winner must respect them.
    raise exception 'a player who conceded cannot be the winner';
  end if;

  -- Write ---------------------------------------------------------------------
  perform set_config('app.skip_rollup_trigger', 'true', true);

  update public.games
  set
    winner_profile_id = v_winner_id,
    corrected_at = now(),
    end_reason = case when v_sends_end then v_end_reason else public.games.end_reason end,
    target_prestige = case when v_sends_end then v_target else public.games.target_prestige end
  where public.games.id = target_game_id;

  -- Winner and concession fields change in one statement, so each row passes
  -- the conceder-cannot-win check with its final values.
  update public.game_participants as participant
  set
    total_prestige = coalesce((source.item->>'total_prestige')::numeric, 0),
    direct_prestige = coalesce((source.item->>'direct_prestige')::numeric, 0),
    assist_prestige_received = coalesce((source.item->>'assist_prestige_received')::numeric, 0),
    objective_prestige = coalesce((source.item->>'objective_prestige')::numeric, 0),
    score = coalesce((source.item->>'score')::numeric, 0),
    assists = coalesce((source.item->>'assists')::int, 0),
    failures = coalesce((source.item->>'failures')::int, 0),
    contracts = coalesce((source.item->>'contracts')::int, 0),
    is_winner = coalesce(participant.profile_id = v_winner_id, false),
    conceded_after_round = case
      when v_sends_end then nullif(source.item->>'conceded_after_round', '')::int
      else participant.conceded_after_round
    end,
    concession_order = case
      when v_sends_end then nullif(source.item->>'concession_order', '')::int
      else participant.concession_order
    end,
    concession_reason = case
      when not v_sends_end then participant.concession_reason
      when nullif(source.item->>'concession_order', '') is null then null
      else coalesce(nullif(source.item->>'concession_reason', ''), 'conceded')
    end
  from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb)) as source(item)
  where participant.game_id = target_game_id
    and participant.profile_id = nullif(source.item->>'profile_id', '')::uuid;

  delete from public.game_rounds
  where public.game_rounds.game_id = target_game_id;

  insert into public.game_rounds (
    game_id,
    participant_id,
    round_index,
    prestige,
    contracts,
    failures,
    assist_recipients,
    assist_prestige_recipients,
    objective_count,
    objective_prestige,
    created_at
  )
  select
    target_game_id,
    participants.id,
    coalesce((round_rows.item->>'round_index')::int, 0),
    coalesce((round_rows.item->>'prestige')::numeric, 0),
    coalesce((round_rows.item->>'contracts')::int, 0),
    coalesce((round_rows.item->>'failures')::int, 0),
    coalesce(round_rows.item->'assist_recipients', '{}'::jsonb),
    coalesce(round_rows.item->'assist_prestige_recipients', '{}'::jsonb),
    coalesce((round_rows.item->>'objective_count')::int, 0),
    coalesce((round_rows.item->>'objective_prestige')::numeric, 0),
    coalesce(nullif(round_rows.item->>'created_at', '')::timestamptz, now())
  from jsonb_array_elements(coalesce(payload->'rounds', '[]'::jsonb)) as round_rows(item)
  join public.game_participants as participants
    on participants.game_id = target_game_id
   and participants.profile_id = nullif(round_rows.item->>'participant_id', '')::uuid;

  perform private.apply_completed_game_round_meta(target_game_id, payload);

  -- Ratings follow the corrected result: concessions, winner and turns all
  -- feed ELO, and every later game's rating depends on this one.
  perform private.refresh_all_elo_snapshots();

  return target_game_id;
end;
$function$;

revoke execute on function public.correct_completed_game(uuid, jsonb)
  from public, anon;
grant execute on function public.correct_completed_game(uuid, jsonb)
  to authenticated;

notify pgrst, 'reload schema';
