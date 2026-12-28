-- Composition uses complete, uninterrupted human games with saved deck snapshots.
-- At midgame and finish each seat contributes once. At launch each mission
-- contributes once, using only snapshots captured before its turn.
create function private.flight_deck_metrics(p_size integer)
returns jsonb language sql stable security definer set search_path='' as $deck$
with
recent as materialized (
  select g.id,g.client_game_id as game,l.log,l.first_seat,roster.n
  from public.games g join public.online_game_logs l on l.game_id=g.id
  cross join lateral (select count(*)::int n from public.game_participants p where p.game_id=g.id) roster
  where g.status='finished' and roster.n between 2 and 5 and (p_size is null or p_size=roster.n)
    and exists(select 1 from public.game_participants p join public.profiles u on p.profile_id=u.id
      where p.game_id=g.id and u.id=(select auth.uid()) and u.deleted_at is null and not u.is_guest)
  order by coalesce(g.finished_at,g.created_at) desc,g.id limit 100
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
-- Classify the Table catalog by actions actually added to the action pool.
-- Includes selectable modes, charges, dice, copy effects and counting as a Reactor.
-- A new unmapped crew card remains unknown until its abilities are classified.
crew_classes as (
  select unnest(array['w-kurt-bilar','w-ha-kun','w-meg-gallak','w-sella-pelleon','w-col-dervok','w-b3-ar','w-strada-rysh','w-pip-harrow','w-b-ada-massa','w-b-b3-ar','w-b-dana-powalki','w-b-kary-powalk','w-b-lee-van-cribb','w-b-lila-al-bindar','w-b-meg-gallak','w-b-myla-dystra','w-b-sella-pelleon','w-fe-col-dervok','w-fe-strada-rysh','w-fe-zardon-the-enforcer','w-sh-rez-vondu','w-ov-domi','w-ov-ha-kun','w-ov-kurt-bilar','w-ov-miska-rose','w-bt-ark-tii','w-bt-detra-lar','w-bt-finneal-lee','w-st-hadria','w-st-klar','w-st-aponi','w-st-steward']) as id,'direct' as class
  union all select unnest(array['w-armitage','w-arbiter','w-b-bill-bendo','w-fe-karma-kesa','w-fe-metaxis','w-dm-vila-noir','w-in-omnitus','w-ov-armitage','w-ov-io-mk8','w-ov-pat-nungar','w-st-belan','w-st-naka','w-st-saghari','w-st-salatar']),'conditional'
  union all select unnest(array['w-crusse-parke','w-grinar-flok','w-jes-ofra','w-nella-van-daval','w-ryan-rogal','w-kary-powalk','w-lee-van-cribb','w-odalys-crane','w-sister-vane','w-juno-tack','w-b-redacted','w-b-at-0k','w-b-crusse-parke','w-b-kal-damar','w-b-moro-mada','w-b-nella-van-daval','w-b-ryan-rogal','w-b-ryle-al-wren','w-b-tantin-al-vale','w-b-zek-zarag','w-sh-baz','w-sh-jes-ofra','w-sh-lok-tekt','w-sh-sol-forst','w-dm-dr-umbrage','w-dm-haz3','w-dm-imdar-shade','w-dm-vanta-sae','w-in-an-d3rs','w-in-fortunatus','w-in-oparia','w-in-s4-ladcat','w-ov-anka-kramer','w-ov-dae-arum','w-ov-ft-1000','w-ov-grinar-flok','w-ov-io-l1-on','w-ov-io-mirage','w-ov-io-wraith-3000','w-ov-io-mg21','w-ov-ivan-guyril','w-ov-kin-tobor','w-ov-letyba','w-ov-lyntoba-ga','w-ov-oleg-ali','w-bt-gadra-ga','w-bt-kinta-lar','w-bt-kyas-iv','w-bt-linus-farno','w-bt-lynna-tragel','w-bt-taygar-tak','w-bt-the-warden','w-st-agamar','w-st-avari','w-st-dibla','w-st-estus-vii','w-st-ikaar','w-st-isabel','w-st-amper','w-st-cranio-i','w-st-morsov-iii','w-st-namari','w-st-nox-vi','w-st-pentha','w-st-prophet','w-st-remus-x','w-st-thegor','w-st-yarcon']),'none'
),
snapshots as materialized (
  select d.game_id as game,d.seat,d.turn_no as t,coalesce(sum(c.quantity),0) as size,
    coalesce(sum(c.quantity) filter(where c.card_id like 'w-%'),0) as crew,
    coalesce(sum(c.quantity) filter(where cl.class='direct'),0) as direct,
    coalesce(sum(c.quantity) filter(where cl.class='conditional'),0) as conditional,
    coalesce(sum(c.quantity) filter(where cl.class='none'),0) as no_actions,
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
),
flight_seats as materialized (
  select g.game,(m->>'turn')::int as turn_no,m->>'mission' as contract,m->>'outcome' as outcome,
    jsonb_array_length(m->'crew') as party,d.seat,d.size,d.crew,d.direct,d.conditional,d.no_actions,d.advanced,
    d.reactors,d.thrusters,d.shields,d.damage,d.misses,d.upgrades
  from games g cross join lateral jsonb_array_elements(g.log->'missions') m
  cross join lateral jsonb_array_elements(m->'crew') member
  join intervals d on d.game=g.game and d.seat=(member->>'seat')::int and d.t<(m->>'turn')::int
    and (d.until is null or d.until>=(m->>'turn')::int) and d.size>0
  where m->>'outcome' in ('success','fail') and not coalesce((m->>'contest')::boolean,false)
),
flight_decks as materialized (
  select game,turn_no,contract,outcome,party,case when party=1 then 'Solo' else party||'-player party' end as party_name,
    sum(size) size,sum(crew) crew,sum(direct) direct,sum(conditional) conditional,sum(no_actions) no_actions,sum(advanced) advanced,
    sum(reactors) reactors,sum(thrusters) thrusters,sum(shields) shields,sum(damage) damage,sum(misses) misses
  from flight_seats group by game,turn_no,contract,outcome,party having count(distinct seat)=party
),
observations as materialized (
  select p.game,'Game' as scope,'Midgame' as party_name,p.seat as observation,p.won,p.size,p.crew,p.direct,p.conditional,
    p.no_actions,p.advanced,p.reactors,p.thrusters,p.shields,p.damage,p.misses
  from player_decks p where checkpoint='Midgame'
  union all select f.game,'Mission',f.party_name,f.turn_no,f.outcome='success',f.size,f.crew,f.direct,f.conditional,f.no_actions,
    f.advanced,f.reactors,f.thrusters,f.shields,f.damage,f.misses from flight_decks f
),
features as materialized (
  select o.game,o.scope,o.party_name,o.observation,o.won,c.name,c.quantity,c.quantity::numeric/o.size as share
  from observations o cross join lateral (values ('All crew',crew),('Crew granting actions on play',direct),
    ('Conditional action crew',conditional),('Crew with no action grant',no_actions),
    ('All action-granting crew',direct+conditional),('All advanced actions',advanced),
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
    min(share) over peers<max(share) over peers as varies
  from (select * from features union all select * from player_upgrades union all select * from mission_upgrades) all_features
  window peers as (partition by game,scope,party_name,name)
),
associations as (
  select scope,party_name,name,count(*) as n,count(distinct game) as games,count(distinct game) filter(where varies) as varying_games,
    count(*) filter(where won) as successes,count(*) filter(where not won) as failures,
    count(*) filter(where quantity>0) as with_card,count(*) filter(where quantity=0) as without_card,
    avg(won::int) filter(where quantity>0) as rate_with,avg(won::int) filter(where quantity=0) as rate_without,
    avg(share) filter(where won) as share_won,avg(share) filter(where not won) as share_lost,avg(quantity) as mean_cards,
    corr(centered_share,centered_win) as correlation
  from measures group by scope,party_name,name
),
mixes as (
  select o.*,
    (case when crew=0 then '0%' when crew*5<size then 'under 20%' else '20%+' end)||' crew / '||
    (case when advanced=0 then '0%' when advanced*5<size then 'under 20%' else '20%+' end)||' advanced / '||
    (case when crew=0 then 'no crew' when direct+conditional+no_actions<crew then 'unclassified crew'
      when direct+conditional=0 then 'no action-granting crew' when 2*(direct+conditional)>=crew then 'at least half of crew grant actions'
      else 'under half of crew grant actions' end) as composition
  from observations o
),
profile_decks as (
  select p.checkpoint||' / '||p.outcome as label,p.size,p.crew,p.direct,p.conditional,p.no_actions,p.advanced from player_decks p
),
metrics(section,label,n,vals) as (
  select 'deckOutcomes',label,count(*),jsonb_build_array(avg(size),avg(crew),avg(crew::numeric/size),avg(advanced),avg(advanced::numeric/size),
    avg(direct),avg(direct::numeric/size),avg(conditional),avg(conditional::numeric/size),avg(no_actions),avg(no_actions::numeric/size),
    avg((direct+conditional)::numeric/nullif(crew,0)),avg(crew-direct-conditional-no_actions)) from profile_decks group by label
  union all select case when scope='Game' then 'winningMix' else 'missionMix' end,
    case when scope='Game' then composition else party_name||' / '||composition end,count(*),
    jsonb_build_array(count(*) filter(where won),count(*) filter(where not won),avg(won::int),avg(crew::numeric/size),
      avg(advanced::numeric/size),avg((direct+conditional)::numeric/size),avg(no_actions::numeric/size),count(distinct game))
    from mixes group by scope,party_name,composition
  union all select case scope when 'Game' then 'winningLinks' when 'Advanced' then 'advancedWins' else 'missionLinks' end,
    case when scope='Mission' then party_name||' / '||name else name end,n,jsonb_build_array(
      case when varying_games>=5 and successes>=5 and failures>=5 and (scope<>'Advanced' or least(with_card,without_card)>=5) then correlation end,
      share_won,share_lost,mean_cards,rate_with,rate_without,with_card,without_card,games,varying_games)
    from associations
  union all select 'missionOutcomes',party_name||' / '||case outcome when 'success' then 'Successful' else 'Failed' end,count(*),
    jsonb_build_array(avg(size),avg(crew),avg(crew/size),avg(advanced),avg(advanced/size),avg(direct/size),avg(conditional/size),
      avg(no_actions/size),avg(reactors/size),avg(thrusters/size),avg(shields/size),avg(damage/size),avg(misses/size),
      avg((direct+conditional)/nullif(crew,0)),count(distinct game)) from flight_decks group by party_name,outcome
)
select coalesce(jsonb_agg(jsonb_build_object('section',section,'name',label,'card',null,'cardName',null,'n',n,'values',vals)
  order by section,label),'[]') from metrics;
$deck$;
revoke all on function private.flight_deck_metrics(integer) from public,anon,authenticated,service_role;

create or replace function public.get_table_flight_statistics(p_size integer default null)
returns jsonb language sql stable security definer set search_path='' as $combined$
  with base as materialized (select private.flight_report(p_size) as report)
  select jsonb_set(report,'{rows}',(report->'rows') || private.flight_deck_metrics(p_size)) from base;
$combined$;
revoke all on function public.get_table_flight_statistics(integer) from public,anon,service_role;
grant execute on function public.get_table_flight_statistics(integer) to authenticated;

