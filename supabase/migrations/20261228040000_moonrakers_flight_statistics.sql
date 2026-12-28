-- Only confirmed Table deliveries can bind a private seat to an account.
-- Keep the public score ledger (without names, tokens or hidden cards) for exact
-- hazard losses, including prestige floors and concessions in mid-turn.
create table private.flight_score_ledgers (
  game_id uuid primary key,
  turns jsonb not null check (jsonb_typeof(turns) = 'array'),
  winner integer not null,
  race_target integer,
  concessions jsonb not null default '[]'
);
create table private.flight_verified_seats (
  game_id uuid not null references private.flight_score_ledgers on delete cascade,
  seat integer not null check (seat between 0 and 4),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  primary key (game_id, seat),
  unique (game_id, profile_id)
);
alter table private.flight_score_ledgers enable row level security;
alter table private.flight_verified_seats enable row level security;
revoke all on private.flight_score_ledgers, private.flight_verified_seats from public, anon, authenticated, service_role;

create or replace function public.register_table_game(
  p_result jsonb, p_profiles uuid[], p_payload jsonb, p_actor uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  response jsonb;
  game_key uuid := (p_result->>'gameId')::uuid;
begin
  response := private.persist_table_game(p_result,p_profiles,p_payload,p_actor);
  insert into private.flight_score_ledgers(game_id, turns, winner, race_target, concessions)
  values (game_key,p_result->'turns',(p_result->>'winner')::int,
    case when p_result->>'rounds' is null then (p_result->>'target')::int end,
    coalesce(p_result->'concessions','[]')) on conflict do nothing;
  insert into private.flight_verified_seats(game_id,seat,profile_id)
    select game_key,(n-1)::int,profile from unnest(p_profiles) with ordinality a(profile,n)
    where profile is not null on conflict do nothing;
  return response;
end $$;
revoke all on function public.register_table_game(jsonb,uuid[],jsonb,uuid) from public, anon, authenticated;
grant execute on function public.register_table_game(jsonb,uuid[],jsonb,uuid) to service_role;

-- All raw observations stay private. Access is limited to completed human
-- tables where the caller was a participant. Draft choices additionally
-- require an independently verified Table seat; a manual upload cannot bind one.
create function private.flight_report(p_size integer)
returns jsonb language sql stable security definer set search_path = '' as $report$
with
games as materialized (
  select g.id as saved,g.client_game_id as game,g.target_prestige as target,g.winner_profile_id as winner_profile,
    l.log,l.first_seat, roster.n, s.origin,s.complete as detail_complete,s.through_turn,
    f.turns as scores,f.winner,f.race_target,coalesce(f.concessions,l.log->'concessions','[]') as concessions
  from public.games g join public.online_game_logs l on l.game_id=g.id
  cross join lateral (select count(*)::integer n from public.game_participants p where p.game_id=g.id) roster
  left join private.table_statistics_games s on s.game_id=g.client_game_id and s.first_seat=l.first_seat and s.seat_count=roster.n
  left join private.flight_score_ledgers f on f.game_id=g.client_game_id
  where g.status='finished' and roster.n between 2 and 5 and (p_size is null or p_size=roster.n)
    and exists (select 1 from public.game_participants p join public.profiles u on u.id=p.profile_id
      where p.game_id=g.id and u.id=(select auth.uid()) and u.deleted_at is null and not u.is_guest)
  order by coalesce(g.finished_at,g.created_at) desc,g.id limit 100
),
seats as materialized (
  select g.game,p.id as participant,p.profile_id,(p.start_order+g.first_seat)%g.n as seat,
    coalesce(nullif(p.display_name_snapshot,''),p.player_name_snapshot) as name,p.is_winner
  from games g join public.game_participants p on p.game_id=g.saved
),
stops as (
  select g.game,(c->>'seat')::int seat,min((c->>'turn')::int) stops
  from games g cross join lateral jsonb_array_elements(g.concessions) c group by 1,2
),
events as materialized (
  select e.* from private.table_statistics_events e join games g on g.game=e.game_id and g.origin is not null
  where not e.ai and not exists(select 1 from stops x where x.game=g.game and x.seat=e.seat and x.stops<=e.turn_no)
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
attempts as materialized (
  select m.game_id game,m.turn_no t,m.attempt,m.contract_id card,m.leader_seat leader,
    bool_or(status in ('launch','ordered','contest')) launched,bool_or(status='success') succeeded,
    bool_or(status in ('fail','success')) settled,bool_or(status in ('withdraw','success','fail')) closed
  from private.table_statistics_missions m join games g on g.game=m.game_id and g.origin is not null
  where not exists(select 1 from stops x where x.game=g.game and x.seat=m.leader_seat and x.stops<=m.turn_no)
  group by 1,2,3,4,5
),
options as (
  select distinct game_id game,turn_no t,seat,card_id card from events where kind='decision' and source='mission:option'
),
option_rates as (
  select o.card,count(*) options,count(*) filter(where exists(select 1 from attempts a where a.game=o.game and a.t=o.t and a.card=o.card)) picks
  from options o group by o.card
),
choices as (
  select card,count(*) filter(where closed) as attempts,count(*) filter(where closed and launched) as launched,
    count(*) filter(where settled) as settled,count(*) filter(where succeeded) as won from attempts group by card
),
pairs as materialized (
  select h.*,l.profile_id as leader_profile,l.name as leader_name,lf.net leader_net,lf.credits leader_credits
  from flights h join seats l on l.game=h.game and l.seat=h.leader
  join flights lf on lf.game=h.game and lf.t=h.t and lf.seat=h.leader and lf.card=h.card
  where h.role='Helper'
),
paired as (
  select h.*,b.net peer_net from pairs h left join lateral (
    select avg(x.net) net from pairs x where x.leader_profile=h.leader_profile and x.profile_id<>h.profile_id
      and x.card=h.card and x.party=h.party and not (x.game=h.game and x.t=h.t)
  ) b on true
),
haz as materialized (
  select a.game,a.t,a.card,h.seat,h.dice,h.hazards,h.unblocked,f.lost,f.role,initial.dice initial_dice,initial.hazards initial_hazards
  from private.table_statistics_hazards h join attempts a on a.game=h.game_id and a.attempt=h.attempt
  join flights f on f.game=a.game and f.t=a.t and f.seat=h.seat and f.card=a.card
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
  from buys b join games g on g.game=b.game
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
  from owned_flights f left join lateral (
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
  select f.*,d.size,d.misses,p.opening from flights f join games g on g.game=f.game and g.origin='live' and g.detail_complete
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
  from events e join games g on g.game=e.game_id and g.origin='live' and g.detail_complete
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
    join seats s on s.game=e.game_id and s.seat=t.leader_seat
    where e.visible>0 and (t.ai_mask & (1<<t.leader_seat))=0 and not exists(
      select 1 from stops z where z.game=e.game_id and z.seat=t.leader_seat and z.stops<=t.turn_no)
    union all
    select e.card_id,s.profile_id,e.kind='bought',e.kind='discarded'
    from events e join seats s on s.game=e.game_id and s.seat=e.seat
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
  from ownership where card like 'w-%' or card like 'p-%' group by card
),
stock as (
  select e.*,sum(amount) over(partition by game_id,card_id order by event_index) balance
  from events e join games g on g.game=e.game_id and g.origin='live' and g.detail_complete
  where kind='stock' and source='supply:upgrade'
),
ok_balances as (
  select b.*,row_number() over(partition by b.game_id,b.seat order by b.turn_no desc) as pos
  from private.table_statistics_balances b join games g on g.game=b.game_id and g.origin='live' and g.detail_complete
  where not exists(select 1 from stops x where x.game=b.game_id and x.seat=b.seat)
),
own_goals as (
  select e.*,lead(source) over same as next_source
  from events e join private.flight_verified_seats v on v.game_id=e.game_id and v.seat=e.seat and v.profile_id=(select auth.uid())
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
  from events e where e.kind='decision' and e.source like 'destination:%'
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
  from flights f join games g on g.game=f.game
  left join private.table_statistics_missions m on m.game_id=f.game and m.turn_no=f.t and m.contract_id=f.card and m.status='contest'
  left join lateral (select g.scores->(f.t-1) as turn_item) q on true
  where f.contest
),
late as (
  select h.*,l.is_winner as leader_won,
    not exists(select 1 from score_history q where q.game=h.game and q.seat=h.seat and q.leader=h.seat and q.t>h.t) no_next_turn
  from pairs h join games g on g.game=h.game join seats l on l.game=h.game and l.seat=h.leader
  join score_history s on s.game=h.game and s.t=h.t and s.seat=h.leader
  where s.prior between g.target-2 and g.target-1 and g.target is not null and (g.scores is null or g.race_target is not null)
    and not exists(select 1 from stops x where x.game=h.game and x.seat in(h.seat,h.leader))
),
-- Each row has a section, a label, an optional card, a sample count and
-- measurements in the order specified by the shared presentation contract.
metrics(section,label,card,n,vals) as (
  select 'net',role,card,count(net),jsonb_build_array(avg(net),avg(credits) filter(where net is not null),
    count(*) filter(where outcome='success' and net is not null)::numeric/nullif(count(net),0)) from flights
    where not contest group by role,card having count(net)>0
  union all select 'purchase',phase,card,count(*),jsonb_build_array(count(used),avg((used is not null)::int),
    percentile_cont(.5) within group(order by wait_flights) filter(where used is not null),avg(amount)) from uses group by phase,card
  union all select 'choices','',coalesce(o.card,c.card),coalesce(o.options,0),
    jsonb_build_array(o.picks::numeric/nullif(o.options,0),c.launched::numeric/nullif(c.attempts,0),c.won::numeric/nullif(c.settled,0),o.picks,c.attempts,c.settled)
    from option_rates o full join choices c using(card)
  union all select 'partners',leader_name||' with '||name,null,count(*),jsonb_build_array(avg(net),avg(peer_net),avg(credits),
    avg(coalesce((gave->>'shield')::numeric,0)) filter(where gave is not null),avg(coalesce((gave->>'damage')::numeric,0)) filter(where gave is not null),
    (select avg(n.dice) from private.table_statistics_negotiations n join attempts a on a.game=n.game_id and a.attempt=n.attempt
      join pairs z on z.game=a.game and z.t=a.t and z.seat=n.helper_seat and z.card=a.card
      where n.action='agreed' and a.settled and z.profile_id=p.profile_id and z.leader_profile=p.leader_profile),avg(leader_net),avg(leader_credits))
    from paired p group by p.profile_id,p.leader_profile,p.leader_name,p.name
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
  union all select 'cash',source,null,count(*),jsonb_build_array(sum(greatest(amount,0)),sum(greatest(-amount,0))) from events
    where kind in ('earn','spend') group by source
  union all select 'cashTiming','First purchase',null,count(*),jsonb_build_array(percentile_cont(.5) within group(order by first_buy),null) from (
    select e.game_id,e.seat,min(e.turn_no) first_buy from events e join games g on g.game=e.game_id and g.detail_complete and g.origin='live'
    where e.kind='bought' group by e.game_id,e.seat) t having count(*)>0
  union all select 'cashTiming','Unspent at finish',null,count(*),jsonb_build_array(null,avg(credits)) from ok_balances where pos=1 having count(*)>0
  union all select 'objectives','',o.card_id,o.offered,jsonb_build_array(coalesce(k.kept,0)::numeric/nullif(o.offered,0),
    k.claimed::numeric/nullif(k.kept,0),k.wait,k.kept,k.claimed)
    from (select card_id,count(*) offered from own_goals where source='offered' and next_source in ('kept','declined') group by card_id) o
    left join (select card_id,count(*) kept,count(claimed) claimed,percentile_cont(.5) within group(order by claimed-turn_no) wait from goal_keeps group by card_id) k using(card_id)
  union all select 'reputation',r.faction||' / '||r.reason,null,count(*),jsonb_build_array(
    sum(case when r.category='gain' then r.amount else 0 end),sum(case when r.category='spend' then r.amount else 0 end),
    sum(case when r.category='loss' then r.amount else 0 end),count(r.payment_total)) from private.table_statistics_reputation r
    join games g on g.game=r.game_id where r.ai is false and not exists(select 1 from stops x where x.game=r.game_id and x.seat=r.seat and x.stops<=r.turn_no)
    group by r.faction,r.reason
  union all select 'sectors',split_part(d.source,':',2),null,count(*),jsonb_build_array(count(*) filter(where d.amount=1),
    count(*) filter(where d.amount=2),count(*) filter(where d.amount=0),
    avg(f.net) filter(where d.amount<>0 and d.last_on_turn=1),avg(f.credits) filter(where d.amount<>0 and d.last_on_turn=1),
    avg((f.outcome='success')::int) filter(where d.amount<>0 and d.last_on_turn=1)) from destinations d
    left join flights f on f.game=d.game_id and f.t=d.turn_no and f.seat=d.seat and f.leader=d.seat and not f.contest group by d.source
  union all select 'events',d.source,d.card_id,count(*),jsonb_build_array(count(*)::numeric/nullif(sum(count(*)) over(partition by d.card_id),0))
    from policy_decisions d where d.source not like 'vote:%' and d.source not like 'tie:%' and d.source not like 'policy:%'
    and d.source not in ('skip:unavailable','skip:concede','chooseEvent') and d.source not like 'rep:%' group by d.card_id,d.source
  union all select 'policies','',card_id,count(*),jsonb_build_array(sum(yes)::numeric/nullif(sum(cast_votes),0),
    avg((source='policy:passed')::int),count(*) filter(where tie),sum(cast_votes)) from settled_policies group by card_id
  union all select 'contests',coalesce('Position '||position,'Order unrecorded'),card,count(*),
    jsonb_build_array(count(*) filter(where first_place),count(*) filter(where second_place),avg(paid),avg(credits)) from contest_entries group by position,card
  union all select 'late','Within two prestige of target',null,count(*),jsonb_build_array(avg((leader_won and no_next_turn)::int),
    avg(net),avg(credits),count(*) filter(where leader_won and no_next_turn)) from late having count(*)>0
  union all select case when k.id like 'w-%' then 'crew' else 'parts' end,'',k.id,coalesce(r.matched,0),
    jsonb_build_array(case when r.games>=3 and r.matched>=8 then r.prestige end,r.prestige,r.credits,coalesce(r.games,0),coalesce(r.flights,0))
    from (select card id from armory union select card from holdings) k left join ratings r on r.item=k.id where k.id like 'w-%' or k.id like 'p-%'
)
select jsonb_build_object('games',(select count(*) from games),'complete',(select count(*) from games where origin='live' and detail_complete),
  'archived',(select count(*) from games where origin='archived_replay'),'verified',(select count(*) from games g where exists(
    select 1 from private.flight_verified_seats v where v.game_id=g.game and v.profile_id=(select auth.uid()))),
  'rows', coalesce((select jsonb_agg(jsonb_build_object('section',m.section,'name',m.label,'card',m.card,'cardName',c.name,'n',m.n,'values',m.vals)
     order by m.section,c.name,m.card,m.label) from metrics m left join card_names c on c.id=m.card),'[]'::jsonb))
$report$;
revoke all on function private.flight_report(integer) from public,anon,authenticated,service_role;

create function public.get_table_flight_statistics(p_size integer default null)
returns jsonb language sql stable security definer set search_path = '' as $$
 select private.flight_report(p_size);
$$;
revoke all on function public.get_table_flight_statistics(integer) from public,anon,service_role;
grant execute on function public.get_table_flight_statistics(integer) to authenticated;

