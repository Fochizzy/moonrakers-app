-- Reopen a finished game from History to make corrections.
--
-- 1. game_rounds gains the turn structure the client already tracks but never
--    persisted: which rounds are side rounds (bonus objectives, head-to-head
--    placements, prestige lost on a mission), which main round they belong to,
--    and the head-to-head score bonus. Without these, a reloaded game shows
--    side rounds as extra turns and loses head-to-head score.
-- 2. games.corrected_at records when a host last corrected a game.
-- 3. public.correct_completed_game replaces a finished game's rounds, totals
--    and winner in place. The game keeps its id, date, group and participants;
--    only the host can correct it, and the participant set cannot change, so no
--    player re-authorization is needed. Participant rows are updated rather
--    than re-inserted, so the per-insert rollup trigger does not fire; the
--    client refreshes rollups afterwards exactly as it does after a save.

alter table public.game_rounds
  add column if not exists meta_type text,
  add column if not exists linked_round_index integer,
  add column if not exists head_to_head_score_bonus numeric not null default 0;

alter table public.game_rounds
  drop constraint if exists game_rounds_meta_type_check;

alter table public.game_rounds
  add constraint game_rounds_meta_type_check
  check (
    meta_type is null
    or meta_type in (
      'main',
      'bonusObjective',
      'headToHeadFirstPlace',
      'headToHeadSecondPlace',
      'prestigeLoss'
    )
  );

alter table public.games
  add column if not exists corrected_at timestamptz;

create or replace function private.apply_completed_game_round_meta(
  target_game_id uuid,
  payload jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.game_rounds as round_row
  set
    meta_type = case
      when round_rows.item->>'meta_type' in (
        'main',
        'bonusObjective',
        'headToHeadFirstPlace',
        'headToHeadSecondPlace',
        'prestigeLoss'
      ) then round_rows.item->>'meta_type'
      else null
    end,
    linked_round_index = case
      when jsonb_typeof(round_rows.item->'linked_round_index') = 'number'
        then (round_rows.item->>'linked_round_index')::int
      else null
    end,
    head_to_head_score_bonus = coalesce(
      (round_rows.item->>'head_to_head_score_bonus')::numeric,
      0
    )
  from jsonb_array_elements(coalesce(payload->'rounds', '[]'::jsonb)) as round_rows(item)
  where round_row.game_id = target_game_id
    and round_row.round_index = coalesce((round_rows.item->>'round_index')::int, -1);
end;
$$;

revoke all on function private.apply_completed_game_round_meta(uuid, jsonb)
  from public, anon, authenticated;

create or replace function public.save_completed_game(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_host_id uuid := auth.uid();
  v_requested_host_id uuid := nullif(payload->>'host_profile_id', '')::uuid;
  v_draft_id uuid := nullif(payload->>'client_game_id', '')::uuid;
  v_requested_group_id uuid := nullif(payload->>'group_id', '')::uuid;
  v_group_authorized boolean := false;
  v_existing_game_id uuid;
  v_game_id uuid;
begin
  if v_host_id is null or v_requested_host_id is null or v_requested_host_id <> v_host_id then
    raise exception 'host_profile_id must match the authenticated profile';
  end if;

  if v_draft_id is null then
    raise exception 'client_game_id is required for player authorization';
  end if;

  select game.id
  into v_existing_game_id
  from public.games as game
  where game.client_game_id = v_draft_id
    and game.host_profile_id = v_host_id;

  if v_existing_game_id is not null then
    return v_existing_game_id;
  end if;

  if not exists (
    select 1
    from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb)) as participant(item)
    where nullif(participant.item->>'profile_id', '')::uuid = v_host_id
  ) then
    raise exception 'The host must be a game participant';
  end if;

  if v_requested_group_id is not null then
    select exists (
      select 1
      from public.groups as saved_group
      where saved_group.id = v_requested_group_id
        and (
          select count(distinct member.profile_id)
          from public.group_members as member
          where member.group_id = saved_group.id
        ) between 2 and 5
        and exists (
          select 1
          from public.group_members as host_membership
          where host_membership.group_id = saved_group.id
            and host_membership.profile_id = v_host_id
        )
        and not exists (
          select 1
          from public.group_members as member
          where member.group_id = saved_group.id
            and not exists (
              select 1
              from private.group_member_authorizations as authorization_row
              where authorization_row.group_id = saved_group.id
                and authorization_row.profile_id = member.profile_id
            )
        )
        and not exists (
          select 1
          from public.group_members as member
          where member.group_id = saved_group.id
            and not exists (
              select 1
              from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb))
                as participant(item)
              where nullif(participant.item->>'profile_id', '')::uuid = member.profile_id
            )
        )
        and not exists (
          select 1
          from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb))
            as participant(item)
          where not exists (
            select 1
            from public.group_members as member
            where member.group_id = saved_group.id
              and member.profile_id = nullif(participant.item->>'profile_id', '')::uuid
          )
        )
    ) into v_group_authorized;
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(payload->'participants', '[]'::jsonb)) as participant(item)
    where nullif(participant.item->>'profile_id', '')::uuid <> v_host_id
      and not v_group_authorized
      and not exists (
        select 1
        from private.player_add_authorizations as authorization_row
        where authorization_row.host_profile_id = v_host_id
          and authorization_row.draft_id = v_draft_id
          and authorization_row.subject_profile_id =
            nullif(participant.item->>'profile_id', '')::uuid
          and authorization_row.expires_at > now()
      )
  ) then
    raise exception 'Player authorization expired. Re-enter the player passcode';
  end if;

  v_game_id := private.save_completed_game_unverified(payload);

  perform private.apply_completed_game_round_meta(v_game_id, payload);

  delete from private.player_add_authorizations
  where host_profile_id = v_host_id
    and draft_id = v_draft_id;

  return v_game_id;
end;
$$;

create or replace function public.correct_completed_game(
  target_game_id uuid,
  payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_host_id uuid := auth.uid();
  v_game_host_id uuid;
  v_winner_id uuid := nullif(payload->>'winner_profile_id', '')::uuid;
  v_existing_count int;
  v_payload_count int;
  v_payload_distinct_count int;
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

  perform set_config('app.skip_rollup_trigger', 'true', true);

  update public.games
  set
    winner_profile_id = v_winner_id,
    corrected_at = now()
  where public.games.id = target_game_id;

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
    is_winner = coalesce(participant.profile_id = v_winner_id, false)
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

  return target_game_id;
end;
$$;

revoke execute on function public.correct_completed_game(uuid, jsonb)
  from public, anon;
grant execute on function public.correct_completed_game(uuid, jsonb)
  to authenticated;

notify pgrst, 'reload schema';
