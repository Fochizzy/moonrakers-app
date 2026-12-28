-- Return only the signed-in seat's eligible Table games and the existing radar measurements.
create or replace function private.my_flight_radar_game(p_size integer, p_game text)
returns jsonb language sql stable security definer set search_path = '' as $radar$
  with choices as materialized (
    select q.saved as id, q.game as table_id, q.n as size, coalesce(g.finished_at,g.created_at) as played_at
    from private.flight_sample(p_size,'yours') q
    join public.games g on g.id=q.saved
    join private.table_statistics_games s on s.game_id=q.game and s.first_seat=q.first_seat
      and s.seat_count=q.n and s.origin='live' and s.complete
    left join private.flight_score_ledgers k on k.game_id=q.game
    where q.viewer_seat is not null and (select auth.uid()) is not null
      and coalesce(k.concessions,q.log->'concessions','[]'::jsonb)='[]'::jsonb
      and not exists (select from private.table_statistics_turns t where t.game_id=q.game and t.ai_mask<>0)
  ), chosen as materialized (
    select id from choices
    where p_game is null or lower(trim(p_game)) in (id::text,table_id::text)
    order by played_at desc,id desc limit 1
  )
  select jsonb_build_object(
    'games',coalesce((select jsonb_agg(jsonb_build_object('id',id,'size',size,'playedAt',played_at)
      order by played_at desc,id desc) from choices),'[]'::jsonb),
    'selectedId',(select id from chosen),
    'samples',coalesce((select jsonb_object_agg(r->>'name',r->'values') from chosen c
      cross join lateral jsonb_array_elements(private.flight_decision_rows(p_size,'yours',c.id)) r
      where r->>'section'='decisionRadar'),'{}'::jsonb)
  );
$radar$;

create or replace function public.get_my_flight_radar_game(p_size integer default null,p_game text default null)
returns jsonb language sql stable security invoker set search_path = ''
return private.my_flight_radar_game(p_size,p_game);

revoke all on function private.my_flight_radar_game(integer,text) from public,anon,authenticated,service_role;
revoke all on function public.get_my_flight_radar_game(integer,text) from public,anon,authenticated,service_role;
grant execute on function private.my_flight_radar_game(integer,text) to authenticated;
grant execute on function public.get_my_flight_radar_game(integer,text) to authenticated;
notify pgrst, 'reload schema';
