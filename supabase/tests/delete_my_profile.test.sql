-- Run with psql -v ON_ERROR_STOP=1 against a disposable database with the app migrations.
begin;

create function pg_temp.assert_delete(condition boolean, detail text)
returns void language plpgsql as $$
begin
  if condition is distinct from true then
    raise exception '%', detail;
  end if;
end;
$$;

select set_config('app.skip_rollup_trigger', 'true', true);

-- 21 deletes their account; 22 is a teammate whose data must survive untouched.
insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-000000000021', 'delete-me@example.invalid'),
  ('10000000-0000-4000-8000-000000000022', 'delete-mate@example.invalid');
insert into public.profiles (id, player_name, display_name, favorite_color, assigned_card_art_index) values
  ('10000000-0000-4000-8000-000000000021', 'DeleteMe', 'DeleteMe', 'red', 3),
  ('10000000-0000-4000-8000-000000000022', 'DeleteMate', 'DeleteMate', 'blue', 4);
insert into public.profiles (id, player_name, is_guest, created_by) values
  ('10000000-0000-4000-8000-000000000023', 'DeleteGuest', true, '10000000-0000-4000-8000-000000000021');

insert into public.groups (id, created_by, name) values
  ('40000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000021', 'Owned by the deleted player'),
  ('40000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000022', 'Owned by the teammate');
insert into public.group_members (group_id, profile_id, position) values
  ('40000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000021', 0),
  ('40000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000022', 1),
  ('40000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000022', 0),
  ('40000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000021', 1);

-- Game 21 was hosted and won by the deleted player; game 22 by the teammate.
insert into public.games (id, host_profile_id, winner_profile_id, created_at, finished_at) values
  ('20000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000021', '2026-12-01', '2026-12-01'),
  ('20000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000022', '2026-12-02', '2026-12-02');
insert into public.game_participants (
  id, game_id, profile_id, player_name_snapshot, display_name_snapshot,
  color_snapshot, assigned_card_art_index_snapshot, start_order, is_winner
) values
  ('30000000-0000-4000-8000-000000000021', '20000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000021', 'DeleteMe', 'DeleteMe', 'red', 3, 0, true),
  ('30000000-0000-4000-8000-000000000022', '20000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000022', 'DeleteMate', 'DeleteMate', 'blue', 4, 1, false),
  ('30000000-0000-4000-8000-000000000023', '20000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000022', 'DeleteMate', 'DeleteMate', 'blue', 4, 0, true),
  ('30000000-0000-4000-8000-000000000024', '20000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000021', 'DeleteMe', 'DeleteMe', 'red', 3, 1, false);

insert into public.user_game_drafts (profile_id, phase, payload) values
  ('10000000-0000-4000-8000-000000000021', 'in_progress', '{"players": ["DeleteMe"]}'),
  ('10000000-0000-4000-8000-000000000022', 'setup', '{}');

-- The rollup trigger rebuilds charts from live games; this test only needs the rows.
alter table public.personal_stats_rollups disable trigger personal_stats_rollups_attach_charts;
insert into public.personal_stats_rollups (profile_id, payload) values
  ('10000000-0000-4000-8000-000000000021', '{}'),
  ('10000000-0000-4000-8000-000000000022', '{}');
alter table public.personal_stats_rollups enable trigger personal_stats_rollups_attach_charts;

insert into public.profile_migrations (profile_id, migration_payload) values
  ('10000000-0000-4000-8000-000000000021', '{"games": []}');

insert into private.player_passcodes (profile_id, passcode_hash) values
  ('10000000-0000-4000-8000-000000000021', 'hash-of-deleted-player'),
  ('10000000-0000-4000-8000-000000000022', 'hash-of-teammate');
insert into private.player_add_authorizations (host_profile_id, draft_id, subject_profile_id, expires_at) values
  ('10000000-0000-4000-8000-000000000022', '50000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000021', now() + interval '1 hour'),
  ('10000000-0000-4000-8000-000000000021', '50000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000022', now() + interval '1 hour');
insert into private.player_passcode_failures (host_profile_id, subject_profile_id, failed_attempts) values
  ('10000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000021', 2);
insert into private.group_member_authorizations (group_id, profile_id) values
  ('40000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000021'),
  ('40000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000022');

insert into public.bug_reports (id, profile_id, reporter_name, description) values
  ('60000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000021', 'DeleteMe', 'The chart was blank.');
insert into public.client_error_reports (id, profile_id, message) values
  ('70000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000021', 'TypeError: x is undefined');

select pg_temp.assert_delete(
  not has_function_privilege('anon', 'public.delete_my_profile()', 'execute'),
  'a signed-out caller must not be able to delete a profile'
);

select set_config(
  'request.jwt.claims',
  '{"sub": "10000000-0000-4000-8000-000000000021", "role": "authenticated"}',
  true
);
set local role authenticated;
select public.delete_my_profile();
reset role;

-- The profile survives as an anonymised tombstone that satisfies the username-only rule.
select pg_temp.assert_delete(
  exists (
    select 1 from public.profiles
    where id = '10000000-0000-4000-8000-000000000021'
      and deleted_at is not null
      and player_name = 'deleted-10000000000040008000000000000021'
      and display_name is null
      and favorite_color is null
      and assigned_card_art_index is null
  ),
  'expected the deleted profile to become an anonymised tombstone with no display name'
);
select pg_temp.assert_delete(
  not exists (select 1 from auth.users where id = '10000000-0000-4000-8000-000000000021')
  and exists (select 1 from auth.users where id = '10000000-0000-4000-8000-000000000022'),
  'expected only the deleting user''s auth account to be removed'
);

-- Game history keeps its shape but no longer names the player.
select pg_temp.assert_delete(
  (select count(*) from public.game_participants
   where id in ('30000000-0000-4000-8000-000000000021', '30000000-0000-4000-8000-000000000024')
     and profile_id is null
     and player_name_snapshot = 'Mx. Doe'
     and display_name_snapshot = 'Mx. Doe'
     and color_snapshot is null
     and assigned_card_art_index_snapshot is null) = 2,
  'expected both of the deleted player''s seats to be anonymised and detached'
);
select pg_temp.assert_delete(
  (select count(*) from public.game_participants
   where id in ('30000000-0000-4000-8000-000000000022', '30000000-0000-4000-8000-000000000023')
     and profile_id = '10000000-0000-4000-8000-000000000022'
     and player_name_snapshot = 'DeleteMate') = 2,
  'expected the teammate''s seats to be untouched'
);
select pg_temp.assert_delete(
  exists (
    select 1 from public.games
    where id = '20000000-0000-4000-8000-000000000021'
      and host_profile_id is null
      and winner_profile_id = '10000000-0000-4000-8000-000000000021'
  )
  and exists (
    select 1 from public.games
    where id = '20000000-0000-4000-8000-000000000022'
      and host_profile_id = '10000000-0000-4000-8000-000000000022'
  ),
  'expected the hosted game to lose its host but keep the tombstone winner id'
);

-- Groups the player owned go; their seat in other groups goes; the teammate's group stays.
select pg_temp.assert_delete(
  not exists (select 1 from public.groups where id = '40000000-0000-4000-8000-000000000021')
  and exists (select 1 from public.groups where id = '40000000-0000-4000-8000-000000000022')
  and not exists (select 1 from public.group_members where profile_id = '10000000-0000-4000-8000-000000000021')
  and exists (
    select 1 from public.group_members
    where group_id = '40000000-0000-4000-8000-000000000022'
      and profile_id = '10000000-0000-4000-8000-000000000022'
  ),
  'expected group ownership and membership to be cleared for the deleted player only'
);

-- Everything ON DELETE CASCADE would have removed is gone, and only for this player.
select pg_temp.assert_delete(
  not exists (select 1 from public.user_game_drafts where profile_id = '10000000-0000-4000-8000-000000000021')
  and exists (select 1 from public.user_game_drafts where profile_id = '10000000-0000-4000-8000-000000000022'),
  'expected the deleted player''s unfinished draft to be removed'
);
select pg_temp.assert_delete(
  not exists (select 1 from public.personal_stats_rollups where profile_id = '10000000-0000-4000-8000-000000000021')
  and exists (select 1 from public.personal_stats_rollups where profile_id = '10000000-0000-4000-8000-000000000022'),
  'expected the deleted player''s analytics rollup to be removed'
);
select pg_temp.assert_delete(
  not exists (select 1 from public.profile_migrations where profile_id = '10000000-0000-4000-8000-000000000021'),
  'expected the deleted player''s import record to be removed'
);
select pg_temp.assert_delete(
  not exists (select 1 from private.player_passcodes where profile_id = '10000000-0000-4000-8000-000000000021')
  and exists (select 1 from private.player_passcodes where profile_id = '10000000-0000-4000-8000-000000000022'),
  'expected the deleted player''s passcode hash to be removed'
);
select pg_temp.assert_delete(
  not exists (
    select 1 from private.player_add_authorizations
    where host_profile_id = '10000000-0000-4000-8000-000000000021'
       or subject_profile_id = '10000000-0000-4000-8000-000000000021'
  )
  and not exists (
    select 1 from private.player_passcode_failures
    where host_profile_id = '10000000-0000-4000-8000-000000000021'
       or subject_profile_id = '10000000-0000-4000-8000-000000000021'
  )
  and not exists (
    select 1 from private.group_member_authorizations
    where profile_id = '10000000-0000-4000-8000-000000000021'
  )
  and exists (
    select 1 from private.group_member_authorizations
    where profile_id = '10000000-0000-4000-8000-000000000022'
  ),
  'expected every authorization and lockout row naming the deleted player to be removed'
);

-- What ON DELETE SET NULL would have detached is kept but no longer linked.
select pg_temp.assert_delete(
  exists (select 1 from public.bug_reports where id = '60000000-0000-4000-8000-000000000021' and profile_id is null)
  and exists (select 1 from public.client_error_reports where id = '70000000-0000-4000-8000-000000000021' and profile_id is null),
  'expected reports to survive without a link to the deleted profile'
);
select pg_temp.assert_delete(
  exists (
    select 1 from public.profiles
    where id = '10000000-0000-4000-8000-000000000023'
      and is_guest
      and deleted_at is null
      and created_by is null
  ),
  'expected guests the player created to survive without a creator'
);

-- A second call from the same token finds no active profile.
set local role authenticated;
do $$
begin
  perform public.delete_my_profile();
  raise exception 'expected a second delete to be refused';
exception
  when others then
    if sqlerrm <> 'active profile not found' then
      raise;
    end if;
end;
$$;
reset role;

rollback;
