-- The official quarterly replay is defined in 20261204063813 and patched by
-- 20261204065655 (concessions and called games) and 20261204154656 (turns).
-- Pin both checked-in and deployed bodies after verifying their calculations
-- match aside from comments/whitespace. Ignore only CRLF changes. Refuse a
-- changed engine both at installation and on subsequent reads. An engine
-- migration must review and regenerate this projection alongside its tests.
create function private.table_quarterly_elo_source()
returns text language plpgsql stable set search_path = ''
as $fn$
declare
  source_text text;
  engine record;
  replay text;
begin
  for engine in select * from (values
    ('private.refresh_all_elo_snapshots()'::regprocedure,
     array['a60163919485d8c656d3a72b56c59c9f000a757fa10fed2f2f808643d3ef2f30',
           '3108e52b02acb9c9a9de0c37694c8a183ed7ebd04b5437db0fb6f43ffdf7d240']),
    ('private.elo_field_standing(numeric,numeric,integer)'::regprocedure,
     array['0189bd0e7dcd5ee2c41e6788e450b59ce812d19f9d5b23e6f4dd33ce0e337c86']),
    ('private.elo_apply_game(jsonb,text[],numeric[],text,numeric,numeric[],numeric[])'::regprocedure,
     array['5728307ee20ed122ab5668cfc9070779abf3e77908165b23e02bd2478286b4f2',
           '6566934172956837a2382e74f099ea2a49b57965de7440c4d7c6feb5bac47174'])
  ) as expected(routine, fingerprints) loop
    select replace(p.prosrc, chr(13), '') into source_text
      from pg_catalog.pg_proc p where p.oid=engine.routine;
    if (encode(sha256(convert_to(source_text,'UTF8')),'hex') = any(engine.fingerprints)) is not true then
      raise exception 'Quarterly Elo engine changed. Review the Table projection.';
    end if;
    if engine.routine = 'private.refresh_all_elo_snapshots()'::regprocedure then
      replay := source_text;
    end if;
  end loop;
  return replay;
end;
$fn$;
revoke all on function private.table_quarterly_elo_source() from public, anon, authenticated, service_role;

-- Compile only declarations and the per-game scoring loop, ending before
-- either leaderboard is built. The official loop orders by UTC finish time
-- and game UUID. Each game is independent until elo_apply_game, so all three
-- finished-game scans can be limited to the same quarter before scoring.
do $migration$
declare
  src text := private.table_quarterly_elo_source();
  vars_end integer := strpos(src,'  all_state     jsonb');
  loop_start integer := strpos(src,'  for game_rec in');
  loop_end integer := strpos(src,'    all_state := private.elo_apply_game(');
  calculations text;
  body text;
begin
  if vars_end <= 0 or loop_start <= vars_end or loop_end <= loop_start then
    raise exception 'Unexpected Elo calculation boundaries';
  end if;
  calculations := substr(src,loop_start,loop_end-loop_start);
  if cardinality(string_to_array(calculations,'g.status = ''finished''')) <> 4 then
    raise exception 'Unexpected Elo game scans';
  end if;
  calculations := replace(calculations,'g.status = ''finished''',
    $scope$g.status = 'finished' and coalesce(g.finished_at,g.created_at) >= utc_start
       and coalesce(g.finished_at,g.created_at) < utc_end$scope$);

  body := left(src,vars_end-1) || $start$
  quarter_state jsonb := '{}'::jsonb;
  before_game jsonb;
  after_game jsonb;
begin
  perform private.table_quarterly_elo_source();
$start$ || calculations || $finish$
    if game_rec.id = target_game then before_game := quarter_state; end if;
    quarter_state := private.elo_apply_game(
      quarter_state, game_parts::text[], actual_scores, winner_id::text, effective_k,
      game_rec.end_scores, game_rec.total_prestiges
    );
    if game_rec.id = target_game then after_game := quarter_state; end if;
  end loop;

  -- Later games can move the displayed rating, never the measured delta.
  if after_game is null then return; end if;
  return query
    select p.id, (quarter_state->p.id::text->>'r')::integer,
           (after_game->p.id::text->>'r')::integer - coalesce((before_game->p.id::text->>'r')::integer,0)
    from unnest(linked_profiles) as p(id)
    where p.id is not null and after_game ? p.id::text;
end;
$finish$;
  execute format($sql$
    create function private.replay_table_quarter(target_game uuid, linked_profiles uuid[],
      utc_start timestamptz, utc_end timestamptz)
    returns table(profile_key uuid, rating integer, delta integer)
    language plpgsql stable set search_path = '' as %L
  $sql$,body);
end;
$migration$;
revoke all on function private.replay_table_quarter(uuid,uuid[],timestamptz,timestamptz)
  from public, anon, authenticated, service_role;

-- Only the verified Table service supplies the client game UUID, original
-- first seat and Table-order links. A null slot has no permission to display
-- a name or rating. Older games do not need a card log or any private stats.
create function public.table_quarterly_elo(p_game_id uuid, p_profiles uuid[], p_first_seat integer)
returns jsonb language plpgsql stable security definer set search_path = ''
as $fn$
declare
  saved uuid;
  quarter_start timestamp;
  seats integer := cardinality(p_profiles);
  ratings jsonb;
  unrated constant jsonb := '{"status":"unrated"}';
begin
  if p_game_id is null or array_ndims(p_profiles) is distinct from 1
    or array_lower(p_profiles,1) <> 1 or seats not between 2 and 5
    or p_first_seat is null or p_first_seat not between 0 and seats-1
    or not exists (select 1 from unnest(p_profiles) x where x is not null)
    or exists (select 1 from unnest(p_profiles) x where x is not null group by x having count(*) > 1)
  then return unrated; end if;

  select g.id, date_trunc('quarter',coalesce(g.finished_at,g.created_at) at time zone 'UTC')
  into saved, quarter_start from public.games g
  where g.client_game_id=p_game_id and g.status='finished';
  if not found then return '{"status":"pending"}'::jsonb; end if;
  if quarter_start is null or not isfinite(quarter_start)
    or (select count(*) from public.game_participants gp where gp.game_id=saved) <> seats
    or exists (
      select 1 from unnest(p_profiles) with ordinality links(id,n)
      where links.id is not null and not exists (
        select 1 from public.game_participants gp
        where gp.game_id=saved and gp.start_order=(links.n-1-p_first_seat+seats)%seats
          and gp.profile_id=links.id
      )
    ) then return unrated; end if;

  select jsonb_agg(jsonb_build_object(
    'seat',links.n-1,'name',p.player_name,'rating',r.rating,'delta',r.delta
  ) order by links.n) into ratings
  from private.replay_table_quarter(saved,p_profiles,
      quarter_start at time zone 'UTC', (quarter_start + interval '3 months') at time zone 'UTC') r
  join unnest(p_profiles) with ordinality links(id,n) on links.id=r.profile_key
  join public.profiles p on p.id=links.id and p.deleted_at is null and not p.is_guest;

  if ratings is null then return unrated; end if;
  return jsonb_build_object('status','ready','quarter',to_char(quarter_start,'"Q"Q YYYY'),'rows',ratings);
end;
$fn$;

revoke all on function public.table_quarterly_elo(uuid,uuid[],integer) from public, anon, authenticated;
grant execute on function public.table_quarterly_elo(uuid,uuid[],integer) to service_role;
