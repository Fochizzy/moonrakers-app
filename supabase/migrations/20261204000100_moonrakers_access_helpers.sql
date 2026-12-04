-- One definition of who may see what, shared by RLS policies and by every
-- SECURITY DEFINER read function (docs/access-model.md).
--
-- A signed-in player can see:
--   * their own profile;
--   * guest profiles they created;
--   * profiles that share a group with them;
--   * profiles they have played, or recorded, a finished game with.
-- A group is visible to its creator, its members, and anyone who played in
-- (or recorded) a finished game filed in it.
-- A game is visible to its host, its participants, and anyone who can see the
-- group it was filed in.
--
-- The helpers live in their own schema, authz, because RLS policies are
-- evaluated with the caller's privileges and the private schema is closed to
-- authenticated on purpose. authz holds nothing else; it is not exposed
-- through PostgREST (only public is), and every function in it is
-- SECURITY DEFINER with an empty search_path.

create schema if not exists authz;
revoke all on schema authz from public;
revoke all on schema authz from anon;
grant usage on schema authz to authenticated, service_role;

-- The visible-id sets are the single source of truth. Policies use them as
-- `id in (select authz.visible_profile_ids())`, which Postgres evaluates once
-- per statement; the boolean helpers below are defined from the same sets.
create or replace function authz.visible_profile_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select auth.uid() as id
  ),
  my_groups as (
    select gm.group_id
    from public.group_members gm, me
    where gm.profile_id = me.id
    union
    select g.id
    from public.groups g, me
    where g.created_by = me.id
  ),
  my_games as (
    select gp.game_id
    from public.game_participants gp
    join public.games g on g.id = gp.game_id, me
    where gp.profile_id = me.id
      and g.status = 'finished'
    union
    select g.id
    from public.games g, me
    where g.host_profile_id = me.id
      and g.status = 'finished'
  )
  select me.id from me where me.id is not null
  union
  select p.id
  from public.profiles p, me
  where p.created_by = me.id
  union
  select gm.profile_id
  from public.group_members gm
  where gm.group_id in (select group_id from my_groups)
  union
  select gp.profile_id
  from public.game_participants gp
  where gp.game_id in (select game_id from my_games)
    and gp.profile_id is not null
$$;

create or replace function authz.visible_group_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select gm.group_id
  from public.group_members gm
  where gm.profile_id = auth.uid()
  union
  select g.id
  from public.groups g
  where g.created_by = auth.uid()
  union
  select g.group_id
  from public.games g
  where g.group_id is not null
    and g.status = 'finished'
    and (
      g.host_profile_id = auth.uid()
      or exists (
        select 1
        from public.game_participants gp
        where gp.game_id = g.id
          and gp.profile_id = auth.uid()
      )
    )
$$;

create or replace function authz.visible_game_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select g.id
  from public.games g
  where g.host_profile_id = auth.uid()
  union
  select gp.game_id
  from public.game_participants gp
  where gp.profile_id = auth.uid()
  union
  select g.id
  from public.games g
  where g.group_id in (select authz.visible_group_ids())
$$;

create or replace function authz.can_view_profile(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target is not null
    and exists (select 1 from authz.visible_profile_ids() as v(id) where v.id = target)
$$;

create or replace function authz.can_view_group(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target is not null
    and exists (select 1 from authz.visible_group_ids() as v(id) where v.id = target)
$$;

create or replace function authz.can_view_game(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target is not null
    and exists (select 1 from authz.visible_game_ids() as v(id) where v.id = target)
$$;

-- For read RPCs that take a target player: raises insufficient_privilege
-- (SQLSTATE 42501) unless the caller may see that player.
create or replace function authz.assert_can_view_profile(target uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'sign in to view player analytics' using errcode = '42501';
  end if;
  if not authz.can_view_profile(target) then
    raise exception 'you can only view players you share a group or a game with'
      using errcode = '42501';
  end if;
end
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'authz.visible_profile_ids()',
    'authz.visible_group_ids()',
    'authz.visible_game_ids()',
    'authz.can_view_profile(uuid)',
    'authz.can_view_group(uuid)',
    'authz.can_view_game(uuid)',
    'authz.assert_can_view_profile(uuid)'
  ]
  loop
    execute format('revoke all on function %s from public', fn);
    execute format('revoke all on function %s from anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end
$$;

-- Interface between the save pipeline and the rating engine. Callers (game
-- save, game delete, the refresh queue) call this after a finished game is
-- written or removed; the rating engine decides how much to recompute. For
-- now it runs the existing full replay.
create or replace function private.refresh_elo_after_game(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.refresh_elo_rollups();
end
$$;

revoke all on function private.refresh_elo_after_game(uuid) from public;
revoke all on function private.refresh_elo_after_game(uuid) from anon;
revoke all on function private.refresh_elo_after_game(uuid) from authenticated;
