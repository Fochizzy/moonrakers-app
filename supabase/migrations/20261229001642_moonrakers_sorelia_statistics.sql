-- Extend the existing signed-in flight report. One row per eligible game before aggregation.
create or replace function private.sorelia_flight_rows(p_size integer,p_scope text,p_game uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $sorelia$
with games as materialized (
  select f.game,f.n,f.first_seat,f.log
  from private.flight_sample(p_size,p_scope,p_game) f
  join private.table_statistics_games g on g.game_id=f.game and g.complete and g.seat_count=f.n and g.first_seat=f.first_seat
  where exists (select 1 from private.table_statistics_events e where e.game_id=f.game and e.turn_no=0
    and ((e.kind='stock' and e.source='deck:proto' and e.amount=10) or (e.kind='decision' and e.source='sorelia:coverage')))
  and not exists (select 1 from private.table_statistics_turns t where t.game_id=f.game and t.ai_mask<>0)
), attempts as (
  select m.game_id,count(*) as attempted,min(m.turn_no) filter(where m.status='success') as opened
  from private.table_statistics_missions m join games g on g.game=m.game_id
  where m.contract_id='c-no-anomaly-detected' and m.status in ('success','fail') group by m.game_id
), turn_order as (
  select g.game,t.turn_no,(t.leader_seat-g.first_seat+g.n)%g.n as position
  from games g join attempts a on a.game_id=g.game join private.table_statistics_turns t on t.game_id=g.game and t.turn_no<=a.opened
), rotations as (
  select game,position,lag(position) over (partition by game order by turn_no) as previous from turn_order
), rounds as (
  select game,1+count(*) filter(where position<=previous) as round_no from rotations group by game
), rewards as (
  select e.game_id,bool_or(e.source='sorelia:coverage') as covered,
    max(e.amount) filter(where e.source='sorelia:unlock') as actual_round,
    coalesce(sum(e.amount) filter(where e.kind='gained' and e.source='deck:proto'),0) as prototypes,
    coalesce(sum(e.amount) filter(where e.source='sorelia:bonusCard'),0) as bonuses
  from private.table_statistics_events e join games g on e.game_id=g.game
  where e.source in ('sorelia:coverage','sorelia:unlock','sorelia:bonusCard','deck:proto') group by e.game_id
), prestige as (
  select g.game,sum((crew->>'prestige')::int) as earned,
    sum((crew->>'prestige')::int) filter(where m->>'mission'<>'c-no-anomaly-detected') as later
  from games g cross join lateral jsonb_array_elements(g.log->'missions') m
  cross join lateral jsonb_array_elements(m->'crew') crew
  where g.log->>'complete'='true' and m->>'place'='Sorelia' and m->>'outcome'='success' group by g.game
), summary as (
  select count(*) games,count(a.opened) opened,coalesce(sum(a.attempted),0) attempted,
    percentile_cont(array[0.25,0.5,0.75]) within group (order by coalesce(r.actual_round,t.round_no)) as quartiles,
    count(coalesce(r.actual_round,t.round_no)) as timed,
    count(*) filter(where g.log->>'complete'='true') ledger_games,
    coalesce(sum(p.earned),0) prestige,coalesce(sum(p.later),0) later,
    coalesce(sum(r.prototypes),0) prototypes,count(*) filter(where r.covered) bonus_games,
    sum(r.bonuses) filter(where r.covered) bonus
  from games g left join attempts a on a.game_id=g.game left join rounds t on t.game=g.game
  left join rewards r on r.game_id=g.game left join prestige p on p.game=g.game
)
select coalesce(jsonb_agg(jsonb_build_object('section',v.id,'name','Nomad tables','card',null,'cardName',null,
  'n',v.sample,'values',v.vals)),'[]'::jsonb)
from summary s cross join lateral (values
  ('soreliaUnlocks',games,jsonb_build_array(opened::numeric/nullif(games,0),opened,games-opened,attempted,opened::numeric/nullif(attempted,0))),
  ('soreliaTiming',timed,jsonb_build_array(quartiles[2],quartiles[1],quartiles[3])),
  ('soreliaRewards',games,jsonb_build_array(case when ledger_games>0 then prestige end,case when ledger_games>0 then later end,ledger_games,prototypes,bonus,bonus_games))
) v(id,sample,vals) where games>0 and (v.id<>'soreliaTiming' or timed>0);
$sorelia$;
revoke all on function private.sorelia_flight_rows(integer,text,uuid) from public,anon,authenticated,service_role;

create or replace function private.scoped_flight_statistics(p_size integer,p_scope text,p_game uuid default null)
returns jsonb language sql stable security definer set search_path='' as $combined$
  with base as materialized (select private.flight_report(p_size,p_scope,p_game) report)
  select jsonb_set(report,'{rows}',(report->'rows') || private.flight_deck_metrics(p_size,p_scope,p_game)
    || private.flight_decision_rows(p_size,p_scope,p_game) || private.sorelia_flight_rows(p_size,p_scope,p_game)) || jsonb_build_object('soreliaAvailable',true) from base;
$combined$;
revoke all on function private.scoped_flight_statistics(integer,text,uuid) from public,anon,authenticated,service_role;
