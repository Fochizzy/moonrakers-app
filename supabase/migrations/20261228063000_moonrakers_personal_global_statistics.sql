-- Personal observations come from the signed-in seat; global reports publish aggregates.
-- The original participant-table report keeps its 100-game window for existing callers.
create or replace function private.flight_sample(p_size integer,p_scope text,p_game uuid default null)
returns table(saved uuid,game uuid,first_seat integer,n integer,viewer_seat integer,log jsonb,target integer,winner_profile uuid)
language sql stable security definer set search_path='' as $sample$
  select g.id,g.client_game_id,l.first_seat::int,r.n,
    case when p_scope<>'global' then (r.start_order+l.first_seat)%r.n end,
    l.log,g.target_prestige::int,g.winner_profile_id
  from public.games g join public.online_game_logs l on l.game_id=g.id
  cross join lateral (
    select count(*)::int n,(max(p.start_order) filter(where p.profile_id=(select auth.uid())))::int as start_order
    from public.game_participants p where p.game_id=g.id
  ) r
  where g.status='finished' and (p_game is null or g.id=p_game or g.client_game_id=p_game) and r.n between 2 and 5 and (p_size is null or p_size=r.n)
    and exists(select 1 from public.profiles u where u.id=(select auth.uid()) and u.deleted_at is null and not u.is_guest)
    and (p_scope='global' or (p_scope in ('yours','tables') and r.start_order is not null))
  order by coalesce(g.finished_at,g.created_at) desc,g.id
  limit case when p_scope='tables' then 100 end;
$sample$;
revoke all on function private.flight_sample(integer,text,uuid) from public,anon,authenticated,service_role;

create or replace function private.flight_report(p_size integer,p_scope text,p_game uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $report$
with
games as materialized (
  select q.*,s.origin,s.complete as detail_complete,s.through_turn,
    f.turns as scores,f.winner,f.race_target,coalesce(f.concessions,q.log->'concessions','[]') as concessions
  from private.flight_sample(p_size,p_scope,p_game) q
  left join private.table_statistics_games s on s.game_id=q.game and s.first_seat=q.first_seat and s.seat_count=q.n
  left join private.flight_score_ledgers f on f.game_id=q.game
),
seats as materialized (
  select g.game,p.id as participant,p.profile_id,(p.start_order+g.first_seat)%g.n as seat,
    coalesce(nullif(p.display_name_snapshot,''),p.player_name_snapshot) as name,p.is_winner
  from games g join public.game_participants p on p.game_id=g.saved
),
observed_seats as materialized (
  select s.* from seats s
  where p_scope<>'yours' or s.profile_id=(select auth.uid())
),
stops as (
  select g.game,(c->>'seat')::int seat,min((c->>'turn')::int) stops
  from games g cross join lateral jsonb_array_elements(g.concessions) c group by 1,2
),
events as materialized (
  select e.* from private.table_statistics_events e join games g on g.game=e.game_id and g.origin is not null
  where not e.ai and not exists(select 1 from stops x where x.game=g.game and x.seat=e.seat and x.stops<=e.turn_no)
),
observed_events as materialized (
  select e.* from events e join observed_seats s on s.game=e.game_id and s.seat=e.seat
),
card_names as (
  select distinct on (key) key as id,value->>'name' as name from games g
  cross join lateral jsonb_each(g.log->'cards') order by key,value->>'name'
),
missions as materialized (
  select g.game,(m->>'turn')::int t,(m->>'leader')::int leader,m->>'mission' card,m->>'outcome' outcome,
    coalesce((m->>'contest')::boolean,false) contest,m->'crew' crew, jsonb_array_length(m->'crew') party
  from games g cross join lateral jsonb_array_elements(g.log->'missions') m
  where m->>'outcome' in ('success','fail')
),
main_rounds as (
  select g.game,r.*,s.seat as leader,row_number() over(partition by g.game order by r.round_index)::int t
  from games g join public.game_rounds r on r.game_id=g.saved join seats s on s.game=g.game and s.participant=r.participant_id
  where coalesce(r.meta_type,'main')='main' and g.scores is null and g.concessions='[]'
),
legacy_scores as (
  select r.game,r.t,s.seat,r.leader,
    (case when s.seat=r.leader then r.prestige else coalesce((r.assist_prestige_recipients->>s.profile_id::text)::numeric,0) end
      +coalesce(sum(b.prestige) filter(where b.meta_type='prestigeLoss'),0)) as net,
    (case when s.seat=r.leader then coalesce(r.objective_prestige,0) else 0 end
      +coalesce(sum(case when b.meta_type='bonusObjective' then b.objective_prestige
                         when b.meta_type='headToHeadFirstPlace' then b.prestige else 0 end),0)) as extra,
    null::numeric as lost
  from main_rounds r join seats s on s.game=r.game
  left join public.game_rounds b on b.game_id=r.game_id and b.linked_round_index=r.round_index and b.participant_id=s.participant
  group by r.game,r.t,s.seat,r.leader,r.prestige,r.assist_prestige_recipients,s.profile_id,r.objective_prestige
),
canonical_scores as (
  select g.game,(q->>'n')::int t,s.seat,(q->>'seat')::int leader,
    (case when s.seat=(q->>'seat')::int then (q->>'prestige')::int else coalesce(
      (select (h->>'prestige')::int from jsonb_array_elements(q->'helpers') h where (h->>'seat')::int=s.seat),0) end)
       -coalesce((q->'losses'->>s.seat::text)::int,0) as net,
    coalesce((q->'objectives'->>s.seat::text)::int,0) as extra,coalesce((q->'losses'->>s.seat::text)::int,0) as lost
  from games g join seats s on s.game=g.game cross join lateral jsonb_array_elements(g.scores) q
),
score_history as materialized (
  select a.*,coalesce(sum(net+extra) over(partition by game,seat order by t rows between unbounded preceding and 1 preceding),0) as prior,
    max(t) over(partition by game) as last_turn
  from (select * from canonical_scores union all select * from legacy_scores) a
),
flights as materialized (
  select m.game,m.t,m.card,m.leader,m.party,m.outcome,m.contest,s.seat,s.profile_id,s.name,s.is_winner,
    case when m.contest then 'Contest' when s.seat<>m.leader then 'Helper' when m.party=1 then 'Solo leader' else 'Allied leader' end as role,
    (c->>'prestige')::int paid,(c->>'credits')::int credits,(c->>'hazards')::int unblocked,c->'gave' gave,
    case when h.lost is null then h.net else (c->>'prestige')::numeric-h.lost end as net,
    h.lost,h.prior,h.last_turn, least(2,((m.t-1)*3)/nullif(h.last_turn,0)) as stage
  from missions m cross join lateral jsonb_array_elements(m.crew) c
  join seats s on s.game=m.game and s.seat=(c->>'seat')::int
  left join score_history h on h.game=m.game and h.seat=s.seat and h.t=m.t and h.leader=m.leader
  where not exists(select 1 from stops x where x.game=m.game and x.seat in (s.seat,m.leader) and x.stops<=m.t)
),
observed_flights as materialized (
  select f.* from flights f join observed_seats s on s.game=f.game and s.seat=f.seat
),
attempts as materialized (
  select m.game_id game,m.turn_no t,m.attempt,m.contract_id card,m.leader_seat leader,
    bool_or(status in ('launch','ordered','contest')) launched,bool_or(status='success') succeeded,
    bool_or(status in ('fail','success')) settled,bool_or(status in ('withdraw','success','fail')) closed
  from private.table_statistics_missions m join games g on g.game=m.game_id and g.origin is not null
  where not exists(select 1 from stops x where x.game=g.game and x.seat=m.leader_seat and x.stops<=m.turn_no)
  group by 1,2,3,4,5
),
options as (
  select distinct game_id game,turn_no t,seat,card_id card from observed_events where kind='decision' and source='mission:option'
),
option_rates as (
  select o.card,count(*) options,count(*) filter(where exists(select 1 from attempts a where a.game=o.game and a.t=o.t and a.card=o.card)) picks
  from options o group by o.card
),
choices as (
  select card,count(*) filter(where closed) as attempts,count(*) filter(where closed and launched) as launched,
    count(*) filter(where settled) as settled,count(*) filter(where succeeded) as won from attempts a join observed_seats s on s.game=a.game and s.seat=a.leader group by card
),
pairs as materialized (
  select h.*,l.profile_id as leader_profile,l.name as leader_name,lf.net leader_net,lf.credits leader_credits
  from flights h join seats l on l.game=h.game and l.seat=h.leader
  join flights lf on lf.game=h.game and lf.t=h.t and lf.seat=h.leader and lf.card=h.card
  where h.role='Helper'
),
pair_terms as (
  select z.leader_profile,z.profile_id,avg(n.dice) dice from private.table_statistics_negotiations n
  join attempts a on a.game=n.game_id and a.attempt=n.attempt
  join pairs z on z.game=a.game and z.t=a.t and z.seat=n.helper_seat and z.card=a.card
  where n.action='agreed' and a.settled group by z.leader_profile,z.profile_id
),
paired as (
  select h.*,b.net peer_net,terms.dice,
    case when p_scope='tables' then h.leader_name||' with '||h.name else h.party||'-player party' end as pair_label,
    case when p_scope='tables' then h.leader_profile end as group_leader,
    case when p_scope='tables' then h.profile_id end as group_helper
  from pairs h left join pair_terms terms using(leader_profile,profile_id) left join lateral (
    select avg(x.net) net from pairs x where x.leader_profile=h.leader_profile and x.profile_id<>h.profile_id
      and x.card=h.card and x.party=h.party and not (x.game=h.game and x.t=h.t)
  ) b on true
  where p_scope<>'yours' or (select auth.uid()) in (h.leader_profile,h.profile_id)
),
haz as materialized (
  select a.game,a.t,a.card,h.seat,h.dice,h.hazards,h.unblocked,f.lost,f.role,initial.dice initial_dice,initial.hazards initial_hazards
  from private.table_statistics_hazards h join attempts a on a.game=h.game_id and a.attempt=h.attempt
  join observed_flights f on f.game=a.game and f.t=a.t and f.seat=h.seat and f.card=a.card
  left join lateral (select r.dice,r.hazards from private.table_statistics_hazards r
    where r.game_id=h.game_id and r.attempt=h.attempt and r.seat=h.seat and r.stage='roll'
    order by r.hazard_index limit 1) initial on true
  where h.stage='final' and not h.ai and a.settled
),
-- Use owned cards from acquisition until removal. An Armory exchange never
-- removes a card from a player's deck. Partial histories cannot prove non-use.
ownership as materialized (
  select e.game_id game,e.seat,e.card_id card,e.turn_no t,e.event_index ix,e.kind,e.amount,e.source
  from events e join games g on g.game=e.game_id and g.origin='live' and g.detail_complete
  where e.kind in ('bought','gained','replaced','discarded') and
   (e.card_id like 'w-%' or e.card_id like 'p-%' or e.kind='bought' and e.source='supply:upgrade')
   and (e.kind<>'discarded' or e.source like 'owned:%' or e.source like 'transfer:to%')
),
holdings as (
  select o.*,lead(t) over(partition by game,seat,card order by ix) as next_change
  from ownership o where o.card like 'w-%' or o.card like 'p-%'
),
buys as (
  select distinct on (game,seat,card) o.* from ownership o
  where kind='bought' and (o.card not like 'p-%' or o.card=any(array['p-b-dark-matter-mk3','p-b-defender-5000','p-b-mg-charge-core','p-b-mg1-kinetic','p-b-mg2-laser-turrets','p-b-multi-stage-m1','p-b-replicator-mk1','p-b-swarm-mk1','p-b-symbiote-9000','p-b-the-clone-bay','p-b-the-pursuer','p-b-the-quantum-driver','p-bt-envoy-shuttle','p-bt-flak-mine','p-bt-lr-targeting-core','p-bt-proto-warning-system','p-bt-pulse-exchange','p-bt-pulse-recycler','p-bt-radar-repeater','p-clone-bay','p-contributor-mk2','p-defender-5000','p-dm-bulwark-5040','p-dm-fragmentor-mk3','p-dm-injector-t9','p-dm-lr-42-auto','p-dm-photon-cannon','p-dm-pod-coils','p-dm-prism-canister','p-dm-security-buffer','p-dm-the-lattice','p-dm-the-transponder','p-fe-sos','p-hypershift','p-in-tertiary-drive-mk1','p-in-the-hexahedron','p-in-trajectory-array-k4','p-mg2-laser-turrets','p-multi-stage-m1','p-no-the-automaton','p-no-the-conductor','p-no-the-initiator','p-ov-augmentor-2050','p-ov-contributor-mk2','p-ov-inverter-mk2','p-ov-io-buffer-2050','p-ov-io-cache-3050','p-ov-io-exhaust-e1','p-ov-io-gen-mk1','p-ov-io-hotshot-1050','p-ov-io-hub-mk2','p-ov-io-pivot-h2','p-ov-io-spark-mk1','p-ov-io-surge-e2','p-ov-magnetite-m1','p-ov-mg-io-charge','p-ov-mg-io-core','p-ov-mg-io-overkill','p-ov-mg-overcharger','p-ov-mg-reformer','p-ov-mg-upgrade-core','p-ov-modulator-t3','p-ov-phase-drive-mk3','p-ov-staged-burst-e3','p-ov-the-arbiter','p-ov-the-eternal','p-ov-the-mill','p-ov-the-tributor','p-ov-twin-probe-e2','p-predator-mk1','p-replicator-mk1','p-sh-em-tr4','p-sh-hypershift','p-sh-refractor','p-sh-shard-spear','p-sos','p-spare-fuse-rack','p-st-blast-converter','p-st-crank-lattice','p-st-drivetrain-f1','p-st-ignition-canister','p-st-stf-proto-field','p-st-the-clutch','p-symbiote-9000'])) and not exists(select 1 from ownership earlier where earlier.game=o.game and earlier.seat=o.seat
    and earlier.card=o.card and earlier.ix<o.ix and earlier.kind in ('bought','gained'))
  order by game,seat,card,ix
),
uses as (
  select b.*,u.used, count(f.t) as wait_flights,case when b.t*2<=g.through_turn then 'First half' else 'Second half' end as phase
  from buys b join observed_seats s on s.game=b.game and s.seat=b.seat join games g on g.game=b.game
  left join lateral (
    select min(e.turn_no) used from events e where e.game_id=b.game and e.seat=b.seat and e.card_id=b.card
      and e.kind='played' and e.event_index>b.ix and e.source in ('play','play:free','usePart','useCrew')
      and not exists (select 1 from ownership gone where gone.game=b.game and gone.seat=b.seat and gone.card=b.card
        and gone.kind in ('discarded','replaced') and gone.ix between b.ix and e.event_index)
  ) u on true
  left join flights f on f.game=b.game and f.seat=b.seat and f.t>b.t and f.t<=u.used
  where not exists(select 1 from stops x where x.game=b.game and x.seat=b.seat)
  group by b.game,b.seat,b.card,b.t,b.ix,b.kind,b.amount,b.source,u.used,g.through_turn
),
owned_flights as materialized (
  select f.*,h.card item from holdings h join flights f on f.game=h.game and f.seat=h.seat
    and f.t>h.t and (h.next_change is null or f.t<h.next_change)
  where h.kind in ('bought','gained') and not f.contest and f.net is not null
),
compared as (
  select f.item,f.game,f.net,f.credits,b.net peer_net,b.credits peer_credits
  from owned_flights f join observed_seats s on s.game=f.game and s.seat=f.seat left join lateral (
    select avg(x.net) net,avg(x.credits) credits from flights x where x.game=f.game and x.role=f.role and x.party=f.party
      and x.stage=f.stage and x.net is not null and not(x.t=f.t and x.seat=f.seat)
      and not exists(select 1 from owned_flights same where same.game=x.game and same.seat=x.seat and same.t=x.t and same.item=f.item)
  ) b on true
),
ratings as (
  select item,count(*) flights,count(peer_net) matched,count(distinct game) filter(where peer_net is not null) games,
    avg(net-peer_net) prestige,avg(credits-peer_credits) credits
  from compared group by item
),
physical_plays as (
  select f.game,f.seat,f.t,e.card_id,e.event_index,row_number() over(partition by f.game,f.seat,f.t order by e.event_index) as pos
  from flights f join events e on e.game_id=f.game and e.turn_no=f.t and e.seat=f.seat
  join games g on g.game=f.game and g.origin='live' and g.detail_complete
  where e.kind='played' and e.source in ('play','play:free') and not f.contest
),
deck_flights as (
  select f.*,d.size,d.misses,p.opening from observed_flights f join games g on g.game=f.game and g.origin='live' and g.detail_complete
  left join lateral (
    select sum(quantity) size,coalesce(sum(quantity) filter(where card_id='miss'),0) misses from private.table_statistics_deck_cards c
    where c.game_id=f.game and c.seat=f.seat and c.turn_no=(select max(k.turn_no) from private.table_statistics_decks k
      where k.game_id=f.game and k.seat=f.seat and k.turn_no<f.t)
  ) d on true
  left join lateral (select bool_or(pos=1 and card_id like 'reactor%') and bool_or(pos=2 and card_id like 'thruster%') opening
    from physical_plays where game=f.game and seat=f.seat and t=f.t) p on true where not f.contest
),
armory as (
  select a->>'card' card,a->>'outcome' outcome, (a->>'to')::int-(a->>'from')::int duration
  from games g cross join lateral jsonb_array_elements(g.log->'armory') a where (g.log->>'complete')::boolean
),
-- Count explicit Armory actions once. A purchase amount is its price, even
-- when discounted to zero. A free take or a player transfer is a card count.
market_choices as (
  select e.card_id card,
    count(*) filter(where e.kind='bought') bought,
    count(*) filter(where e.source='armory:exchange') armory_swaps,
    count(*) filter(where e.source='rep:exchange') rep_swaps,
    coalesce(sum(e.amount) filter(where e.kind='gained'),0) free_takes
  from observed_events e join games g on g.game=e.game_id and g.origin='live' and g.detail_complete
  where (e.card_id like 'w-%' or e.card_id like 'p-%') and
    ((e.kind in ('bought','gained') and e.source in ('row:crew','row:part')) or
     (e.kind='discarded' and e.source in ('armory:exchange','rep:exchange')))
  group by e.card_id
),
stock_changes as (
  select e.game_id,e.card_id,e.turn_no,
    sum(e.amount) over(partition by e.game_id,e.card_id order by e.event_index) as visible,
    lead(e.turn_no) over(partition by e.game_id,e.card_id order by e.event_index) as through_turn
  from events e join games g on g.game=e.game_id and g.origin='live' and g.detail_complete
  where e.kind='stock' and e.source in ('row:crew','row:part')
),
market_people as (
  select card,count(distinct profile_id) as people,count(distinct profile_id) filter(where bought) as buyers,
    count(distinct profile_id) filter(where swapped) as traders
  from (
    select e.card_id as card,s.profile_id,false as bought,false as swapped
    from stock_changes e join private.table_statistics_turns t on t.game_id=e.game_id and t.turn_no>=e.turn_no
      and (e.through_turn is null or t.turn_no<=e.through_turn)
    join observed_seats s on s.game=e.game_id and s.seat=t.leader_seat
    where e.visible>0 and (t.ai_mask & (1<<t.leader_seat))=0 and not exists(
      select 1 from stops z where z.game=e.game_id and z.seat=t.leader_seat and z.stops<=t.turn_no)
    union all
    select e.card_id,s.profile_id,e.kind='bought',e.kind='discarded'
    from events e join observed_seats s on s.game=e.game_id and s.seat=e.seat
    join games g on g.game=e.game_id and g.origin='live' and g.detail_complete
    where e.kind in ('bought','gained') and e.source in ('row:crew','row:part')
       or e.kind='discarded' and e.source in ('armory:exchange','rep:exchange')
  ) observed group by card
),
card_moves as (
  select card, count(*) filter(where kind='bought') purchased,
    coalesce(sum(amount) filter(where kind='gained' and source like 'transfer:from%'),0) received,
    coalesce(sum(amount) filter(where kind='discarded' and source like 'transfer:to%'),0) sent,
    coalesce(sum(amount) filter(where kind='replaced'),0) replaced,
    coalesce(sum(amount) filter(where kind='discarded' and source like 'owned:%'),0) removed,
    coalesce(sum(amount) filter(where kind='gained' and source not like 'transfer:from%'),0) gained
  from ownership o join observed_seats s on s.game=o.game and s.seat=o.seat where card like 'w-%' or card like 'p-%' group by card
),
stock as (
  select e.*,sum(amount) over(partition by game_id,card_id order by event_index) balance
  from events e join games g on g.game=e.game_id and g.origin='live' and g.detail_complete
  where kind='stock' and source='supply:upgrade'
),
ok_balances as (
  select b.*,row_number() over(partition by b.game_id,b.seat order by b.turn_no desc) as pos
  from private.table_statistics_balances b join observed_seats s on s.game=b.game_id and s.seat=b.seat join games g on g.game=b.game_id and g.origin='live' and g.detail_complete
  where not exists(select 1 from stops x where x.game=b.game_id and x.seat=b.seat)
),
own_goals as (
  select e.*,v.profile_id as drafter,lead(source) over same as next_source
  from events e join private.flight_verified_seats v on v.game_id=e.game_id and v.seat=e.seat and (p_scope='global' or v.profile_id=(select auth.uid()))
  join games g on g.game=e.game_id and g.origin='live' and g.detail_complete
  where e.kind='objective'
  window same as (partition by e.game_id,e.seat,e.card_id order by e.event_index)
),
goal_keeps as (
  select e.*, (select min(c.turn_no) from own_goals c where c.game_id=e.game_id and c.seat=e.seat and c.card_id=e.card_id
    and c.source in ('claim','autoClaim') and c.event_index>e.event_index and not exists(select 1 from own_goals k
      where k.game_id=e.game_id and k.seat=e.seat and k.card_id=e.card_id and k.source in ('kept','received')
       and k.event_index>e.event_index and k.event_index<c.event_index)) claimed
  from own_goals e where e.source='kept'
),
destinations as (
  select e.*,row_number() over(partition by e.game_id,e.turn_no order by e.event_index desc) last_on_turn
  from observed_events e where e.kind='decision' and e.source like 'destination:%'
),
policy_decisions as (
  select e.* from events e where e.kind='decision' and e.card_id like 'e-%'
),
policy_tallies as (
  select d.*,coalesce(lag(event_index) over(partition by game_id,card_id order by event_index),0) as previous_tally
  from policy_decisions d where source in ('policy:passed','policy:rejected')
),
settled_policies as (
  select t.*,b.yes,b.cast_votes,
    exists(select 1 from policy_decisions d where d.game_id=t.game_id and d.card_id=t.card_id
      and d.event_index>t.previous_tally and d.event_index<t.event_index and d.source in ('tie:for','tie:against')) as tie
  from policy_tallies t cross join lateral (
    select count(*) filter(where source='vote:for') yes,count(*) filter(where source in ('vote:for','vote:against')) cast_votes
    from (select distinct on (d.seat) d.source from policy_decisions d where d.game_id=t.game_id and d.card_id=t.card_id
      and d.event_index>t.previous_tally and d.event_index<t.event_index and d.source in ('vote:for','vote:against','vote:withdrawn')
      and not exists(select 1 from stops x where x.game=d.game_id and x.seat=d.seat and x.stops<=t.turn_no)
      order by d.seat,d.event_index desc) final
  ) b
),
contest_entries as (
  select f.*,array_position(m.play_order,f.seat) as position,
    case when g.scores is not null and q.turn_item ? 'contest' then (q.turn_item#>>'{contest,first}')::int=f.seat
      else f.paid=1 and f.credits=5 end as first_place,
    case when g.scores is not null and q.turn_item ? 'contest' then (q.turn_item#>>'{contest,second}')::int=f.seat
      else f.paid=0 and f.credits=3 end as second_place
  from observed_flights f join games g on g.game=f.game
  left join private.table_statistics_missions m on m.game_id=f.game and m.turn_no=f.t and m.contract_id=f.card and m.status='contest'
  left join lateral (select g.scores->(f.t-1) as turn_item) q on true
  where f.contest
),
late as (
  select h.*,l.is_winner as leader_won,
    not exists(select 1 from score_history q where q.game=h.game and q.seat=h.seat and q.leader=h.seat and q.t>h.t) no_next_turn
  from pairs h join observed_seats observer on observer.game=h.game and observer.seat=h.seat join games g on g.game=h.game join seats l on l.game=h.game and l.seat=h.leader
  join score_history s on s.game=h.game and s.t=h.t and s.seat=h.leader
  where s.prior between g.target-2 and g.target-1 and g.target is not null and (g.scores is null or g.race_target is not null)
    and not exists(select 1 from stops x where x.game=h.game and x.seat in(h.seat,h.leader))
),
-- Each row has a section, a label, an optional card, a sample count and
-- measurements in the order specified by the shared presentation contract.
metrics(section,label,card,n,vals) as (
  select 'net',role,card,count(net),jsonb_build_array(avg(net),avg(credits) filter(where net is not null),
    count(*) filter(where outcome='success' and net is not null)::numeric/nullif(count(net),0)) from observed_flights
    where not contest group by role,card having count(net)>0
  union all select 'purchase',phase,card,count(*),jsonb_build_array(count(used),avg((used is not null)::int),
    percentile_cont(.5) within group(order by wait_flights) filter(where used is not null),avg(amount)) from uses group by phase,card
  union all select 'choices','',coalesce(o.card,c.card),coalesce(o.options,0),
    jsonb_build_array(o.picks::numeric/nullif(o.options,0),c.launched::numeric/nullif(c.attempts,0),c.won::numeric/nullif(c.settled,0),o.picks,c.attempts,c.settled)
    from option_rates o full join choices c using(card)
  union all select 'partners',pair_label,null,count(*),jsonb_build_array(avg(net),avg(peer_net),avg(credits),
    avg(coalesce((gave->>'shield')::numeric,0)) filter(where gave is not null),avg(coalesce((gave->>'damage')::numeric,0)) filter(where gave is not null),
    avg(dice),avg(leader_net),avg(leader_credits)) from paired group by pair_label,group_helper,group_leader
  union all select 'hazards',role,null,count(*),jsonb_build_array(sum(initial_dice),sum(initial_hazards),sum(hazards),sum(unblocked),sum(lost),count(lost)) from haz group by role
  union all select 'decks',case when size<12 then 'Under 12 cards' when size<17 then '12-16 cards' else '17+ cards' end,null,count(*),
    jsonb_build_array(avg(size),avg(misses::numeric/nullif(size,0)),avg(coalesce(opening,false)::int),
      avg(case when gave is not null then (coalesce((gave->>'shield')::int,0)>0)::int end),
      avg(case when gave is not null then (coalesce((gave->>'damage')::int,0)>0)::int end)) from deck_flights where size is not null group by 2
  union all select 'armory','',card,count(*),jsonb_build_array(count(*) filter(where outcome='bought'),count(*) filter(where outcome='gained'),
    count(*) filter(where outcome='replaced'),count(*) filter(where outcome='left'),percentile_cont(.5) within group(order by duration)) from armory group by card
  union all select case when card like 'w-%' then 'crewMarket' else 'partMarket' end,'',card,
    coalesce(bought+armory_swaps+rep_swaps,0),jsonb_build_array(coalesce(bought,0),coalesce(armory_swaps+rep_swaps,0),
      (armory_swaps+rep_swaps)::numeric/nullif(bought+armory_swaps+rep_swaps,0),coalesce(armory_swaps,0),
      coalesce(rep_swaps,0),coalesce(free_takes,0),p.people,p.buyers,p.buyers::numeric/nullif(p.people,0),
      p.traders,p.traders::numeric/nullif(p.people,0)) from market_choices full join market_people p using(card)
  union all select 'cardMoves',case when card like 'w-%' then 'Crew' else 'Ship part' end,card,
    purchased+received+gained,jsonb_build_array(purchased,received,sent,replaced,removed,gained) from card_moves
  union all select 'stock','',card_id,count(*),jsonb_build_array(percentile_cont(.5) within group(order by first_out)) from (
    select game_id,card_id,min(turn_no) first_out from stock where balance=0 and amount<0 group by game_id,card_id
  ) a group by card_id
  union all select 'cash',source,null,count(*),jsonb_build_array(sum(greatest(amount,0)),sum(greatest(-amount,0))) from observed_events
    where kind in ('earn','spend') group by source
  union all select 'cashTiming','First purchase',null,count(*),jsonb_build_array(percentile_cont(.5) within group(order by first_buy),null) from (
    select e.game_id,e.seat,min(e.turn_no) first_buy from observed_events e join games g on g.game=e.game_id and g.detail_complete and g.origin='live'
    where e.kind='bought' group by e.game_id,e.seat) t having count(*)>0
  union all select 'cashTiming','Unspent at finish',null,count(*),jsonb_build_array(null,avg(credits)) from ok_balances where pos=1 having count(*)>0
  union all select 'objectives','',o.card_id,o.offered,jsonb_build_array(coalesce(k.kept,0)::numeric/nullif(o.offered,0),
    k.claimed::numeric/nullif(k.kept,0),k.wait,k.kept,k.claimed)
    from (select card_id,count(*) offered from own_goals where source='offered' and next_source in ('kept','declined') group by card_id having p_scope<>'global' or count(distinct drafter)>=5) o
    left join (select card_id,count(*) kept,count(claimed) claimed,percentile_cont(.5) within group(order by claimed-turn_no) wait from goal_keeps group by card_id) k using(card_id)
  union all select 'reputation',r.faction||' / '||r.reason,null,count(*),jsonb_build_array(
    sum(case when r.category='gain' then r.amount else 0 end),sum(case when r.category='spend' then r.amount else 0 end),
    sum(case when r.category='loss' then r.amount else 0 end),count(r.payment_total)) from private.table_statistics_reputation r
    join games g on g.game=r.game_id join observed_seats s on s.game=r.game_id and s.seat=r.seat where r.ai is false and not exists(select 1 from stops x where x.game=r.game_id and x.seat=r.seat and x.stops<=r.turn_no)
    group by r.faction,r.reason
  union all select 'sectors',split_part(d.source,':',2),null,count(*),jsonb_build_array(count(*) filter(where d.amount=1),
    count(*) filter(where d.amount=2),count(*) filter(where d.amount=0),
    avg(f.net) filter(where d.amount<>0 and d.last_on_turn=1),avg(f.credits) filter(where d.amount<>0 and d.last_on_turn=1),
    avg((f.outcome='success')::int) filter(where d.amount<>0 and d.last_on_turn=1)) from destinations d
    left join flights f on f.game=d.game_id and f.t=d.turn_no and f.seat=d.seat and f.leader=d.seat and not f.contest group by d.source
  union all select 'events',d.source,d.card_id,count(*),jsonb_build_array(count(*)::numeric/nullif(sum(count(*)) over(partition by d.card_id),0))
    from policy_decisions d join observed_seats s on s.game=d.game_id and s.seat=d.seat where d.source not like 'vote:%' and d.source not like 'tie:%' and d.source not like 'policy:%'
    and d.source not in ('skip:unavailable','skip:concede','chooseEvent') and d.source not like 'rep:%' group by d.card_id,d.source
  union all select 'policies','',card_id,count(*),jsonb_build_array(sum(yes)::numeric/nullif(sum(cast_votes),0),
    avg((source='policy:passed')::int),count(*) filter(where tie),sum(cast_votes)) from settled_policies group by card_id
  union all select 'contests',coalesce('Position '||position,'Order unrecorded'),card,count(*),
    jsonb_build_array(count(*) filter(where first_place),count(*) filter(where second_place),avg(paid),avg(credits)) from contest_entries group by position,card
  union all select 'late','Within two prestige of target',null,count(*),jsonb_build_array(avg((leader_won and no_next_turn)::int),
    avg(net),avg(credits),count(*) filter(where leader_won and no_next_turn)) from late having count(*)>0
  union all select case when k.id like 'w-%' then 'crew' else 'parts' end,'',k.id,coalesce(r.matched,0),
    jsonb_build_array(case when r.games>=3 and r.matched>=8 then r.prestige end,r.prestige,r.credits,coalesce(r.games,0),coalesce(r.flights,0))
    from (select card id from armory where p_scope<>'yours' union select h.card from holdings h join observed_seats s on s.game=h.game and s.seat=h.seat) k left join ratings r on r.item=k.id where k.id like 'w-%' or k.id like 'p-%'
)
select jsonb_build_object('games',(select count(*) from games),'complete',(select count(*) from games where origin='live' and detail_complete),
  'archived',(select count(*) from games where origin='archived_replay'),'verified',(select count(*) from games g where exists(
    select 1 from private.flight_verified_seats v where v.game_id=g.game and (p_scope='global' or v.profile_id=(select auth.uid())))),
  'rows', coalesce((select jsonb_agg(jsonb_build_object('section',m.section,'name',m.label,'card',m.card,'cardName',c.name,'n',m.n,'values',m.vals)
     order by m.section,c.name,m.card,m.label) from metrics m left join card_names c on c.id=m.card),'[]'::jsonb))
$report$;
revoke all on function private.flight_report(integer,text,uuid) from public,anon,authenticated,service_role;

-- Composition uses complete, uninterrupted human games with saved deck snapshots.
-- At midgame and finish each seat contributes once. At launch each mission
-- contributes once, using only snapshots captured before its turn.
create or replace function private.flight_deck_metrics(p_size integer,p_scope text,p_game uuid default null)
returns jsonb language sql stable security definer set search_path='' as $deck$
with
recent as materialized (
  select q.saved as id,q.game,q.log,q.first_seat,q.n,q.viewer_seat from private.flight_sample(p_size,p_scope,p_game) q
),
games as materialized (
  select g.*,s.through_turn from recent g join private.table_statistics_games s on s.game_id=g.game and s.first_seat=g.first_seat
    and s.seat_count=g.n and s.origin='live' and s.complete
  left join private.flight_score_ledgers k on k.game_id=g.game
  where coalesce(k.concessions,g.log->'concessions','[]')='[]' and not exists(
    select 1 from private.table_statistics_turns t where t.game_id=g.game and t.ai_mask<>0)
),
advanced(id,name) as (values ('reactorPlus','Reactor +'),('reactorX','Reactor ×'),('thrusterPlus','Thruster +'),
  ('thrusterX','Thruster ×'),('shieldPlus','Shield +'),('shieldX','Shield ×'),('damagePlus','Damage +')),
-- Positive grants from the card's own ability, before the normal one-action cost.
-- Declining an option or failing its condition pays zero. Cards capable of both
-- +1 and +2 or more have their own band. External modifiers are not card grants.
-- Aponi counts as a Reactor (+2); Salatar can roll one or two Reactors.
-- Finneal Lee gives +1 before reputation spending. Copy and scaling cards vary.
-- Table expansions and the legacy catalog have separate identifiers.
crew_classes(id,class,action_yield) as (
  select card.id,g.timing,g.band from (values
    ('direct','one',array[
      'w-ha-kun','w-meg-gallak','w-sella-pelleon','w-col-dervok','w-b3-ar','w-strada-rysh',
      'w-pip-harrow','w-b-b3-ar','w-b-dana-powalki','w-b-kary-powalk','w-b-lee-van-cribb','w-b-lila-al-bindar',
      'w-b-meg-gallak','w-b-myla-dystra','w-b-sella-pelleon','w-fe-col-dervok','w-fe-strada-rysh','w-fe-zardon-the-enforcer',
      'w-ov-domi','w-ov-ha-kun','w-ov-miska-rose','w-bt-ark-tii','w-st-hadria','w-st-klar',
      'w-st-steward']),
    ('conditional','one',array[
      'w-armitage','w-b-bill-bendo','w-ov-armitage','w-ov-io-mk8','w-ov-pat-nungar']),
    ('direct','two',array[
      'w-kurt-bilar','w-b-ada-massa','w-sh-rez-vondu','w-ov-kurt-bilar','w-bt-detra-lar','w-st-aponi']),
    ('conditional','two',array[
      'w-fe-karma-kesa','w-dm-vila-noir','w-st-belan','w-st-salatar']),
    ('direct','variable',array[
      'w-bt-finneal-lee']),
    ('conditional','variable',array[
      'w-arbiter','w-fe-metaxis','w-in-omnitus','w-st-naka','w-st-saghari']),
    ('none','none',array[
      'w-crusse-parke','w-grinar-flok','w-jes-ofra','w-nella-van-daval','w-ryan-rogal','w-kary-powalk',
      'w-lee-van-cribb','w-odalys-crane','w-sister-vane','w-juno-tack','w-b-redacted','w-b-at-0k',
      'w-b-crusse-parke','w-b-kal-damar','w-b-moro-mada','w-b-nella-van-daval','w-b-ryan-rogal','w-b-ryle-al-wren',
      'w-b-tantin-al-vale','w-b-zek-zarag','w-sh-baz','w-sh-jes-ofra','w-sh-lok-tekt','w-sh-sol-forst',
      'w-dm-dr-umbrage','w-dm-haz3','w-dm-imdar-shade','w-dm-vanta-sae','w-in-an-d3rs','w-in-fortunatus',
      'w-in-oparia','w-in-s4-ladcat','w-ov-anka-kramer','w-ov-dae-arum','w-ov-ft-1000','w-ov-grinar-flok',
      'w-ov-io-l1-on','w-ov-io-mirage','w-ov-io-wraith-3000','w-ov-io-mg21','w-ov-ivan-guyril','w-ov-kin-tobor',
      'w-ov-letyba','w-ov-lyntoba-ga','w-ov-oleg-ali','w-bt-gadra-ga','w-bt-kinta-lar','w-bt-kyas-iv',
      'w-bt-linus-farno','w-bt-lynna-tragel','w-bt-taygar-tak','w-bt-the-warden','w-st-agamar','w-st-avari',
      'w-st-dibla','w-st-estus-vii','w-st-ikaar','w-st-isabel','w-st-amper','w-st-cranio-i',
      'w-st-morsov-iii','w-st-namari','w-st-nox-vi','w-st-pentha','w-st-prophet','w-st-remus-x',
      'w-st-thegor','w-st-yarcon'])
  ) g(timing,band,ids) cross join lateral unnest(g.ids) card(id)
),
-- Positive cards moved from the owner's draw pile into hand per ability.
-- Count filtered takes but exclude supply gains, objectives, reveals, and cards played directly.
-- Oleg's bystander draw, external modifiers and hand-size limits do not change his owner's band.
draw_classes(id,timing,band) as (
  select card.id,g.timing,g.band from (values
    ('direct','one',array['w-pip-harrow','w-odalys-crane','w-sister-vane','w-b-sella-pelleon','w-st-hadria']),
    ('conditional','one',array['w-b-bill-bendo','w-ov-io-l1-on','w-ov-pat-nungar']),
    ('direct','two',array['w-nella-van-daval','w-ryan-rogal','w-lee-van-cribb','w-juno-tack','w-b-kal-damar','w-b-nella-van-daval','w-b-ryan-rogal','w-sh-sol-forst','w-ov-anka-kramer','w-ov-oleg-ali','w-bt-kinta-lar','w-bt-the-warden','w-st-isabel','w-st-naka']),
    ('conditional','two',array['w-kurt-bilar','w-ov-kurt-bilar','w-sh-lok-tekt','w-dm-vila-noir','w-in-an-d3rs','w-st-yarcon']),
    ('direct','variable',array['w-st-namari']),
    ('conditional','variable',array['w-arbiter','w-b-myla-dystra','w-fe-metaxis','w-in-omnitus','w-st-aponi'])
  ) g(timing,band,ids) cross join lateral unnest(g.ids) card(id)
),
snapshots as materialized (
  select d.game_id as game,d.seat,d.turn_no as t,coalesce(sum(c.quantity),0) as size,
    coalesce(sum(c.quantity) filter(where c.card_id like 'w-%'),0) as crew,
    coalesce(sum(c.quantity) filter(where cl.class='direct'),0) as direct,
    coalesce(sum(c.quantity) filter(where cl.class='conditional'),0) as conditional,
    coalesce(sum(c.quantity) filter(where cl.class='none'),0) as no_actions,
    coalesce(sum(c.quantity) filter(where cl.action_yield='one'),0) as one_action,
    coalesce(sum(c.quantity) filter(where cl.action_yield='two'),0) as two_plus,
    coalesce(sum(c.quantity) filter(where cl.action_yield='variable'),0) as variable_actions,
    coalesce(sum(c.quantity) filter(where dcl.band='one'),0) as draw_one,
    coalesce(sum(c.quantity) filter(where dcl.band='two'),0) as draw_two,
    coalesce(sum(c.quantity) filter(where dcl.band='variable'),0) as draw_variable,
    coalesce(sum(c.quantity) filter(where dcl.timing='direct'),0) as draw_direct,
    coalesce(sum(c.quantity) filter(where dcl.timing='conditional'),0) as draw_cond,
    coalesce(sum(c.quantity) filter(where cl.id is not null and dcl.id is null),0) as draw_none,
    coalesce(sum(c.quantity) filter(where cl.class in ('direct','conditional') and dcl.id is not null),0) as draw_both,
    coalesce(sum(c.quantity) filter(where c.card_id in ('thruster','thrusterPlus','thrusterX','reactorPlus')),0) as draw_other,
    coalesce(sum(c.quantity) filter(where c.card_id in ('reactor','reactorPlus','reactorX','thrusterPlus','shieldPlus','damagePlus')),0) as action_other,
    coalesce(sum(c.quantity) filter(where a.id is not null),0) as advanced,
    coalesce(sum(c.quantity) filter(where c.card_id like 'reactor%'),0) as reactors,
    coalesce(sum(c.quantity) filter(where c.card_id like 'thruster%'),0) as thrusters,
    coalesce(sum(c.quantity) filter(where c.card_id like 'shield%'),0) as shields,
    coalesce(sum(c.quantity) filter(where c.card_id like 'damage%'),0) as damage,
    coalesce(sum(c.quantity) filter(where c.card_id='miss'),0) as misses,
    coalesce(jsonb_object_agg(c.card_id,c.quantity) filter(where a.id is not null),'{}') as upgrades
  from games g join private.table_statistics_decks d on d.game_id=g.game
  left join private.table_statistics_deck_cards c on (c.game_id,c.seat,c.turn_no)=(d.game_id,d.seat,d.turn_no)
  left join advanced a on a.id=c.card_id left join crew_classes cl on cl.id=c.card_id
  left join draw_classes dcl on dcl.id=c.card_id
  group by d.game_id,d.seat,d.turn_no
),
intervals as materialized (
  select s.*,lead(t) over(partition by game,seat order by t) as until from snapshots s
),
enabled as (
  select g.game from games g where exists(select 1 from private.table_statistics_events e where e.game_id=g.game
    and e.kind='stock' and e.source='supply:upgrade') or exists(select 1 from snapshots s where s.game=g.game and s.advanced>0)
),
player_decks as materialized (
  select d.*,stage.name as checkpoint,p.is_winner as won,g.n,
    case when p.is_winner then 'Winners' else 'Other finishers' end as outcome
  from games g join public.game_participants p on p.game_id=g.id
  cross join lateral (values ('Midgame',g.through_turn/2),('Finish',g.through_turn)) stage(name,cutoff)
  join intervals d on d.game=g.game and d.seat=(p.start_order+g.first_seat)%g.n and d.t<=stage.cutoff
    and (d.until is null or d.until>stage.cutoff) and d.size>0
  where p_scope<>'yours' or d.seat=g.viewer_seat
),
flight_seats as materialized (
  select g.game,(m->>'turn')::int as turn_no,m->>'mission' as contract,m->>'outcome' as outcome,
    jsonb_array_length(m->'crew') as party,d.seat,d.size,d.crew,d.direct,d.conditional,d.no_actions,d.advanced,
    d.reactors,d.thrusters,d.shields,d.damage,d.misses,d.upgrades,d.one_action,d.two_plus,d.variable_actions,
    d.draw_one,d.draw_two,d.draw_variable,d.draw_direct,d.draw_cond,d.draw_none,d.draw_both,d.draw_other,d.action_other
  from games g cross join lateral jsonb_array_elements(g.log->'missions') m
  cross join lateral jsonb_array_elements(m->'crew') member
  join intervals d on d.game=g.game and d.seat=(member->>'seat')::int and d.t<(m->>'turn')::int
    and (d.until is null or d.until>=(m->>'turn')::int) and d.size>0
  where (p_scope<>'yours' or exists(select 1 from jsonb_array_elements(m->'crew') member_seat
    where (member_seat->>'seat')::int=g.viewer_seat))
    and m->>'outcome' in ('success','fail') and not coalesce((m->>'contest')::boolean,false)
),
flight_decks as materialized (
  select game,turn_no,contract,outcome,party,case when party=1 then 'Solo' else party||'-player party' end as party_name,
    sum(size) size,sum(crew) crew,sum(direct) direct,sum(conditional) conditional,sum(no_actions) no_actions,sum(advanced) advanced,
    sum(reactors) reactors,sum(thrusters) thrusters,sum(shields) shields,sum(damage) damage,sum(misses) misses,
    sum(one_action) one_action,sum(two_plus) two_plus,sum(variable_actions) variable_actions,
    sum(draw_one) draw_one,sum(draw_two) draw_two,sum(draw_variable) draw_variable,sum(draw_direct) draw_direct,sum(draw_cond) draw_cond,sum(draw_none) draw_none,sum(draw_both) draw_both,sum(draw_other) draw_other,sum(action_other) action_other
  from flight_seats group by game,turn_no,contract,outcome,party having count(distinct seat)=party
),
observations as materialized (
  select p.game,'Game' as scope,'Midgame' as party_name,p.seat as observation,p.won,p.size,p.crew,p.direct,p.conditional,
    p.no_actions,p.advanced,p.reactors,p.thrusters,p.shields,p.damage,p.misses,p.one_action,p.two_plus,p.variable_actions,
    p.draw_one,p.draw_two,p.draw_variable,p.draw_direct,p.draw_cond,p.draw_none,p.draw_both,p.draw_other,p.action_other
  from player_decks p where checkpoint='Midgame'
  union all select f.game,'Mission',f.party_name,f.turn_no,f.outcome='success',f.size,f.crew,f.direct,f.conditional,f.no_actions,
    f.advanced,f.reactors,f.thrusters,f.shields,f.damage,f.misses,f.one_action,f.two_plus,f.variable_actions,
    f.draw_one,f.draw_two,f.draw_variable,f.draw_direct,f.draw_cond,f.draw_none,f.draw_both,f.draw_other,f.action_other from flight_decks f
),
features as materialized (
  select o.game,o.scope,o.party_name,o.observation,o.won,c.name,c.quantity,c.quantity::numeric/o.size as share
  from observations o cross join lateral (values ('All crew',crew),('Crew granting actions on play',direct),
    ('Conditional action crew',conditional),('Crew with no action grant',no_actions),
    ('All action-granting crew',direct+conditional),('All advanced actions',advanced),
    ('1 action only',one_action),('2+ actions only',two_plus),('Variable action return',variable_actions),
    ('All draw-capable cards',draw_direct+draw_cond+draw_other),('All action-granting cards',direct+conditional+action_other),
    ('1 draw only',draw_one),
    ('2+ draws only',draw_two),
    ('Variable card draw',draw_variable),
    ('Crew drawing on play',draw_direct),
    ('Conditional draw crew',draw_cond),
    ('Crew without card draw',draw_none),
    ('Crew capable of actions and draw',draw_both),
    ('Reactors',reactors),('Thrusters',thrusters),('Shields',shields),('Damage',damage),('Misses',misses)) c(name,quantity)
),
player_upgrades as (
  select p.game,'Advanced' as scope,'Midgame' as party_name,p.seat as observation,p.won,a.name,
    coalesce((p.upgrades->>a.id)::int,0) as quantity,coalesce((p.upgrades->>a.id)::int,0)::numeric/p.size as share
  from player_decks p join enabled e on e.game=p.game cross join advanced a where p.checkpoint='Midgame'
),
mission_upgrades as (
  select f.game,'Mission' as scope,f.party_name,f.turn_no as observation,f.outcome='success' as won,a.name,
    sum(coalesce((s.upgrades->>a.id)::int,0)) as quantity,sum(coalesce((s.upgrades->>a.id)::int,0))::numeric/f.size as share
  from flight_decks f join enabled e on e.game=f.game join flight_seats s on s.game=f.game and s.turn_no=f.turn_no and s.contract=f.contract cross join advanced a
  group by f.game,f.party_name,f.turn_no,f.outcome,a.name,f.size
),
measures as (
  select all_features.*,share-avg(share) over peers as centered_share,won::int-avg(won::int) over peers as centered_win,
    min(share) over peers<max(share) over peers as varies,
    bool_or(won) over peers and bool_or(not won) over peers as mixed_outcomes
  from (select * from features union all select * from player_upgrades union all select * from mission_upgrades) all_features
  join games g on g.game=all_features.game
  window peers as (partition by scope,party_name,name,
    case when p_scope='yours' and scope in ('Game','Advanced') then g.n::text else all_features.game::text end)
),
associations as (
  select scope,party_name,name,count(*) as n,count(distinct game) as games,count(distinct game) filter(where varies) as varying_games,
    scope in ('Game','Mission') and name in ('1 action only','2+ actions only','Variable action return') as is_action_yield,
    scope in ('Game','Mission') and name in ('1 draw only','2+ draws only','Variable card draw','Crew drawing on play','Conditional draw crew','Crew without card draw','Crew capable of actions and draw','All draw-capable cards','All action-granting cards') as is_draw,
    count(*) filter(where won) as successes,count(*) filter(where not won) as failures,
    count(*) filter(where quantity>0) as with_card,count(*) filter(where quantity=0) as without_card,
    avg(won::int) filter(where quantity>0) as rate_with,avg(won::int) filter(where quantity=0) as rate_without,
    avg(share) filter(where won) as share_won,avg(share) filter(where not won) as share_lost,avg(quantity) as mean_cards,
    corr(centered_share,centered_win) as correlation,
    count(distinct game) filter(where varies and mixed_outcomes) as informative_games,
    count(*) filter(where varies and mixed_outcomes and won) as informative_wins,
    count(*) filter(where varies and mixed_outcomes and not won) as informative_losses,
    corr(centered_share,centered_win) filter(where varies and mixed_outcomes) as informative_correlation
  from measures group by scope,party_name,name
),
mixes as (
  select o.*,
    case when draw_direct+draw_cond+draw_other>direct+conditional+action_other then 'More draw sources'
      when draw_direct+draw_cond+draw_other<direct+conditional+action_other then 'More action sources' else 'Equal draw and action sources' end as balance,
    (case when crew=0 then '0%' when crew*5<size then 'under 20%' else '20%+' end)||' crew / '||
    (case when advanced=0 then '0%' when advanced*5<size then 'under 20%' else '20%+' end)||' advanced / '||
    (case when crew=0 then 'no crew' when direct+conditional+no_actions<crew then 'unclassified crew'
      when direct+conditional=0 then 'no action-granting crew' when 2*(direct+conditional)>=crew then 'at least half of crew grant actions'
      else 'under half of crew grant actions' end) as composition
  from observations o
),
profile_decks as (
  select p.checkpoint||' / '||p.outcome as label,p.size,p.crew,p.direct,p.conditional,p.no_actions,p.advanced,
    p.one_action,p.two_plus,p.variable_actions,
    p.draw_one,p.draw_two,p.draw_variable,p.draw_direct,p.draw_cond,p.draw_none,p.draw_both,p.draw_other,p.action_other from player_decks p
),
metrics(section,label,n,vals) as (
  select 'deckOutcomes',label,count(*),jsonb_build_array(avg(size),avg(crew),avg(crew::numeric/size),avg(advanced),avg(advanced::numeric/size),
    avg(direct),avg(direct::numeric/size),avg(conditional),avg(conditional::numeric/size),avg(no_actions),avg(no_actions::numeric/size),
    avg((direct+conditional)::numeric/nullif(crew,0)),avg(crew-direct-conditional-no_actions),
    avg(one_action),avg(one_action::numeric/size),avg(two_plus),avg(two_plus::numeric/size),
    avg(variable_actions),avg(variable_actions::numeric/size),
    avg(draw_one),avg((draw_one)::numeric/size),
    avg(draw_two),avg((draw_two)::numeric/size),
    avg(draw_variable),avg((draw_variable)::numeric/size),
    avg(draw_direct),avg((draw_direct)::numeric/size),
    avg(draw_cond),avg((draw_cond)::numeric/size),
    avg(draw_none),avg((draw_none)::numeric/size),
    avg(draw_both),avg((draw_both)::numeric/size),
    avg(draw_direct+draw_cond+draw_other),avg((draw_direct+draw_cond+draw_other)::numeric/size),
    avg(direct+conditional+action_other),avg((direct+conditional+action_other)::numeric/size)) from profile_decks group by label
  union all select case when scope='Game' then 'winningMix' else 'missionMix' end,
    case when scope='Game' then composition else party_name||' / '||composition end,count(*),
    jsonb_build_array(count(*) filter(where won),count(*) filter(where not won),avg(won::int),avg(crew::numeric/size),
      avg(advanced::numeric/size),avg((direct+conditional)::numeric/size),avg(no_actions::numeric/size),count(distinct game),
      avg(one_action::numeric/size),avg(two_plus::numeric/size),avg(variable_actions::numeric/size),
      avg((draw_one)::numeric/size),avg((draw_two)::numeric/size),avg((draw_variable)::numeric/size),
      avg((draw_direct+draw_cond+draw_other)::numeric/size),avg((direct+conditional+action_other)::numeric/size))
    from mixes group by scope,party_name,composition
  union all select case when scope='Game' then 'drawBalanceWins' else 'drawBalanceMissions' end,
    case when scope='Game' then balance else party_name||' / '||balance end,count(*),
    jsonb_build_array(count(*) filter(where won),count(*) filter(where not won),avg(won::int),
      avg((draw_direct+draw_cond+draw_other)::numeric/size),avg((direct+conditional+action_other)::numeric/size),
      avg(draw_both::numeric/size),count(distinct game)) from mixes group by scope,party_name,balance
  union all select case scope when 'Game' then 'winningLinks' when 'Advanced' then 'advancedWins' else 'missionLinks' end,
    case when scope='Mission' then party_name||' / '||name else name end,n,jsonb_build_array(
      case when is_action_yield or is_draw then case when informative_games>=5 and least(informative_wins,informative_losses)>=5 then informative_correlation end
        when varying_games>=5 and successes>=5 and failures>=5 and (scope<>'Advanced' or least(with_card,without_card)>=5) then correlation end,
      share_won,share_lost,mean_cards,rate_with,rate_without,with_card,without_card,games,
      case when is_action_yield or is_draw then informative_games else varying_games end)
    from associations
  union all select case when is_draw then case when scope='Game' then 'crewDrawWins' else 'crewDrawMissions' end
    else case when scope='Game' then 'crewActionWins' else 'crewActionMissions' end end,
    case when scope='Mission' then party_name||' / '||name else name end,n,jsonb_build_array(
      case when informative_games>=5 and least(informative_wins,informative_losses)>=5 then informative_correlation end,share_won,share_lost,mean_cards,
      rate_with,rate_without,with_card,without_card,games,informative_games,successes,failures,varying_games)
    from associations where is_action_yield or is_draw
  union all select 'missionOutcomes',party_name||' / '||case outcome when 'success' then 'Successful' else 'Failed' end,count(*),
    jsonb_build_array(avg(size),avg(crew),avg(crew/size),avg(advanced),avg(advanced/size),avg(direct/size),avg(conditional/size),
      avg(no_actions/size),avg(reactors/size),avg(thrusters/size),avg(shields/size),avg(damage/size),avg(misses/size),
      avg((direct+conditional)/nullif(crew,0)),count(distinct game),avg(one_action),avg(one_action/size),
      avg(two_plus),avg(two_plus/size),avg(variable_actions),avg(variable_actions/size),
    avg(draw_one),avg((draw_one)::numeric/size),
    avg(draw_two),avg((draw_two)::numeric/size),
    avg(draw_variable),avg((draw_variable)::numeric/size),
    avg(draw_direct),avg((draw_direct)::numeric/size),
    avg(draw_cond),avg((draw_cond)::numeric/size),
    avg(draw_none),avg((draw_none)::numeric/size),
    avg(draw_both),avg((draw_both)::numeric/size),
    avg(draw_direct+draw_cond+draw_other),avg((draw_direct+draw_cond+draw_other)::numeric/size),
    avg(direct+conditional+action_other),avg((direct+conditional+action_other)::numeric/size)) from flight_decks group by party_name,outcome
)
select coalesce(jsonb_agg(jsonb_build_object('section',section,'name',label,'card',null,'cardName',null,'n',n,'values',vals)
  order by section,label),'[]') from metrics;
$deck$;
revoke all on function private.flight_deck_metrics(integer,text,uuid) from public,anon,authenticated,service_role;

-- Keep both old one-argument helpers and the existing RPC compatible with installed clients.
create or replace function private.flight_report(p_size integer)
returns jsonb language sql stable security definer set search_path='' as $legacy_report$
  select private.flight_report(p_size,'tables');
$legacy_report$;
create or replace function private.flight_deck_metrics(p_size integer)
returns jsonb language sql stable security definer set search_path='' as $legacy_deck$
  select private.flight_deck_metrics(p_size,'tables');
$legacy_deck$;

create or replace function private.scoped_flight_statistics(p_size integer,p_scope text,p_game uuid default null)
returns jsonb language sql stable security definer set search_path='' as $scoped_report$
  with base as materialized (select private.flight_report(p_size,p_scope,p_game) as report)
  select jsonb_set(report,'{rows}',(report->'rows') || private.flight_deck_metrics(p_size,p_scope,p_game)) from base;
$scoped_report$;
revoke all on function private.scoped_flight_statistics(integer,text,uuid) from public,anon,authenticated,service_role;

create or replace function public.get_table_flight_comparison(p_size integer default null)
returns jsonb language sql stable security definer set search_path='' as $comparison$
  select jsonb_build_object('yours',private.scoped_flight_statistics(p_size,'yours'),
                            'global',private.scoped_flight_statistics(p_size,'global'));
$comparison$;
revoke all on function public.get_table_flight_comparison(integer) from public,anon,service_role;
grant execute on function public.get_table_flight_comparison(integer) to authenticated;

-- Every recorded winner is evaluated at the player-game level, for both cohorts.
create or replace function public.get_game_outcome_comparison()
returns jsonb language sql stable security definer set search_path='' as $overview$
  with seats as materialized (
    select g.id game,p.profile_id,p.is_winner
    from public.games g join public.game_participants p on p.game_id=g.id
    where g.status='finished' and exists(select 1 from public.game_participants w where w.game_id=g.id and w.is_winner)
      and exists(select 1 from public.profiles u where u.id=(select auth.uid()) and u.deleted_at is null and not u.is_guest)
  ), totals as (
    select cohorts.scope,count(distinct s.game) games,count(s.game) finishes,count(s.game) filter(where s.is_winner) wins
    from (values ('yours'),('global')) cohorts(scope)
    left join seats s on cohorts.scope='global' or s.profile_id=(select auth.uid()) group by cohorts.scope
  )
  select jsonb_object_agg(scope,jsonb_build_object('games',games,'finishes',finishes,'wins',wins,'winRate',wins::numeric/nullif(finishes,0)))
  from totals;
$overview$;
revoke all on function public.get_game_outcome_comparison() from public,anon,service_role;
grant execute on function public.get_game_outcome_comparison() to authenticated;

-- A coach may inspect only the current caller's own observations in the selected saved game.
create or replace function public.get_my_game_flight_summary(p_game uuid)
returns jsonb language sql stable security definer set search_path='' as $coach_game$
  with mine as materialized (
    select private.scoped_flight_statistics(null,'yours',p_game) report where p_game is not null
  )
  select report from mine where (report->>'games')::int=1;
$coach_game$;
revoke all on function public.get_my_game_flight_summary(uuid) from public,anon,service_role;
grant execute on function public.get_my_game_flight_summary(uuid) to authenticated;
