-- A device keeps a valid access token for up to an hour after its account is
-- deleted (delete_my_profile), and the API checks only the token. The previous
-- migration stopped such a token from reviving the tombstone through
-- profiles_update_self and set_my_player_name, but it could still attach new
-- rows, some with real names in them, to the deleted account:
--   - a game draft (write_game_draft_v2, or the user_game_drafts policies);
--   - a whole finished game (save_completed_game, restore_game_backup);
--   - a guest (create_guest_profile) or a group (groups_insert_self_created,
--     create_verified_group);
--   - an add-player authorization (verify_player_passcode) or a passcode;
--   - a bug report with any reporter_name, an error report, or a
--     profile_migrations row.
--
-- Rather than repeat a check in each of those, and in whatever is added next,
-- this guards the column where each such row names its owner. A trigger on it
-- refuses a deleted profile:
--   profile_id       user_game_drafts, bug_reports, client_error_reports,
--                    profile_migrations, private.player_passcodes
--   created_by       profiles (the guests a player creates), groups
--   host_profile_id  games, private.player_add_authorizations
--
-- The check runs on INSERT, and on an UPDATE that changes the column to a
-- deleted profile. Rows that already point at a deleted profile are left
-- alone. delete_my_profile only clears these columns, and a guest claim
-- re-keys them to the claiming account, so neither trips the check. Game
-- corrections and deletions already require host_profile_id = auth.uid(),
-- which no row holds for a deleted account once delete_my_profile has run.
--
-- A write that starts while the deletion is still running must not slip past
-- it either: deleted_at is set only as the deletion commits, after it has
-- cleaned the player's rows. delete_my_profile takes an advisory lock on the
-- profile before anything else and holds it until it commits. The check takes
-- the same lock shared and keeps it until the writer's own commit, so a
-- deletion that starts later waits for the write and then cleans what it
-- wrote. If a deletion holds it already, the write is refused at once rather
-- than made to wait: some writers hold rows the deletion writes later when
-- they reach this check (verify_player_passcode removes passcode failures
-- before it adds an authorization; restore_game_backup locks a group before
-- it adds a game), and waiting there would deadlock them with the deletion.

-- VOLATILE, so the deleted_at read below takes a snapshot after the lock is
-- held and sees a deletion that committed meanwhile; a STABLE function would
-- keep the snapshot its caller started with.
create or replace function private.refuse_deleted_profile(target_profile_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if target_profile_id is null then
    return;
  end if;

  if not pg_try_advisory_xact_lock_shared(hashtext('public.delete_my_profile'), hashtext(target_profile_id::text)) then
    raise exception 'This profile is being deleted.'
      using errcode = 'insufficient_privilege',
            detail = 'New rows cannot be created for a profile that is being deleted.';
  end if;

  if exists (
    select 1
    from public.profiles
    where public.profiles.id = target_profile_id
      and public.profiles.deleted_at is not null
  ) then
    raise exception 'This profile has been deleted.'
      using errcode = 'insufficient_privilege',
            detail = 'New rows cannot be created for a deleted profile.';
  end if;
end;
$$;

-- One trigger function per owner column, so each reads its column directly.
-- The UPDATE test is a nested IF because OLD has no value on INSERT.
create or replace function private.refuse_deleted_profile_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.profile_id is not distinct from old.profile_id then
      return new;
    end if;
  end if;
  perform private.refuse_deleted_profile(new.profile_id);
  return new;
end;
$$;

create or replace function private.refuse_deleted_created_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.created_by is not distinct from old.created_by then
      return new;
    end if;
  end if;
  perform private.refuse_deleted_profile(new.created_by);
  return new;
end;
$$;

create or replace function private.refuse_deleted_host_profile_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.host_profile_id is not distinct from old.host_profile_id then
      return new;
    end if;
  end if;
  perform private.refuse_deleted_profile(new.host_profile_id);
  return new;
end;
$$;

-- Triggers never need EXECUTE on their function, so nobody gets it.
revoke all on function private.refuse_deleted_profile(uuid) from public, anon, authenticated;
revoke all on function private.refuse_deleted_profile_id() from public, anon, authenticated;
revoke all on function private.refuse_deleted_created_by() from public, anon, authenticated;
revoke all on function private.refuse_deleted_host_profile_id() from public, anon, authenticated;

-- BEFORE triggers fire in name order. On user_game_drafts this one fires before
-- user_game_drafts_bump_revision, so a refused draft is not given a revision;
-- on profiles, profiles_enforce_unique_display_name fires first and only reads.
create trigger refuse_deleted_owner
before insert or update of profile_id on public.user_game_drafts
for each row execute function private.refuse_deleted_profile_id();

create trigger refuse_deleted_owner
before insert or update of profile_id on public.bug_reports
for each row execute function private.refuse_deleted_profile_id();

create trigger refuse_deleted_owner
before insert or update of profile_id on public.client_error_reports
for each row execute function private.refuse_deleted_profile_id();

create trigger refuse_deleted_owner
before insert or update of profile_id on public.profile_migrations
for each row execute function private.refuse_deleted_profile_id();

create trigger refuse_deleted_owner
before insert or update of profile_id on private.player_passcodes
for each row execute function private.refuse_deleted_profile_id();

create trigger refuse_deleted_owner
before insert or update of created_by on public.profiles
for each row execute function private.refuse_deleted_created_by();

create trigger refuse_deleted_owner
before insert or update of created_by on public.groups
for each row execute function private.refuse_deleted_created_by();

create trigger refuse_deleted_owner
before insert or update of host_profile_id on public.games
for each row execute function private.refuse_deleted_host_profile_id();

create trigger refuse_deleted_owner
before insert or update of host_profile_id on private.player_add_authorizations
for each row execute function private.refuse_deleted_host_profile_id();
