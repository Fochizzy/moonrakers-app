-- Account deletion has failed for every user since 20260817210532 added
-- profiles_username_only_check (display_name is null, or equals player_name).
-- delete_my_profile wrote display_name = 'Mx. Doe' next to
-- player_name = 'deleted-<id>', so its UPDATE raised 23514 and the whole call
-- rolled back before the auth user was removed. No profile was ever deleted.
--
-- The profile row stays behind as an anonymised tombstone on purpose:
-- games.winner_profile_id keeps pointing at it so the ELO replay can see that
-- the winner is no longer a participant and score that game as a draw. Because
-- the row is updated rather than deleted, none of the ON DELETE rules on the
-- tables that reference profiles ever fire. This version does their work
-- itself: it removes the account's own data (draft, rollup, import record,
-- passcode, authorizations, lockout counters) and detaches the reports and
-- guest rows that would have been set to null, then removes the auth user.

create or replace function public.delete_my_profile()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_profile_id uuid := (select auth.uid());
  replacement_name constant text := 'Mx. Doe';
begin
  if current_profile_id is null then
    raise exception 'authenticated profile required';
  end if;

  if not exists (
    select 1
    from public.profiles
    where public.profiles.id = current_profile_id
      and public.profiles.deleted_at is null
  ) then
    raise exception 'active profile not found';
  end if;

  delete from public.group_members
  where public.group_members.profile_id = current_profile_id;

  delete from public.groups
  where public.groups.created_by = current_profile_id;

  -- Clearing profile_id keeps the game structure while the ELO replay leaves
  -- this player out of every later recalculation.
  update public.game_participants
  set profile_id = null,
      player_name_snapshot = replacement_name,
      display_name_snapshot = replacement_name,
      color_snapshot = null,
      assigned_card_art_index_snapshot = null
  where public.game_participants.profile_id = current_profile_id;

  -- winner_profile_id is intentionally left pointing at the tombstone row.
  update public.games
  set host_profile_id = null
  where public.games.host_profile_id = current_profile_id;

  -- Rows that ON DELETE CASCADE would have removed with the profile.
  delete from public.user_game_drafts
  where public.user_game_drafts.profile_id = current_profile_id;

  delete from public.personal_stats_rollups
  where public.personal_stats_rollups.profile_id = current_profile_id;

  delete from public.profile_migrations
  where public.profile_migrations.profile_id = current_profile_id;

  delete from private.player_passcodes
  where private.player_passcodes.profile_id = current_profile_id;

  delete from private.player_passcode_failures
  where private.player_passcode_failures.host_profile_id = current_profile_id
     or private.player_passcode_failures.subject_profile_id = current_profile_id;

  delete from private.player_add_authorizations
  where private.player_add_authorizations.host_profile_id = current_profile_id
     or private.player_add_authorizations.subject_profile_id = current_profile_id;

  delete from private.group_member_authorizations
  where private.group_member_authorizations.profile_id = current_profile_id;

  delete from private.guest_passcode_failures
  where private.guest_passcode_failures.guest_profile_id = current_profile_id;

  -- References that ON DELETE SET NULL would have detached.
  update public.bug_reports
  set profile_id = null
  where public.bug_reports.profile_id = current_profile_id;

  update public.client_error_reports
  set profile_id = null
  where public.client_error_reports.profile_id = current_profile_id;

  update public.profiles
  set created_by = null
  where public.profiles.created_by = current_profile_id;

  -- display_name must be null: profiles_username_only_check accepts only null
  -- or an exact copy of player_name, and the tombstone has no display name.
  update public.profiles
  set player_name = concat('deleted-', replace(current_profile_id::text, '-', '')),
      display_name = null,
      favorite_color = null,
      assigned_card_art_index = null,
      deleted_at = now(),
      updated_at = now()
  where public.profiles.id = current_profile_id;

  delete from auth.users
  where auth.users.id = current_profile_id;

  return jsonb_build_object(
    'status', 'ok',
    'replacement_name', replacement_name,
    'deleted_auth_user_id', current_profile_id
  );
end;
$$;

revoke all on function public.delete_my_profile() from public;
revoke all on function public.delete_my_profile() from anon;
grant execute on function public.delete_my_profile() to authenticated;
grant execute on function public.delete_my_profile() to service_role;
