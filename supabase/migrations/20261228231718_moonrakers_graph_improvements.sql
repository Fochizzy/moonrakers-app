-- Data for the deck timeline, payoff, combo-step and drilldown charts. Win and
-- mission associations and Armory replacements already have shared aggregates.

-- The same per-card bands as private.flight_deck_metrics. scripts/graph-insights.test.ts
-- fails if either list changes without the other.
create or replace function private.flight_crew_bands()
returns table(id text,actions text,draws text) language sql immutable set search_path='' as $bands$
  with grants(id,band) as (select card.id,g.band from (values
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
  ) g(timing,band,ids) cross join lateral unnest(g.ids) card(id)),
  draws(id,band) as (select card.id,g.band from (values
    ('direct','one',array['w-pip-harrow','w-odalys-crane','w-sister-vane','w-b-sella-pelleon','w-st-hadria']),
    ('conditional','one',array['w-b-bill-bendo','w-ov-io-l1-on','w-ov-pat-nungar']),
    ('direct','two',array['w-nella-van-daval','w-ryan-rogal','w-lee-van-cribb','w-juno-tack','w-b-kal-damar','w-b-nella-van-daval','w-b-ryan-rogal','w-sh-sol-forst','w-ov-anka-kramer','w-ov-oleg-ali','w-bt-kinta-lar','w-bt-the-warden','w-st-isabel','w-st-naka']),
    ('conditional','two',array['w-kurt-bilar','w-ov-kurt-bilar','w-sh-lok-tekt','w-dm-vila-noir','w-in-an-d3rs','w-st-yarcon']),
    ('direct','variable',array['w-st-namari']),
    ('conditional','variable',array['w-arbiter','w-b-myla-dystra','w-fe-metaxis','w-in-omnitus','w-st-aponi'])
  ) g(timing,band,ids) cross join lateral unnest(g.ids) card(id))
  select g.id,g.band,coalesce(d.band,'none') from grants g left join draws d using(id);
$bands$;

-- The same activated ship parts as the purchase-to-first-use report. Other parts are passive.
create or replace function private.flight_activated_parts()
returns text[] language sql immutable set search_path='' as $parts$
  select array['p-b-dark-matter-mk3','p-b-defender-5000','p-b-mg-charge-core','p-b-mg1-kinetic','p-b-mg2-laser-turrets','p-b-multi-stage-m1','p-b-replicator-mk1','p-b-swarm-mk1','p-b-symbiote-9000','p-b-the-clone-bay','p-b-the-pursuer','p-b-the-quantum-driver','p-bt-envoy-shuttle','p-bt-flak-mine','p-bt-lr-targeting-core','p-bt-proto-warning-system','p-bt-pulse-exchange','p-bt-pulse-recycler','p-bt-radar-repeater','p-clone-bay','p-contributor-mk2','p-defender-5000','p-dm-bulwark-5040','p-dm-fragmentor-mk3','p-dm-injector-t9','p-dm-lr-42-auto','p-dm-photon-cannon','p-dm-pod-coils','p-dm-prism-canister','p-dm-security-buffer','p-dm-the-lattice','p-dm-the-transponder','p-fe-sos','p-hypershift','p-in-tertiary-drive-mk1','p-in-the-hexahedron','p-in-trajectory-array-k4','p-mg2-laser-turrets','p-multi-stage-m1','p-no-the-automaton','p-no-the-conductor','p-no-the-initiator','p-ov-augmentor-2050','p-ov-contributor-mk2','p-ov-inverter-mk2','p-ov-io-buffer-2050','p-ov-io-cache-3050','p-ov-io-exhaust-e1','p-ov-io-gen-mk1','p-ov-io-hotshot-1050','p-ov-io-hub-mk2','p-ov-io-pivot-h2','p-ov-io-spark-mk1','p-ov-io-surge-e2','p-ov-magnetite-m1','p-ov-mg-io-charge','p-ov-mg-io-core','p-ov-mg-io-overkill','p-ov-mg-overcharger','p-ov-mg-reformer','p-ov-mg-upgrade-core','p-ov-modulator-t3','p-ov-phase-drive-mk3','p-ov-staged-burst-e3','p-ov-the-arbiter','p-ov-the-eternal','p-ov-the-mill','p-ov-the-tributor','p-ov-twin-probe-e2','p-predator-mk1','p-replicator-mk1','p-sh-em-tr4','p-sh-hypershift','p-sh-refractor','p-sh-shard-spear','p-sos','p-spare-fuse-rack','p-st-blast-converter','p-st-crank-lattice','p-st-drivetrain-f1','p-st-ignition-canister','p-st-stf-proto-field','p-st-the-clutch','p-symbiote-9000'];
$parts$;

-- Finished, complete, live games without AI turns or concessions. "own" is the viewer's seat.
create or replace function private.flight_graph_games(p_size integer)
returns table(saved uuid,game uuid,n integer,log jsonb,through_turn integer,scores jsonb,own integer,measured boolean)
language sql stable security definer set search_path='' as $games$
  select q.saved,q.game,q.n,q.log,s.through_turn,k.turns,
    (select (p.start_order+q.first_seat)%q.n from public.game_participants p
      where p.game_id=q.saved and p.profile_id=(select auth.uid()) limit 1),
    exists(select from private.table_statistics_events e where e.game_id=q.game and e.source like 'effect:%')
  from private.flight_sample(p_size,'global') q
  join private.table_statistics_games s on s.game_id=q.game and s.first_seat=q.first_seat
    and s.seat_count=q.n and s.origin='live' and s.complete
  left join private.flight_score_ledgers k on k.game_id=q.game
  where coalesce(k.concessions,q.log->'concessions','[]')='[]'
    and not exists(select from private.table_statistics_turns t where t.game_id=q.game and t.ai_mask<>0);
$games$;

-- When a bought card first paid off, by the third of the game it was bought in.
-- Values, activated or played cards: purchases, games, then (followed, paid off) for
-- flights one to three, unused at game end, removed unused, cards drawn, drawn cards played.
-- Values, passive parts: purchases, games, flights, successes, matched flights, matched
-- successes, comparable success rate, net prestige difference, games with matches.
create or replace function private.flight_payoff(p_size integer)
returns jsonb language sql stable security definer set search_path='' set jit=off as $payoff$
with games as materialized (select * from private.flight_graph_games(p_size)),
ev as materialized (
  select e.* from private.table_statistics_events e join games g on g.game=e.game_id where not e.ai and e.seat>=0
), flights as materialized (
  select g.game,(m->>'turn')::int t,(c->>'seat')::int seat,m->>'outcome'='success' as won,
    coalesce((m->>'contest')::boolean,false) contest,jsonb_array_length(m->'crew') party,
    case when (c->>'seat')::int<>(m->>'leader')::int then 'helper' when jsonb_array_length(m->'crew')=1 then 'solo' else 'allied' end as role,
    least(2,3*((m->>'turn')::int-1)/g.through_turn) stage,
    (c->>'prestige')::numeric-coalesce((g.scores->((m->>'turn')::int-1)->'losses'->>(c->>'seat'))::numeric,
      case when g.scores is not null then 0 end) as net
  from games g cross join lateral jsonb_array_elements(g.log->'missions') m cross join lateral jsonb_array_elements(m->'crew') c
  where m->>'outcome' in ('success','fail')
), buys as materialized (
  select distinct on (e.game_id,e.seat,e.card_id) e.game_id game,e.seat,e.card_id card,e.turn_no t,e.event_index ix,
    least(2,3*(e.turn_no-1)/g.through_turn) stage,g.own=e.seat as mine,g.measured,
    e.card_id like 'p-%' and e.card_id<>all(private.flight_activated_parts()) as passive,gone.t as gone_t,gone.ix as gone_ix
  from ev e join games g on g.game=e.game_id
  left join lateral (select x.turn_no t,x.event_index ix from ev x where x.game_id=e.game_id and x.seat=e.seat and x.card_id=e.card_id
    and x.event_index>e.event_index and (x.kind='replaced' or x.kind='discarded' and (x.source like 'owned:%' or x.source like 'transfer:to%'))
    order by x.event_index limit 1) gone on true
  where e.kind='bought' and e.source in ('row:crew','row:part') and e.turn_no>=1
    and not exists(select from ev x where x.game_id=e.game_id and x.seat=e.seat and x.card_id=e.card_id
      and x.event_index<e.event_index and x.kind in ('bought','gained'))
  order by e.game_id,e.seat,e.card_id,e.event_index
), benefits as materialized (
  select b.game,b.seat,b.card,min(e.turn_no) t from buys b join ev e on e.game_id=b.game and e.seat=b.seat and e.card_id=b.card
    and e.event_index>b.ix and (b.gone_ix is null or e.event_index<b.gone_ix)
  where not b.passive and (e.kind='played'
      or e.kind='decision' and e.source in ('effect:use','effect:actions','effect:draw','effect:drawPlayed','effect:savedAction')
      or e.kind='earn' and (e.source like 'part:%' or e.source in ('base:part','play')))
    and exists(select from flights f where f.game=b.game and f.seat=b.seat and f.t=e.turn_no)
  group by b.game,b.seat,b.card
), followed as materialized (
  select b.*,u.t as used,coalesce(d.flown,0)+case when u.t=b.t then 1 else 0 end as flown,
    case when u.t is not null then greatest(1,coalesce(d.waited,0)+case when u.t=b.t then 1 else 0 end) end as wait,x.drawn,x.played
  from buys b left join benefits u using(game,seat,card)
  left join lateral (select count(*) flown,count(*) filter(where f.t<=u.t) waited from flights f
    where f.game=b.game and f.seat=b.seat and f.t>b.t and (b.gone_t is null or f.t<=b.gone_t)) d on true
  left join lateral (select case when b.measured then coalesce(sum(e.amount) filter(where e.source='effect:draw'),0) end drawn,
      case when b.measured then coalesce(sum(e.amount) filter(where e.source='effect:drawPlayed'),0) end played
    from ev e where e.game_id=b.game and e.seat=b.seat and e.card_id=b.card and e.event_index>b.ix
      and (b.gone_ix is null or e.event_index<b.gone_ix) and e.source in ('effect:draw','effect:drawPlayed')) x on true
  where not b.passive
), installed as materialized (
  select b.game,b.seat,b.card,b.stage,b.mine,f.t,f.won,f.net,f.role,f.party,f.stage as flown_stage from buys b
  join flights f on f.game=b.game and f.seat=b.seat and f.t>b.t and (b.gone_t is null or f.t<b.gone_t) and not f.contest
  where b.passive
), compared as materialized (
  select i.*,peer.rate,peer.net as peer_net from installed i left join lateral (
    select avg(f.won::int) rate,avg(f.net) net from flights f
    where f.game=i.game and f.role=i.role and f.party=i.party and f.stage=i.flown_stage and not f.contest and not(f.t=i.t and f.seat=i.seat)
      and not exists(select from installed same where same.game=f.game and same.seat=f.seat and same.t=f.t and same.card=i.card)
  ) peer on true
), scopes(scope) as (values ('global'),('yours')), rows(scope,card,stage,passive,vals) as (
  select s.scope,f.card,f.stage,false,jsonb_build_array(count(*),count(distinct f.game),
    count(*) filter(where flown>=1),count(*) filter(where flown>=1 and wait<=1),
    count(*) filter(where flown>=2),count(*) filter(where flown>=2 and wait<=2),
    count(*) filter(where flown>=3),count(*) filter(where flown>=3 and wait<=3),
    count(*) filter(where used is null and gone_ix is null),count(*) filter(where used is null and gone_ix is not null),sum(drawn),sum(played))
  from scopes s join followed f on s.scope='global' or f.mine group by s.scope,f.card,f.stage
  union all select s.scope,b.card,b.stage,true,jsonb_build_array(count(*),count(distinct b.game),coalesce(sum(c.flights),0),coalesce(sum(c.hits),0),
    coalesce(sum(c.matched),0),coalesce(sum(c.matched_hits),0),sum(c.peer_hits)/nullif(sum(c.matched),0),
    sum(c.net)/nullif(sum(c.net_flights),0),count(distinct b.game) filter(where c.matched>0))
  from scopes s join buys b on b.passive and (s.scope='global' or b.mine)
  left join lateral (select count(*) flights,count(*) filter(where won) hits,count(rate) matched,count(*) filter(where won and rate is not null) matched_hits,
      sum(rate) peer_hits,sum(c.net-peer_net) net,count(c.net-peer_net) net_flights
    from compared c where c.game=b.game and c.seat=b.seat and c.card=b.card) c on true
  group by s.scope,b.card,b.stage
)
select jsonb_build_object('games',(select count(*) from games),'measured',(select count(*) from games where measured),
  'rows',coalesce((select jsonb_agg(jsonb_build_object('scope',scope,'card',card,'stage',stage,'passive',passive,'values',vals) order by scope,card,stage) from rows),'[]'::jsonb));
$payoff$;

-- Every set of two to four crew, ship parts and advanced actions that was active together
-- on a flight, compared with the same set without one card. Table sizes stay separate so
-- that shared code can weight only sizes with both groups.
create or replace function private.flight_combo_steps(p_size integer,p_stage integer)
returns jsonb language sql stable security definer set search_path='' set jit=off as $combos$
with games as materialized (select * from private.flight_graph_games(p_size)),
params as (select case when p_stage between 0 and 2 then p_stage else 1 end as stage),
ev as materialized (
  select e.game_id game,e.seat,e.turn_no t,e.event_index ix,e.kind,e.card_id card,e.amount,e.source
  from private.table_statistics_events e join games g on g.game=e.game_id where not e.ai and e.seat>=0
), moves as materialized (
  select game,seat,card,t,case when kind='bought' then 1 when kind='gained' then amount else -amount end as change from ev
  where card like 'p-%' and (kind in ('bought','gained','replaced') or kind='discarded' and (source like 'owned:%' or source like 'transfer:to%'))
), flown as materialized (
  select distinct g.game,g.n,(m->>'turn')::int t,m->>'mission' contract,m->>'outcome'='success' won,(c->>'seat')::int seat,(c->>'seat')::int=g.own mine
  from games g cross join params p cross join lateral jsonb_array_elements(g.log->'missions') m cross join lateral jsonb_array_elements(m->'crew') c
  where m->>'outcome' in ('success','fail') and not coalesce((m->>'contest')::boolean,false)
    and least(2,3*((m->>'turn')::int-1)/g.through_turn)=p.stage
), points as materialized (
  select g.game,g.n,(p.start_order+l.first_seat)%g.n seat,p.is_winner won,(p.start_order+l.first_seat)%g.n=g.own mine,
    g.through_turn*(2*x.stage+1)/6 as cutoff
  from games g cross join params x join public.online_game_logs l on l.game_id=g.saved join public.game_participants p on p.game_id=g.saved
), wanted as (
  select game,seat,t-1 as at from flown union select game,seat,cutoff from points
), holdings as materialized (
  select w.game,w.seat,w.at,array(
    select c.card_id from private.table_statistics_deck_cards c where c.game_id=w.game and c.seat=w.seat
      and c.turn_no=(select max(d.turn_no) from private.table_statistics_decks d where d.game_id=w.game and d.seat=w.seat and d.turn_no<=w.at)
      and (c.card_id like 'w-%' or c.card_id in ('reactorPlus','reactorX','thrusterPlus','thrusterX','shieldPlus','shieldX','damagePlus'))
    union select m.card from moves m where m.game=w.game and m.seat=w.seat and m.t<=w.at group by m.card having sum(m.change)>0) as owned
  from wanted w
), flights as materialized (
  select f.*,h.owned,array(
    select e.card from ev e where e.game=f.game and e.seat=f.seat and e.t=f.t and (
      e.kind='played' and (e.card like 'w-%' or e.card like 'p-%' or e.card in ('reactorPlus','reactorX','thrusterPlus','thrusterX','shieldPlus','shieldX','damagePlus'))
      or e.kind='decision' and e.source like 'effect:%' and (e.card like 'w-%' or e.card like 'p-%'))
    union select o.card from unnest(h.owned) o(card) where o.card like 'p-%' and o.card<>all(private.flight_activated_parts())) as active
  from flown f join holdings h on h.game=f.game and h.seat=f.seat and h.at=f.t-1
), finishes as materialized (
  select p.*,h.owned from points p join holdings h on h.game=p.game and h.seat=p.seat and h.at=p.cutoff
), sets as (
  select f.game,f.mine,array[a.c,b.c] as cards from flights f,unnest(f.active) a(c),unnest(f.active) b(c) where a.c<b.c
  union all select f.game,f.mine,array[a.c,b.c,c.c] from flights f,unnest(f.active) a(c),unnest(f.active) b(c),unnest(f.active) c(c) where a.c<b.c and b.c<c.c
  union all select f.game,f.mine,array[a.c,b.c,c.c,d.c] from flights f,unnest(f.active) a(c),unnest(f.active) b(c),unnest(f.active) c(c),unnest(f.active) d(c)
    where a.c<b.c and b.c<c.c and c.c<d.c
), counted as (
  select cards,count(distinct game) games,count(*) flights,count(*) filter(where mine) own_flights,count(distinct game) filter(where mine) own_games from sets group by cards
), ranked as (
  select *,row_number() over(partition by cardinality(cards) order by games desc,flights desc,cards) as pos,
    row_number() over(partition by cardinality(cards) order by own_games desc,own_flights desc,cards) as own_pos from counted
), combos as materialized (
  select cards,games,flights,own_games,own_flights from ranked where pos<=12 or own_pos<=6 and own_flights>0
), steps as materialized (
  select c.cards,x.card,array_remove(c.cards,x.card) as base from combos c cross join lateral unnest(c.cards) x(card)
), bases(basis) as (values ('owned'),('active')), scopes(scope) as (values ('global'),('yours')),
mission_groups as (
  select s.cards,s.card,b.basis,f.game,f.n,f.mine,f.won,s.card=any(v.held) as complete
  from steps s cross join bases b join flights f on true cross join lateral (select case b.basis when 'owned' then f.owned else f.active end held) v
  where v.held@>s.base
), finish_groups as (
  select s.cards,s.card,b.basis,p.game,p.n,p.mine,p.won,g.complete from steps s cross join bases b join finishes p on true
  cross join lateral (select case when b.basis='owned' then s.card=any(p.owned)
      else (select bool_or(f.active@>s.cards) from flights f where f.game=p.game and f.seat=p.seat) end complete,
    case when b.basis='owned' then p.owned@>s.base
      else exists(select from flights f where f.game=p.game and f.seat=p.seat and f.active@>s.base) end eligible) g
  where g.eligible
), rows as (
  select o.scope,cards,card,basis,n,
    jsonb_build_array(count(*) filter(where kind='m' and complete and won),count(*) filter(where kind='m' and complete),count(distinct game) filter(where kind='m' and complete),
      count(*) filter(where kind='m' and not complete and won),count(*) filter(where kind='m' and not complete),count(distinct game) filter(where kind='m' and not complete),
      count(*) filter(where kind='g' and complete and won),count(*) filter(where kind='g' and complete),count(distinct game) filter(where kind='g' and complete),
      count(*) filter(where kind='g' and not complete and won),count(*) filter(where kind='g' and not complete),count(distinct game) filter(where kind='g' and not complete)) vals
  from scopes o join (select 'm' kind,* from mission_groups union all select 'g',* from finish_groups) x on o.scope='global' or x.mine
  group by o.scope,cards,card,basis,n
)
select jsonb_build_object('games',(select count(*) from games),'stage',(select stage from params),
  'combos',coalesce((select jsonb_agg(jsonb_build_object('cards',cards,'games',games,'flights',flights,'ownGames',own_games,'ownFlights',own_flights) order by cardinality(cards),games desc,flights desc,cards) from combos),'[]'::jsonb),
  'passive',coalesce((select jsonb_agg(distinct u.card) from combos c cross join lateral unnest(c.cards) u(card)
    where u.card like 'p-%' and u.card<>all(private.flight_activated_parts())),'[]'::jsonb),
  'rows',coalesce((select jsonb_agg(jsonb_build_object('scope',scope,'cards',cards,'added',card,'basis',basis,'size',n,'values',vals)) from rows),'[]'::jsonb));
$combos$;

-- Match a recorded Table turn to its point on the saved score chart.
create or replace function private.flight_chart_turn(p_saved uuid,p_turn integer,p_through integer,p_scores jsonb)
returns integer language sql stable security definer set search_path='' as $chart$
  select (case when count(*) filter(where a.created_at=(p_scores->(p_turn-1)->>'at')::timestamptz)=1
    then min(a.num) filter(where a.created_at=(p_scores->(p_turn-1)->>'at')::timestamptz)
    when count(*)=p_through then p_turn end)::integer
  from (select r.created_at,row_number() over(order by r.round_index) num from public.game_rounds r
    where r.game_id=p_saved and coalesce(r.meta_type,'main')='main') a;
$chart$;

-- One of the viewer's own games: every seat's deck before each mission, what each player
-- added, why they stopped, and what the party was missing.
create or replace function private.my_deck_timeline(p_game uuid)
returns jsonb language sql stable security definer set search_path='' set jit=off as $timeline$
with g as materialized (
  select q.*,s.through_turn,k.turns as scores,
    exists(select from private.table_statistics_turns t where t.game_id=q.game and t.ai_mask<>0) as ai,
    exists(select from private.table_statistics_events e where e.game_id=q.game and (e.source like 'stop:%' or e.source like 'effect:%')) as measured
  from private.flight_sample(null,'tables',p_game) q
  join private.table_statistics_games s on s.game_id=q.game and s.first_seat=q.first_seat and s.seat_count=q.n and s.origin='live' and s.complete
  left join private.flight_score_ledgers k on k.game_id=q.game
  where p_game is not null limit 1
), seats as materialized (
  select (p.start_order+g.first_seat)%g.n seat,coalesce(nullif(p.display_name_snapshot,''),p.player_name_snapshot) name,p.is_winner won
  from g join public.game_participants p on p.game_id=g.saved
), ev as materialized (
  select e.* from g join private.table_statistics_events e on e.game_id=g.game where e.seat>=0
), missions as materialized (
  select (m->>'turn')::int t,m->>'mission' card,m->>'outcome' outcome,(m->>'leader')::int leader,coalesce((m->>'contest')::boolean,false) contest,
    array(select (c->>'seat')::int from jsonb_array_elements(m->'crew') c) crew,row_number() over(order by (m->>'turn')::int,pos) as pos
  from g cross join lateral jsonb_array_elements(g.log->'missions') with ordinality a(m,pos) where m->>'outcome' in ('success','fail')
), decks as (
  select m.pos,s.seat,jsonb_build_array(s.seat,sum(c.quantity),
    coalesce(sum(c.quantity) filter(where b.actions='none'),0),coalesce(sum(c.quantity) filter(where b.actions='one'),0),
    coalesce(sum(c.quantity) filter(where b.actions='two'),0),coalesce(sum(c.quantity) filter(where b.actions='variable'),0),
    coalesce(sum(c.quantity) filter(where b.draws='none'),0),coalesce(sum(c.quantity) filter(where b.draws='one'),0),
    coalesce(sum(c.quantity) filter(where b.draws='two'),0),coalesce(sum(c.quantity) filter(where b.draws='variable'),0),
    coalesce(sum(c.quantity) filter(where c.card_id like 'w-%' and b.id is null),0)) as vals
  from g cross join missions m cross join seats s join private.table_statistics_deck_cards c on c.game_id=g.game and c.seat=s.seat
    and c.turn_no=(select max(d.turn_no) from private.table_statistics_decks d where d.game_id=g.game and d.seat=s.seat and d.turn_no<m.t)
  left join private.flight_crew_bands() b on b.id=c.card_id group by m.pos,s.seat
)
select (select jsonb_build_object('gameId',g.saved,'size',g.n,'through',g.through_turn,'ai',g.ai,'measured',g.measured,'you',g.viewer_seat,
  'seats',(select jsonb_agg(jsonb_build_object('seat',seat,'name',name,'won',won) order by seat) from seats),
  'missions',coalesce((select jsonb_agg(jsonb_build_object('turn',m.t,'card',m.card,'name',g.log->'cards'->m.card->>'name','outcome',m.outcome,'leader',m.leader,'contest',m.contest,'crew',to_jsonb(m.crew),
    'chartTurn',private.flight_chart_turn(g.saved,m.t,g.through_turn,g.scores),
    'decks',(select jsonb_agg(d.vals order by d.seat) from decks d where d.pos=m.pos),
    'stops',coalesce((select jsonb_agg(jsonb_build_object('seat',e.seat,'reason',substr(e.source,6),'left',e.amount,'playable',h.amount) order by e.event_index)
      from ev e left join ev h on h.event_index=e.event_index+1 and h.seat=e.seat and h.source='stopHand:'||substr(e.source,6)
      where e.turn_no=m.t and e.card_id=m.card and e.source like 'stop:%'),'[]'::jsonb),
    'short',(select jsonb_agg(jsonb_build_array(substr(e.source,7),e.amount) order by e.event_index) from ev e
      where e.turn_no=m.t and e.card_id=m.card and e.source like 'short:%')) order by m.pos) from missions m),'[]'::jsonb),
  'changes',coalesce((select jsonb_agg(jsonb_build_object('turn',e.turn_no,'seat',e.seat,'card',e.card_id,'name',g.log->'cards'->e.card_id->>'name','kind',
      case when e.kind in ('replaced','discarded') then 'removed' when e.kind='gained' then 'gained' else 'bought' end) order by e.event_index)
    from ev e where e.turn_no>0 and (e.card_id like 'w-%' or e.card_id like 'p-%' or e.card_id in ('reactorPlus','reactorX','thrusterPlus','thrusterX','shieldPlus','shieldX','damagePlus'))
      and (e.kind in ('bought','gained','replaced') or e.kind='discarded' and (e.source like 'owned:%' or e.source like 'transfer:to%'))),'[]'::jsonb)) from g);
$timeline$;

-- The viewer's own turns behind one radar spoke, heatmap cell or contract. Never other
-- players' games: every branch starts from the viewer's own sample.
create or replace function private.my_graph_turns(p_size integer,p_key text,p_game uuid)
returns jsonb language sql stable security definer set search_path='' set jit=off as $turns$
with own as materialized (
  select q.*,k.turns as scores,s.through_turn,coalesce(sg.finished_at,sg.created_at) as played_at,
    coalesce(s.origin='live' and s.complete and coalesce(k.concessions,q.log->'concessions','[]')='[]'
      and not exists(select from private.table_statistics_turns t where t.game_id=q.game and t.ai_mask<>0),false) as detailed
  from private.flight_sample(p_size,'yours',p_game) q join public.games sg on sg.id=q.saved
  left join private.table_statistics_games s on s.game_id=q.game and s.first_seat=q.first_seat and s.seat_count=q.n
  left join private.flight_score_ledgers k on k.game_id=q.game
), flights as materialized (
  select o.game,(m->>'turn')::int t,m->>'mission' card,m->>'outcome' outcome,m->'crew' crew,jsonb_array_length(m->'crew') party,me.c as me,
    case when o.viewer_seat<>(m->>'leader')::int then 'Helper' when jsonb_array_length(m->'crew')=1 then 'Solo leader' else 'Allied leader' end as role
  from own o cross join lateral jsonb_array_elements(o.log->'missions') m
  cross join lateral (select c from jsonb_array_elements(m->'crew') c where (c->>'seat')::int=o.viewer_seat limit 1) me
  where m->>'outcome' in ('success','fail') and not coalesce((m->>'contest')::boolean,false)
), decided as materialized (
  select o.game,r.value as r,x.value as x from own o cross join lateral jsonb_array_elements(private.flight_decision_rows(p_size,'yours',o.saved)) r
  cross join lateral jsonb_array_elements(coalesce(r.value->'turns','[]'::jsonb)) x
  where o.detailed and (p_key like 'radar/%' or p_key like 'gap/%')
), copies as (
  select o.game,r.value as r from own o cross join lateral jsonb_array_elements(private.flight_decision_rows(p_size,'yours',o.saved)) r
  where o.detailed and p_key='radar/copies' and r.value->>'section'='upgradeCopies' and (r.value->>'n')::int>0 and r.value->>'name' like '%2+ copies'
), midpoints as (
  select o.game,o.through_turn/2 as t,p.is_winner won,sum(c.quantity) size,coalesce(sum(c.quantity) filter(where b.actions='two'),0) actions,
    coalesce(sum(c.quantity) filter(where b.draws='two'),0) draws
  from own o join public.game_participants p on p.game_id=o.saved and (p.start_order+o.first_seat)%o.n=o.viewer_seat
  join private.table_statistics_deck_cards c on c.game_id=o.game and c.seat=o.viewer_seat and c.turn_no=(select max(d.turn_no)
    from private.table_statistics_decks d where d.game_id=o.game and d.seat=o.viewer_seat and d.turn_no<=o.through_turn/2)
  left join private.flight_crew_bands() b on b.id=c.card_id
  where o.detailed and p_key like 'engine/game/%' group by o.game,o.through_turn,p.is_winner
), parties as (
  select f.game,f.t,f.card,f.outcome,f.party,count(distinct s.seat) seats,sum(c.quantity) size,
    coalesce(sum(c.quantity) filter(where b.actions='two'),0) actions,coalesce(sum(c.quantity) filter(where b.draws='two'),0) draws
  from own o join flights f using(game) cross join lateral (select (c->>'seat')::int seat from jsonb_array_elements(f.crew) c) s
  join private.table_statistics_deck_cards c on c.game_id=f.game and c.seat=s.seat and c.turn_no=(select max(d.turn_no)
    from private.table_statistics_decks d where d.game_id=f.game and d.seat=s.seat and d.turn_no<f.t)
  left join private.flight_crew_bands() b on b.id=c.card_id
  where o.detailed and p_key like 'engine/mission/%' group by f.game,f.t,f.card,f.outcome,f.party
), items(game,t,card,outcome,note,paid,lost) as (
  select distinct game,(x->>'turn')::int,x->>'card',null::text,x->>'note',null::numeric,null::numeric from decided
  where p_key='radar/hand' and r->>'section'='turnStops' and r->>'name'='Actions left, no playable hand card'
    or p_key='radar/actions' and r->>'section'='turnStops' and r->>'name'='Cards playable with one more action' and x->>'note' not like '%Unknown%'
    or p_key='radar/short' and r->>'section'='missionShortfalls' and r->>'name' like '%/ One unit'
    or p_key='radar/drawn' and r->>'section'='cardEffects' and x->>'note' like '%drawn%'
    or p_key='radar/refill' and r->>'section'='armoryRefills' and x->>'note' like 'You claimed it%'
    or p_key like 'gap/%' and r->>'section'='missionShortfalls' and r->>'name'=split_part(p_key,'/',2)||'-player party / One unit'
      and x->>'note'='One '||split_part(p_key,'/',3)||' short'
  union all select game,null,r->>'card',null,(r->>'name'),null,null from copies
  union all select game,null,null,case when won then 'success' else 'fail' end,
    actions||' of '||size||' cards were 2+ action crew · '||draws||' were 2+ draw crew at the midpoint',null,null from midpoints
    where size>0 and p_key='engine/game/'||private.flight_share_band(actions,size)||'/'||private.flight_share_band(draws,size)
  union all select game,t,card,outcome,party||case when party=1 then ' player · ' else ' players · ' end||size||' party cards',null,null from parties
    where size>0 and seats=party and p_key='engine/mission/'||private.flight_share_band(actions,size)||'/'||private.flight_share_band(draws,size)
  union all select f.game,f.t,f.card,f.outcome,f.role,(f.me->>'prestige')::numeric,
    case when o.scores is not null then coalesce((o.scores->(f.t-1)->'losses'->>o.viewer_seat::text)::numeric,0) end
    from flights f join own o using(game) where p_key='contract/'||f.card||'/'||f.role
)
select coalesce(jsonb_agg(jsonb_build_object('gameId',o.saved,'playedAt',o.played_at,'size',o.n,'turn',i.t,'card',i.card,'name',o.log->'cards'->i.card->>'name',
  'outcome',coalesce(i.outcome,(select f.outcome from flights f where f.game=i.game and f.t=i.t limit 1)),'note',i.note,'paid',i.paid,'lost',i.lost,
  'chartTurn',case when i.t is not null then private.flight_chart_turn(o.saved,i.t,o.through_turn,o.scores) end) order by o.played_at desc,o.saved,i.t desc,i.card),'[]'::jsonb)
from items i join own o using(game);
$turns$;

-- Extend two existing reports in place. The contract rows gain the counts and prestige
-- behind their averages. Armory rows gain their distinct games. A single-game request lists every matching turn, not eight.
do $patch$
declare
  report text:=pg_get_functiondef('private.flight_report(integer,text,uuid)'::regprocedure);
  decisions text:=pg_get_functiondef('private.flight_decision_rows(integer,text,uuid)'::regprocedure);
  old_net constant text:='count(*) filter(where outcome=''success'' and net is not null)::numeric/nullif(count(net),0)) from observed_flights';
  new_net constant text:='count(*) filter(where outcome=''success'' and net is not null)::numeric/nullif(count(net),0),count(*) filter(where outcome=''success'' and net is not null),'
    ||'count(distinct game) filter(where net is not null),avg(paid) filter(where net is not null),avg(paid-net)) from observed_flights';
  old_market constant text:='coalesce(sum(e.amount) filter(where e.kind=''gained''),0) free_takes';
  new_market constant text:=old_market||',count(distinct e.game_id) market_games';
  old_market_row constant text:='p.traders,p.traders::numeric/nullif(p.people,0)) from market_choices';
  new_market_row constant text:='p.traders,p.traders::numeric/nullif(p.people,0),coalesce(market_games,0)) from market_choices';
  old_limit constant text:='on true where r.pos<=8 group by';
begin
  if position(new_net in report)=0 then
    if position(old_net in report)=0 then raise exception 'The contract return aggregate has changed'; end if;
    if position(old_market in report)=0 or position(old_market_row in report)=0 then raise exception 'The Armory aggregate has changed'; end if;
    execute replace(replace(replace(report,old_net,new_net),old_market,new_market),old_market_row,new_market_row);
  end if;
  if position(old_limit in decisions)>0 then
    execute replace(decisions,old_limit,'on true where r.pos<=case when p_game is null then 8 else 200 end group by');
  elsif position('p_game is null then 8 else 200' in decisions)=0 then raise exception 'The recorded turn list has changed'; end if;
end;
$patch$;

create or replace function public.get_flight_payoff(p_size integer default null)
returns jsonb language sql stable security invoker set search_path='' return private.flight_payoff(p_size);
create or replace function public.get_flight_combo_steps(p_size integer default null,p_stage integer default 1)
returns jsonb language sql stable security invoker set search_path='' return private.flight_combo_steps(p_size,p_stage);
create or replace function public.get_my_deck_timeline(p_game uuid)
returns jsonb language sql stable security invoker set search_path='' return private.my_deck_timeline(p_game);
create or replace function public.get_my_graph_turns(p_size integer,p_key text,p_game uuid default null)
returns jsonb language sql stable security invoker set search_path='' return private.my_graph_turns(p_size,p_key,p_game);

revoke all on function private.flight_crew_bands(),private.flight_activated_parts(),private.flight_graph_games(integer),
  private.flight_chart_turn(uuid,integer,integer,jsonb),private.flight_payoff(integer),private.flight_combo_steps(integer,integer),
  private.my_deck_timeline(uuid),private.my_graph_turns(integer,text,uuid) from public,anon,authenticated,service_role;
revoke all on function public.get_flight_payoff(integer),public.get_flight_combo_steps(integer,integer),
  public.get_my_deck_timeline(uuid),public.get_my_graph_turns(integer,text,uuid) from public,anon,authenticated,service_role;
grant execute on function private.flight_payoff(integer),private.flight_combo_steps(integer,integer),
  private.my_deck_timeline(uuid),private.my_graph_turns(integer,text,uuid) to authenticated;
grant execute on function public.get_flight_payoff(integer),public.get_flight_combo_steps(integer,integer),
  public.get_my_deck_timeline(uuid),public.get_my_graph_turns(integer,text,uuid) to authenticated;
notify pgrst,'reload schema';
