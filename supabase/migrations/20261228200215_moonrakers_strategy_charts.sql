-- Extend the existing cohort aggregates in-place so the new charts share exactly
-- the recorded deck snapshots, crew classifications, and final mission gaps.
create or replace function private.flight_share_band(quantity numeric, deck_size numeric)
returns integer language sql immutable strict set search_path='' as $band$
  select case when quantity=0 then 0 when quantity*10<=deck_size then 1
    when quantity*5<=deck_size then 2 else 3 end;
$band$;
revoke all on function private.flight_share_band(numeric,numeric) from public,anon,authenticated,service_role;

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
-- Pair the two shares on the same pre-outcome deck before binning.
engine_bins as (
  select scope,game,won,private.flight_share_band(two_plus,size) as actions,
    private.flight_share_band(draw_two,size) as draws from observations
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
  union all select case when scope='Game' then 'strategyEngineGame' else 'strategyEngineMission' end,
    actions||'/'||draws,count(*),jsonb_build_array(actions,draws,count(*) filter(where won),count(distinct game))
    from engine_bins group by scope,actions,draws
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
    case when count(*)=1 and sum(gap)=1 then min(key) end as single_resource,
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
), tracked_markets as (
  select distinct game_id from ev where source in ('row:crew','row:part')
), paid as materialized (
  select g.game,e.card_id,least(2,3*(e.turn_no-1)/g.through_turn) as stage
  from games g join ev e on e.game_id=g.game join seats s on s.game=g.game and s.seat=e.seat
  where e.kind='bought' and e.source in ('row:crew','row:part') and e.turn_no between 1 and g.through_turn
), stage_games as (
  select g.game,least(2,3*(t.turn_no-1)/g.through_turn) as stage
  from games g join tracked_markets a on a.game_id=g.game
  join private.table_statistics_turns t on t.game_id=g.game and t.turn_no between 1 and g.through_turn
  where p_scope<>'yours' or t.leader_seat=g.viewer_seat
  union select game,stage from paid
), metrics(section,label,card,related,n,vals) as (
  select * from stop_report union all select * from short_report union all select * from effect_report
  union all select * from market_report union all select * from copy_report
  union all select 'strategyStageCoverage',stage::text,null,null,count(*),jsonb_build_array(stage)
    from stage_games group by stage
  union all select 'strategyPaid',stage::text,card_id,null,count(*),jsonb_build_array(stage)
    from paid group by stage,card_id
  union all select 'strategyShortParty',party::text,null,null,total,jsonb_build_array(party,games) from short_totals
  union all select 'strategyShortContract',single_resource,card,null,count(*),jsonb_build_array(party)
    from misses where single_resource in ('damage','shield','reactor','thruster','crew') group by party,single_resource,card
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
