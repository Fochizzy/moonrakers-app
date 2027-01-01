-- Every player's cards at the end of one of the viewer's own online games.
-- The deck snapshots already exist; this only reads them, for the end-of-game build rating.
create or replace function private.my_final_builds(p_game uuid)
returns jsonb language sql stable security definer set search_path='' as $builds$
with g as materialized (
  select q.saved,q.game,q.n,q.first_seat,q.viewer_seat,s.through_turn
  from private.flight_sample(null,'tables',p_game) q
  join private.table_statistics_games s on s.game_id=q.game and s.first_seat=q.first_seat and s.seat_count=q.n and s.origin='live' and s.complete
  where p_game is not null limit 1
), seats as (
  select (p.start_order+g.first_seat)%g.n as seat,coalesce(nullif(p.display_name_snapshot,''),p.player_name_snapshot) as name,p.is_winner as won
  from g join public.game_participants p on p.game_id=g.saved
), cards as (
  select s.seat,c.card_id,c.quantity from g cross join seats s
  join private.table_statistics_deck_cards c on c.game_id=g.game and c.seat=s.seat
    and c.turn_no=(select max(d.turn_no) from private.table_statistics_decks d where d.game_id=g.game and d.seat=s.seat and d.turn_no<=g.through_turn)
), parts as (
  select e.seat,e.card_id,sum(case when e.kind='bought' then 1 when e.kind='gained' then e.amount else -e.amount end) as held
  from g join private.table_statistics_events e on e.game_id=g.game
  where e.seat>=0 and e.card_id like 'p-%' and (e.kind in ('bought','gained','replaced')
    or e.kind='discarded' and (e.source like 'owned:%' or e.source like 'transfer:to%'))
  group by e.seat,e.card_id
)
select jsonb_build_object('gameId',g.saved,'you',g.viewer_seat,
  'nomad',exists(select 1 from private.table_statistics_events e where e.game_id=g.game and e.turn_no=0
    and (e.kind='stock' and e.source='deck:proto' or e.kind='decision' and e.source='sorelia:coverage')),
  'seats',(select jsonb_agg(jsonb_build_object('seat',s.seat,'name',s.name,'won',s.won,
    'cards',(select jsonb_object_agg(c.card_id,c.quantity) from cards c where c.seat=s.seat),
    'parts',coalesce((select jsonb_agg(p.card_id order by p.card_id) from parts p where p.seat=s.seat and p.held>0),'[]'::jsonb)) order by s.seat) from seats s))
from g where (select count(distinct seat) from cards)=g.n;
$builds$;

create or replace function public.get_my_final_builds(p_game uuid)
returns jsonb language sql stable security invoker set search_path='' return private.my_final_builds(p_game);

revoke all on function private.my_final_builds(uuid),public.get_my_final_builds(uuid) from public,anon,authenticated,service_role;
grant execute on function private.my_final_builds(uuid),public.get_my_final_builds(uuid) to authenticated;
notify pgrst,'reload schema';
