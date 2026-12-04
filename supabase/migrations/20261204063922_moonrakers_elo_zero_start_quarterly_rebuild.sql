-- get_player_profile_screen falls back to 1000 when a player has no rating.
-- Rewrite those fallbacks to the new starting value in place rather than
-- restating that whole function; every bare 1000 in it is an ELO default.
do $patch$
declare
  definition text;
  hits int;
begin
  select pg_get_functiondef(p.oid) into definition
  from pg_proc as p
  join pg_namespace as ns on ns.oid = p.pronamespace
  where ns.nspname = 'public' and p.proname = 'get_player_profile_screen';

  if definition is null then
    raise notice 'get_player_profile_screen not found; nothing to patch';
    return;
  end if;

  hits := (length(definition) - length(regexp_replace(definition, '\m1000\M', '', 'g'))) / 4;
  if hits = 0 then
    return;
  end if;
  if hits > 8 then
    raise exception 'get_player_profile_screen has % bare 1000s; expected only the ELO defaults', hits;
  end if;

  execute regexp_replace(definition, '\m1000\M', '0', 'g');
end;
$patch$;

-- Rebuild every rating on the new scale and with the quarterly tables.
select private.refresh_all_elo_snapshots();
