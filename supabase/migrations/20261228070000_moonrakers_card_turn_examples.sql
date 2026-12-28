-- Offer recorded examples only from finished games the caller participated in.
create or replace function public.get_my_card_turn_examples(
  p_size integer default null, p_tables boolean default false,
  p_game uuid default null, p_event integer default null
) returns jsonb language sql stable security definer set search_path = '' as $examples$
with eligible as materialized (
  select g.saved, g.game, g.viewer_seat, g.log, s.through_turn, k.turns,
    coalesce(k.concessions, g.log->'concessions', '[]'::jsonb) as concessions,
    coalesce(saved.finished_at, saved.created_at) as played_at
  from private.flight_sample(p_size, case when p_tables then 'tables' else 'yours' end, p_game) g
  join public.games saved on saved.id = g.saved
  join private.table_statistics_games s on s.game_id = g.game
    and s.first_seat = g.first_seat and s.seat_count = g.n and s.origin = 'live' and s.complete
  left join private.flight_score_ledgers k on k.game_id = g.game
  where g.viewer_seat is not null and (p_event is null or p_game is not null)
), rounds as materialized (
  select g.saved, r.created_at, row_number() over(partition by g.saved order by r.round_index) as step,
    count(*) over(partition by g.saved) as total
  from eligible g join public.game_rounds r on r.game_id = g.saved where coalesce(r.meta_type,'main') = 'main'
), actions as (
  select g.saved, g.played_at, e.turn_no, e.event_index, e.card_id, e.seat = g.viewer_seat as own,
    case when e.kind = 'bought' then 'Bought' when e.kind = 'discarded' then 'Traded out'
      when e.source = 'usePart' then 'Activated' else 'Played' end as action,
    g.log, g.turns, g.through_turn
  from eligible g join private.table_statistics_events e on e.game_id = g.game
  where not e.ai and e.turn_no between 1 and g.through_turn and (p_event is null or e.event_index = p_event)
    and (e.card_id like 'w-%' or e.card_id like 'p-%' or e.source = 'supply:upgrade' or e.kind = 'played')
    and ((e.kind = 'bought' and e.source in ('row:crew','row:part','supply:upgrade'))
      or (e.kind = 'discarded' and e.source in ('armory:exchange','rep:exchange'))
      or (e.kind = 'played' and e.source in ('play','play:free','usePart','useCrew')))
    and not exists (select 1 from jsonb_array_elements(g.concessions) c
      where (c->>'seat')::int = e.seat and (c->>'turn')::int <= e.turn_no)
), picked as (
  select distinct on (card_id, action, own) * from actions
  order by card_id, action, own, played_at desc, saved, turn_no desc, event_index desc
)
select coalesce(jsonb_agg(jsonb_build_object(
  'gameId', p.saved, 'turn', p.turn_no, 'event', p.event_index, 'card', p.card_id,
  'name', coalesce(p.log->'cards'->p.card_id->>'name', p.card_id), 'action', p.action, 'own', p.own,
  'mission', m.name, 'outcome', m.outcome, 'chartTurn', step.n
) order by p.played_at desc, p.turn_no desc, p.event_index desc), '[]'::jsonb)
from picked p left join lateral (
  select min(coalesce(p.log->'cards'->(m->>'mission')->>'name', m->>'mission')) as name, min(m->>'outcome') as outcome
  from jsonb_array_elements(p.log->'missions') m
  where (m->>'turn')::int = p.turn_no and m->>'outcome' in ('success','fail') having count(*) = 1
) m on true left join lateral (
  select case when count(*) filter(where r.created_at = (p.turns->(p.turn_no-1)->>'at')::timestamptz) = 1
    then min(r.step) filter(where r.created_at = (p.turns->(p.turn_no-1)->>'at')::timestamptz)
    when max(r.total) = p.through_turn then p.turn_no end as n
  from rounds r where r.saved = p.saved
) step on true;
$examples$;
revoke all on function public.get_my_card_turn_examples(integer, boolean, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.get_my_card_turn_examples(integer, boolean, uuid, integer) to authenticated;
