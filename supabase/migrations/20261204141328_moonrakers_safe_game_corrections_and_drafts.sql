-- Retain the legacy table contract for setup drafts. Once gameplay starts,
-- readers must understand loss rows, pending turn edits, and corrections.
update public.user_game_drafts
set payload = payload || '{"draftFormat":2}'::jsonb
where jsonb_typeof(payload->'correction') = 'object'
   or jsonb_path_exists(payload, '$.gameplay.rounds[*] ? (@.metaType == "prestigeLoss")');

alter policy user_game_drafts_select_self on public.user_game_drafts
  using ((select auth.uid()) = profile_id and not (payload ? 'draftFormat'));
alter policy user_game_drafts_insert_self on public.user_game_drafts
  with check ((select auth.uid()) = profile_id and not (payload ? 'draftFormat'));
alter policy user_game_drafts_update_self on public.user_game_drafts
  using ((select auth.uid()) = profile_id and not (payload ? 'draftFormat'))
  with check ((select auth.uid()) = profile_id and not (payload ? 'draftFormat'));
alter policy user_game_drafts_delete_self on public.user_game_drafts
  using ((select auth.uid()) = profile_id and not (payload ? 'draftFormat'));

create function public.load_game_draft_v2(target_profile_id uuid)
returns public.user_game_drafts
language sql stable security definer set search_path = ''
as $$
  select d.* from public.user_game_drafts as d
  where d.profile_id = target_profile_id and target_profile_id = auth.uid();
$$;

create function public.write_game_draft_v2(
  target_profile_id uuid, next_draft_id uuid, next_phase text,
  next_device_updated_at timestamptz, expected_draft_id uuid,
  expected_revision bigint, next_payload jsonb
)
returns public.user_game_drafts
language plpgsql security definer set search_path = ''
as $$
declare
  saved public.user_game_drafts;
  correction_target uuid := nullif(next_payload #>> '{correction,gameId}', '')::uuid;
begin
  if auth.uid() is null or target_profile_id is distinct from auth.uid() then
    raise exception 'You can only save your own game draft.';
  end if;

  if correction_target is not null then
    -- Same lock order as Finish and Delete. A deleted or corrected game cannot
    -- acquire a stale draft while that transaction is removing the old one.
    perform 1 from public.games as game
    where game.id = correction_target and game.host_profile_id = target_profile_id
      and game.status = 'finished'
      and game.corrected_at is not distinct from
        nullif(next_payload #>> '{correction,expectedCorrectedAt}', '')::timestamptz
    for share;
    if not found or not ((next_payload->'correction') ? 'expectedCorrectedAt') then
      raise exception 'This game changed or was deleted. Reopen it from History.';
    end if;
  else
    perform pg_advisory_xact_lock(hashtextextended(next_draft_id::text, 11505));
    if exists (
      select 1 from public.games as game
      where game.host_profile_id = target_profile_id and game.client_game_id = next_draft_id
        and game.status = 'finished'
    ) then
      raise exception 'This draft was already saved as a completed game.';
    end if;
  end if;

  if next_phase in ('in_progress', 'ready_to_finish') then
    next_payload := next_payload || '{"draftFormat":2}'::jsonb;
  end if;

  if expected_draft_id is null then
    insert into public.user_game_drafts
      (profile_id, draft_id, phase, device_updated_at, payload)
    values (target_profile_id, next_draft_id, next_phase, next_device_updated_at, next_payload)
    on conflict (profile_id) do nothing
    returning * into saved;
  else
    update public.user_game_drafts as d
    set draft_id = next_draft_id, phase = next_phase,
        device_updated_at = next_device_updated_at, payload = next_payload
    where d.profile_id = target_profile_id and d.draft_id = expected_draft_id
      and d.revision = expected_revision
    returning * into saved;
  end if;
  return saved;
end;
$$;

create function public.delete_game_draft_v2(
  target_profile_id uuid, target_draft_id uuid, expected_revision bigint
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or target_profile_id is distinct from auth.uid() then
    raise exception 'You can only discard your own game draft.';
  end if;
  delete from public.user_game_drafts as d
  where d.profile_id = target_profile_id and d.draft_id = target_draft_id
    and (expected_revision is null or d.revision = expected_revision);
  if not found and exists (
    select 1 from public.user_game_drafts as d
    where d.profile_id = target_profile_id and d.draft_id = target_draft_id
  ) then
    raise exception 'Your draft changed on another device. Reopen the app before discarding it.';
  end if;
end;
$$;

create function public.correct_completed_game_v2(
  target_game_id uuid, payload jsonb, expected_corrected_at timestamptz
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  current_version timestamptz;
  saved_game_id uuid;
begin
  select game.corrected_at into current_version
  from public.games as game
  where game.id = target_game_id and game.host_profile_id = auth.uid()
    and game.status = 'finished'
  for update;
  if not found then
    raise exception 'This finished game was deleted or is unavailable.';
  end if;
  if current_version is distinct from expected_corrected_at then
    raise exception 'This game was corrected elsewhere. Discard this draft and reopen the game from History.';
  end if;

  -- Use the installed correction function so later concession-aware versions
  -- retain their own validation and save behavior.
  saved_game_id := public.correct_completed_game(target_game_id, payload);
  delete from public.user_game_drafts as d
  where d.profile_id = auth.uid()
    and d.payload #>> '{correction,gameId}' = target_game_id::text;
  return saved_game_id;
end;
$$;

create function public.save_completed_game_v2(payload jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  -- The installed save function continues to own participant authorization.
  perform set_config('app.versioned_game_save', '2', true);
  return public.save_completed_game(payload);
end;
$$;

create function private.clear_finalized_game_draft()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.user_game_drafts as d
    where d.profile_id = old.host_profile_id
      and d.payload #>> '{correction,gameId}' = old.id::text;
  elsif new.status = 'finished' and new.client_game_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.client_game_id::text, 11505));
    if current_setting('app.versioned_game_save', true) is distinct from '2' and exists (
      select 1 from public.user_game_drafts as d
      where d.profile_id = new.host_profile_id and d.draft_id = new.client_game_id
        and d.payload ? 'draftFormat'
    ) then
      raise exception 'Update Moonraker''s Analytics to finish this draft.';
    end if;
    delete from public.user_game_drafts as d
    where d.profile_id = new.host_profile_id and d.draft_id = new.client_game_id
      and jsonb_typeof(d.payload->'correction') is distinct from 'object';
  end if;
  return null;
end;
$$;

create trigger clear_finalized_game_draft
after insert or update of status or delete on public.games
for each row execute function private.clear_finalized_game_draft();

revoke all on function private.clear_finalized_game_draft() from public, anon, authenticated;
revoke all on function public.load_game_draft_v2(uuid) from public, anon;
revoke all on function public.write_game_draft_v2(uuid, uuid, text, timestamptz, uuid, bigint, jsonb) from public, anon;
revoke all on function public.delete_game_draft_v2(uuid, uuid, bigint) from public, anon;
revoke all on function public.correct_completed_game_v2(uuid, jsonb, timestamptz) from public, anon;
revoke all on function public.save_completed_game_v2(jsonb) from public, anon;
grant execute on function public.load_game_draft_v2(uuid) to authenticated;
grant execute on function public.write_game_draft_v2(uuid, uuid, text, timestamptz, uuid, bigint, jsonb) to authenticated;
grant execute on function public.delete_game_draft_v2(uuid, uuid, bigint) to authenticated;
grant execute on function public.correct_completed_game_v2(uuid, jsonb, timestamptz) to authenticated;
grant execute on function public.save_completed_game_v2(jsonb) to authenticated;

-- Corrections keep the finished game count and its original finishing date.
-- Include corrected_at when deciding whether a failed rollup refresh needs repair.
create or replace function private.reconcile_stale_rollup(target_profile_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  rollup_games integer;
  live_games integer;
  personal_rollup_at timestamptz;
  latest_personal_correction timestamptz;
  latest_change timestamptz;
  elo_rollup_at timestamptz;
  refreshed_personal boolean := false;
  refreshed_elo boolean := false;
begin
  if target_profile_id is null then
    raise exception 'target_profile_id is required';
  end if;

  select nullif(rollup.payload->'statsScreen'->'players'->'detail'->'stats'->>'games', '')::int,
         rollup.updated_at
  into rollup_games, personal_rollup_at
  from public.personal_stats_rollups as rollup
  where rollup.profile_id = target_profile_id;

  select count(distinct game.id)::int, max(game.corrected_at)
  into live_games, latest_personal_correction
  from public.game_participants as participant
  join public.games as game on game.id = participant.game_id
  where participant.profile_id = target_profile_id and game.status = 'finished';

  if rollup_games is distinct from live_games
    or (latest_personal_correction is not null
      and (personal_rollup_at is null or personal_rollup_at < latest_personal_correction)) then
    perform private.admin_refresh_analytics(target_profile_id);
    refreshed_personal := true;
  end if;

  select max(greatest(game.finished_at, game.corrected_at))
  into latest_change
  from public.games as game
  where game.status = 'finished';

  select rollup.updated_at into elo_rollup_at
  from public.global_stats_rollups as rollup where rollup.key = 'elo_leaderboard';

  if latest_change is not null and (elo_rollup_at is null or elo_rollup_at < latest_change) then
    perform private.refresh_elo_rollups();
    refreshed_elo := true;
  end if;

  return jsonb_build_object(
    'refreshed', refreshed_personal, 'refreshedElo', refreshed_elo,
    'rollupGames', rollup_games, 'liveGames', live_games
  );
end;
$$;

notify pgrst, 'reload schema';
