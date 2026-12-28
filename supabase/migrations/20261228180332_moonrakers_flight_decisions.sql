-- Recorded decisions in finished, complete human games. Only a participant's scopes
-- carry turn references. Peer samples contain counts and catalog identifiers.
create or replace function private.flight_decision_rows(p_size integer, p_scope text, p_game uuid default null)
returns jsonb language sql stable security definer set search_path='' as $decisions$
with games as materialized (
  select q.*,s.through_turn,k.turns as score_turns
  from private.flight_sample(p_size,p_scope,p_game) q
  join private.table_statistics_games s on s.game_id=q.game and s.first_seat=q.first_seat
    and s.seat_count=q.n and s.origin='live' and s.complete
  left join private.flight_score_ledgers k on k.game_id=q.game
  where coalesce(k.concessions,q.log->'concessions','[]')='[]'
    and not exists(select from private.table_statistics_turns t where t.game_id=q.game and t.ai_mask<>0)
), seats as materialized (
  select g.game,(p.start_order+g.first_seat)%g.n seat,p.is_winner as won
  from games g join public.game_participants p on p.game_id=g.saved
  where p_scope<>'yours' or (p.start_order+g.first_seat)%g.n=g.viewer_seat
), ev as materialized (
  select e.* from games g join private.table_statistics_events e on e.game_id=g.game where not e.ai
), flights as materialized (
  select g.game,(m->>'turn')::integer t,m->>'mission' card,m->>'outcome' outcome,
    array(select (x->>'seat')::integer from jsonb_array_elements(m->'crew') x) party
  from games g cross join lateral jsonb_array_elements(g.log->'missions') m
  where m->>'outcome' in ('fail','success') and not coalesce((m->>'contest')::boolean,false)
), names as (
  select key as id,min(value->>'name') as name from games g cross join lateral jsonb_each(g.log->'cards') group by key
), stop_labels(key,label) as (values
  ('hand','Actions left, no playable hand card'),('actions','Cards playable with one more action'),
  ('passed','Stopped with a playable hand card'),('both','No actions and no playable hand card')
), stops as materialized (
  select e.game_id game,e.turn_no t,e.card_id contract,l.label,e.amount as remaining,h.amount as playable
  from ev e join seats s on s.game=e.game_id and s.seat=e.seat
  join stop_labels l on e.source='stop:'||l.key
  left join ev h on h.game_id=e.game_id and h.event_index=e.event_index+1 and h.source='stopHand:'||l.key and h.seat=e.seat
  where e.kind='decision'
), stop_totals as (select count(*) total,count(distinct game) games from stops),
stop_report as (
  select 'turnStops' section,l.label,null::text card,null::text related,count(s.game) n,
    jsonb_build_array(count(s.game)::numeric/t.total,count(s.game),t.total,avg(s.remaining),avg(s.playable),t.games) vals
  from stop_labels l cross join stop_totals t left join stops s on s.label=l.label
  where t.total>0 group by l.label,t.total,t.games
), resource(key,label,unit) as (values ('damage','Damage','damage'),('shield','Shields','shield'),
  ('crew','Crew','crew'),('reactor','Reactors','reactor'),('thruster','Thrusters','thruster'),
  ('flex','Flexible requirements','flexible unit'),('minPlays','Minimum card plays','additional play'),
  ('maxPlays','Maximum card plays','excess play'),('credits','Credits to pay','credit')
), failures as materialized (
  select f.game,f.t,f.card,cardinality(f.party) as party,r.key,r.label,r.unit,e.amount as gap
  from flights f join games g on g.game=f.game join ev e on e.game_id=f.game and e.turn_no=f.t and e.card_id=f.card
  join resource r on e.source='short:'||r.key
  where f.outcome='fail' and e.kind='decision' and (p_scope<>'yours' or g.viewer_seat=any(f.party))
), misses as materialized (
  select game,t,card,party,sum(gap) as gap,count(*) as kinds,
    case when sum(gap)=1 and min(key)<>'maxPlays' then 'One '||min(unit)||' short'
      else string_agg(case when key='maxPlays' then gap||' over the play limit' else gap||' '||unit||
        case when gap=1 or key in ('damage','crew') then '' else 's' end||' short' end,', ' order by key) end as note
  from failures group by game,t,card,party
), short_obs as materialized (
  select m.*,case when kinds>1 then 'Multiple requirements' when gap=1 then 'One unit' else 'Multiple units of one requirement' end label, gap as amount from misses m
  union all select m.*, f.label,f.gap from misses m join failures f using(game,t,card,party)
), short_totals as (select party,count(*) total,count(distinct game) games from misses group by party),
short_report as (
  select 'missionShortfalls',s.party||'-player party / '||s.label,null::text,null::text,count(*),
    jsonb_build_array(count(*)::numeric/d.total,count(*),d.total,avg(amount),d.games)
  from short_obs s join short_totals d using(party) group by s.party,s.label,d.total,d.games
), effect_events as materialized (
  select e.game_id game,e.turn_no t,e.card_id card,
    case when e.kind='earn' then 'credits' when e.kind='played' then 'legacyUse' else substr(e.source,8) end metric,
    e.amount from ev e join seats s on s.game=e.game_id and s.seat=e.seat
  where (e.card_id like 'p-%' or e.card_id like 'w-%') and (
    (e.kind='decision' and e.source in ('effect:use','effect:actions','effect:draw','effect:drawPlayed','effect:savedAction'))
    or (e.kind='earn' and (e.source like 'part:%' or e.source='base:part'))
    or (e.kind='played' and e.source='usePart' and not exists (select from ev b where b.game_id=e.game_id
      and b.turn_no=e.turn_no and b.seat=e.seat and b.card_id=e.card_id and b.source='effect:use')))
), effect_turns as materialized (
  select game,t,card,sum(amount) filter(where metric in ('use','legacyUse')) uses,
    bool_or(metric not in ('legacyUse','credits')) measured,
    coalesce(sum(amount) filter(where metric='actions'),0) actions,coalesce(sum(amount) filter(where metric='draw'),0) draws,
    coalesce(sum(amount) filter(where metric='drawPlayed'),0) played,coalesce(sum(amount) filter(where metric='savedAction'),0) saved_actions,
    coalesce(sum(amount) filter(where metric='credits'),0) credits
  from effect_events group by game,t,card
), effect_report as (
  select 'cardEffects','',card,null::text,count(*),
    jsonb_build_array(coalesce(sum(uses),0),sum(actions) filter(where measured),sum(draws) filter(where measured),
      sum(played) filter(where measured),sum(played)::numeric/nullif(sum(draws),0),sum(saved_actions) filter(where measured),
      sum(credits),count(*) filter(where measured),count(distinct game))
  from effect_turns group by card
), exchanges as materialized (
  select e.*,lag(e.event_index,1,0) over(partition by e.game_id,e.seat,e.card_id order by e.event_index) prev_swap
  from ev e where e.kind='discarded' and e.source in ('armory:exchange','rep:exchange')
), stock as materialized (
  select e.*,lead(card_id) over w next_card,lead(amount) over w next_amount,lead(turn_no) over w next_turn,lead(event_index) over w next_index
  from ev e where e.kind='stock' and e.source in ('row:part','row:crew') window w as (partition by game_id,source order by event_index)
), reveals as materialized (
  select x.game_id game,x.seat,x.turn_no t,x.card_id card,
    case when explicit.source is not null then nullif(substr(explicit.source,8),'empty') else follow.card end incoming,
    explicit.source='refill:empty' as empty,case when follow.card is not null then follow.revealed_at else x.event_index end as revealed_at
  from exchanges x join seats s on s.game=x.game_id and s.seat=x.seat
  left join lateral (select e.source from ev e where e.game_id=x.game_id and e.seat=x.seat and e.card_id=x.card_id
    and e.turn_no=x.turn_no and e.event_index>x.prev_swap and e.event_index<x.event_index and e.source like 'refill:%'
    order by e.event_index desc limit 1) explicit on true
  left join lateral (
    select case when r.next_amount=1 and r.next_turn=x.turn_no and not exists(select from ev a where a.game_id=x.game_id
      and a.event_index>r.event_index and a.event_index<r.next_index and a.kind in ('bought','discarded','gained')) then r.next_card end card,r.next_index revealed_at
    from stock r where r.game_id=x.game_id and r.turn_no=x.turn_no and r.card_id=x.card_id and r.amount=-1 and r.event_index>x.event_index
      and not exists(select from exchanges y where y.game_id=x.game_id and y.card_id=x.card_id and y.event_index between x.event_index+1 and r.event_index-1)
    order by r.event_index limit 1
  ) follow on true
), refill_obs as materialized (
  select r.*,case when r.empty then 'No replacement available' when r.incoming is null then 'Replacement unknown'
    when gone.event_index is null then 'Unclaimed at game end' when taker.kind in ('bought','gained') then
      case when taker.seat=r.seat then 'Trader claimed it' else 'Another player claimed it' end
    when taker.kind='discarded' then 'Traded out again' else 'Left the Armory unclaimed' end status,
    case when r.incoming is not null then coalesce(gone.turn_no,g.through_turn)-r.t end as wait
  from reveals r join games g using(game)
  left join lateral (select s.event_index,s.turn_no from stock s where s.game_id=r.game and s.card_id=r.incoming
    and s.amount=-1 and s.event_index>r.revealed_at order by s.event_index limit 1) gone on true
  left join lateral (select e.kind,e.seat from ev e where e.game_id=r.game and e.card_id=r.incoming and e.turn_no=gone.turn_no
    and e.event_index>r.revealed_at and e.event_index<gone.event_index and
      (e.kind in ('bought','gained') and e.source in ('row:part','row:crew') or e.kind='discarded' and e.source in ('armory:exchange','rep:exchange'))
    order by e.event_index desc limit 1) taker on true
), market_obs as materialized (
  select r.*,coalesce('Revealed '||coalesce(n.name,r.incoming),status) label from refill_obs r left join names n on n.id=r.incoming
), market_report as (
  select 'armoryRefills',label,card,incoming,count(*),
    jsonb_build_array(count(*) filter(where status='Trader claimed it'),count(*) filter(where status='Another player claimed it'),
      count(*) filter(where status='Unclaimed at game end'),count(*) filter(where status='Traded out again'),
      count(*) filter(where status='Left the Armory unclaimed'),percentile_cont(0.5) within group(order by wait),count(distinct game))
  from market_obs group by label,card,incoming
), advanced(id,name) as (values ('reactorPlus','Reactor +'),('reactorX','Reactor ×'),('thrusterPlus','Thruster +'),
  ('thrusterX','Thruster ×'),('shieldPlus','Shield +'),('shieldX','Shield ×'),('damagePlus','Damage +')),
mid as materialized (
  select g.game,g.n,g.through_turn/2 checkpoint,s.seat,s.won,sum(c.quantity)::integer size,
    jsonb_object_agg(c.card_id,c.quantity) as cards
  from games g join seats s using(game)
  cross join lateral (select turn_no from private.table_statistics_decks d where d.game_id=g.game and d.seat=s.seat
    and d.turn_no<=g.through_turn/2 order by turn_no desc limit 1) snap
  join private.table_statistics_deck_cards c on c.game_id=g.game and c.seat=s.seat and c.turn_no=snap.turn_no
  group by g.game,g.n,g.through_turn,s.seat,s.won
), available_upgrades as (
  select distinct e.game_id game,a.id from ev e join advanced a on e.card_id=a.id
  where e.source='supply:upgrade' and e.kind='stock' and e.amount>0
  union select distinct c.game_id,a.id from games g join private.table_statistics_deck_cards c on c.game_id=g.game
    join advanced a on a.id=c.card_id
), deck_obs as materialized (
  select m.*,a.id card,a.name,coalesce((m.cards->>a.id)::integer,0) copies,5*(m.size/5) band,f.flown,f.success
  from mid m join available_upgrades av on av.game=m.game join advanced a on a.id=av.id
  cross join lateral (select count(*) flown,count(*) filter(where f.outcome='success') success from flights f
    where f.game=m.game and m.seat=any(f.party) and f.t>m.checkpoint) f
), bands as (select distinct card,n,band from deck_obs), copy_cohorts as (
  select b.*,bucket,b.n||' players / '||b.band||'–'||(b.band+4)||' cards / '||
    case bucket when 0 then '0 copies' when 1 then '1 copy' else '2+ copies' end label
  from bands b cross join generate_series(0,2) bucket
), copy_report as (
  select 'upgradeCopies',b.label,b.card,null::text,count(d.seat),
    jsonb_build_array(avg(d.won::integer),avg(d.copies::numeric/nullif(d.size,0)),sum(d.success)::numeric/nullif(sum(d.flown),0),
      count(d.seat) filter(where d.won),count(d.seat),coalesce(sum(d.success),0),coalesce(sum(d.flown),0),count(distinct d.game))
  from copy_cohorts b left join deck_obs d on (d.card,d.n,d.band,least(d.copies,2))=(b.card,b.n,b.band,b.bucket)
  group by b.label,b.card
), upgrade_seats as (
  select game,seat,bool_or(copies>=2) doubled from deck_obs group by game,seat
), radar_samples(axis,hits,total,games) as (
  select 'hand',count(*) filter(where label='Actions left, no playable hand card'),count(*),count(distinct game) from stops
  union all select 'actions',count(*) filter(where label='Cards playable with one more action'),count(*),count(distinct game) from stops
  union all select 'short',count(*) filter(where gap=1),count(*),count(distinct game) from misses
  union all select 'drawn',coalesce(sum(played),0),coalesce(sum(draws),0),count(distinct game) filter(where draws>0) from effect_turns where measured
  union all select 'refill',count(*) filter(where status='Trader claimed it'),count(*),count(distinct game) from refill_obs where incoming is not null
  union all select 'copies',count(*) filter(where doubled),count(*),count(distinct game) from upgrade_seats
), metrics(section,label,card,related,n,vals) as (
  select * from stop_report union all select * from short_report union all select * from effect_report
  union all select * from market_report union all select * from copy_report
  union all select 'decisionRadar',axis,null,null,total,jsonb_build_array(hits,total,games) from radar_samples where total>0
), observations(section,label,card,game,t,picture,note) as (
  select 'turnStops',label,null::text,game,t,contract,remaining||' actions left · '||coalesce(playable::text,'Unknown')||' playable hand cards with an action' from stops
  union all select 'missionShortfalls',party||'-player party / '||label,null,game,t,card,note from short_obs
  union all select 'cardEffects','',card,game,t,card,concat_ws(' · ',case when uses>0 then uses||' uses' end,
    case when actions>0 then actions||' actions granted' end,case when draws>0 then draws||' drawn' end,
    case when played>0 then played||' drawn cards played' end,case when saved_actions>0 then saved_actions||' actions saved' end,
    case when credits>0 then credits||' credits earned' end) from effect_turns
  union all select 'armoryRefills',label,card,game,t,incoming,
    case when status='Trader claimed it' and p_scope='yours' then 'You claimed it' else status end||
    coalesce(' · '||wait||case when wait=1 then ' turn on display' else ' turns on display' end,'') from market_obs
), recent as (
  select o.*,g.saved,g.through_turn,g.score_turns,
    row_number() over(partition by o.section,o.label,o.card order by sg.finished_at desc,o.game,o.t desc,o.note) as pos
  from observations o join games g using(game) join public.games sg on sg.id=g.saved
  where p_scope in ('tables','yours') and g.viewer_seat is not null
), examples as (
  select r.section,r.label,r.card,jsonb_agg(jsonb_build_object('gameId',r.saved,'turn',r.t,'card',r.picture,'note',r.note,
    'chartTurn',steps.tracked) order by r.pos) as turns
  from recent r left join lateral (
    select case when count(*) filter(where a.created_at=(r.score_turns->(r.t-1)->>'at')::timestamptz)=1
      then min(a.num) filter(where a.created_at=(r.score_turns->(r.t-1)->>'at')::timestamptz)
      when count(*)=r.through_turn then r.t end tracked from (
        select gr.created_at,row_number() over(order by gr.round_index) num from public.game_rounds gr
        where gr.game_id=r.saved and coalesce(gr.meta_type,'main')='main') a
  ) steps on true where r.pos<=8 group by r.section,r.label,r.card
)
select coalesce(jsonb_agg(jsonb_build_object('section',m.section,'name',m.label,'card',m.card,
  'cardName',coalesce(a.name,names.name),'relatedCard',m.related,'n',m.n,'values',m.vals)
  || case when ex.turns is null then '{}'::jsonb else jsonb_build_object('turns',ex.turns) end
  order by m.section,m.card,m.label),'[]'::jsonb)
from metrics m left join names on names.id=m.card left join advanced a on a.id=m.card
left join examples ex on ex.section=m.section and ex.label=m.label and ex.card is not distinct from m.card;
$decisions$;

revoke all on function private.flight_decision_rows(integer,text,uuid) from public,anon,authenticated,service_role;

create or replace function private.scoped_flight_statistics(p_size integer,p_scope text,p_game uuid default null)
returns jsonb language sql stable security definer set search_path='' as $combined$
  with base as materialized (select private.flight_report(p_size,p_scope,p_game) report)
  select jsonb_set(report,'{rows}',(report->'rows') || private.flight_deck_metrics(p_size,p_scope,p_game)
    || private.flight_decision_rows(p_size,p_scope,p_game)) from base;
$combined$;
revoke all on function private.scoped_flight_statistics(integer,text,uuid) from public,anon,authenticated,service_role;

create or replace function public.get_table_flight_statistics(p_size integer default null)
returns jsonb language sql stable security definer set search_path='' as $tables$
  select private.scoped_flight_statistics(p_size,'tables');
$tables$;
revoke all on function public.get_table_flight_statistics(integer) from public,anon,service_role;
grant execute on function public.get_table_flight_statistics(integer) to authenticated;
create or replace function public.get_flight_decision_radar(p_size integer default null)
returns jsonb language sql stable security definer set search_path='' as $radar$
  select jsonb_object_agg(scope,stats) from (values ('yours'),('global')) v(scope)
  cross join lateral (select coalesce(jsonb_object_agg(row->>'name',row->'values'),'{}'::jsonb) stats
    from jsonb_array_elements(private.flight_decision_rows(p_size,v.scope)) row where row->>'section'='decisionRadar') r;
$radar$;
revoke all on function public.get_flight_decision_radar(integer) from public,anon,authenticated,service_role;
grant execute on function public.get_flight_decision_radar(integer) to authenticated;
notify pgrst, 'reload schema';
