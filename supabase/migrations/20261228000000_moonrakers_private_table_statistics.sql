-- Private Table observations, independent of whether a companion game exists.
-- A seat is the original Table coordinate. No names, account links, raw JSON,
-- device keys, private hands or draw order are stored in these tables.
create table private.table_statistics_games (
  origin text not null default 'live' check (origin in ('live','archived_replay')),
  game_id uuid primary key,
  version smallint not null check (version = 1),
  started_at timestamptz not null,
  finished_at timestamptz not null check (finished_at >= started_at),
  seat_count smallint not null check (seat_count between 2 and 5),
  first_seat smallint not null check (first_seat >= 0 and first_seat < seat_count),
  from_turn integer not null check (from_turn >= 0),
  through_turn integer not null check (through_turn between 1 and 1000 and through_turn >= from_turn),
  complete boolean not null check (not complete or from_turn = 0),
  opening_credits integer[] not null check (cardinality(opening_credits) = seat_count),
  report_digest bytea not null check (octet_length(report_digest) = 32)
);

-- To associate a private observation b with a registered seat if one exists:
--   join private.table_statistics_games s on s.game_id = b.game_id
--   left join public.games g on g.client_game_id = s.game_id
--   left join public.game_participants gp on gp.game_id = g.id and b.seat >= 0
--     and gp.start_order = (b.seat - s.first_seat + s.seat_count) % s.seat_count
-- A registration is optional. Stock, event reveals and automatic decisions
-- use seat -1 and have no participant.
create table private.table_statistics_turns (
  game_id uuid not null references private.table_statistics_games on delete cascade,
  turn_no integer not null check (turn_no between 1 and 1000),
  leader_seat smallint not null check (leader_seat between 0 and 4),
  ai_mask smallint not null check (ai_mask between 0 and 31),
  primary key (game_id, turn_no)
);

create table private.table_statistics_balances (
  game_id uuid not null,
  turn_no integer not null,
  seat smallint not null check (seat between 0 and 4),
  credits integer not null check (credits between 0 and 1000000),
  primary key (game_id, turn_no, seat),
  foreign key (game_id, turn_no) references private.table_statistics_turns on delete cascade
);

-- Each change point replaces that seat's full composition, even if empty.
-- For a turn T, take the latest snapshot at or before T, then its card rows.
create table private.table_statistics_decks (
  game_id uuid not null references private.table_statistics_games on delete cascade,
  seat smallint not null check (seat between 0 and 4),
  turn_no integer not null check (turn_no between 0 and 1000),
  primary key (game_id, seat, turn_no)
);

create table private.table_statistics_deck_cards (
  game_id uuid not null,
  seat smallint not null,
  turn_no integer not null,
  card_id text not null check (card_id ~ '^[A-Za-z0-9_.:-]{1,80}$'),
  quantity integer not null check (quantity between 1 and 1000000),
  primary key (game_id, seat, turn_no, card_id),
  foreign key (game_id, seat, turn_no) references private.table_statistics_decks on delete cascade
);

-- The ordinal preserves chronology across purchases, plays, event reveals,
-- decisions (including votes), completed objectives and credit movements.
-- Events can include a baseline and survive a truncated turn series.
create table private.table_statistics_events (
  game_id uuid not null references private.table_statistics_games on delete cascade,
  event_index integer not null check (event_index between 1 and 20000),
  turn_no integer not null check (turn_no between 0 and 1000),
  kind text not null check (kind in ('earn','spend','stock','bought','gained','replaced','discarded',
                                    'played','event','decision','objective')),
  seat smallint not null check (seat between -1 and 4 and
    case when kind in ('stock','event') then seat = -1
         when kind = 'decision' then true
         else seat >= 0 end),
  card_id text not null check (card_id ~ '^[A-Za-z0-9_.:-]{0,80}$'),
  amount integer not null check (amount between -1000000 and 1000000),
  source text not null check (source ~ '^[A-Za-z0-9_.:-]{1,80}$'),
  ai boolean not null,
  primary key (game_id, event_index)
);
create index table_statistics_events_turn_idx
  on private.table_statistics_events (game_id, turn_no, event_index);

-- One row per mission observation. The generated key identifies the one
-- chosen contract per attempt for related actions without duplicating terms
-- or requiring a completed turn. A partial report can end mid-negotiation.
create table private.table_statistics_missions (
  game_id uuid not null references private.table_statistics_games on delete cascade,
  mission_index integer not null check (mission_index between 1 and 20000),
  turn_no integer not null check (turn_no between 1 and 1000),
  attempt integer not null check (attempt between 1 and 20000),
  contract_id text not null check (contract_id ~ '^[A-Za-z0-9_.:-]{1,80}$'),
  leader_seat smallint not null check (leader_seat between 0 and 4),
  status text not null check (status in ('chosen','launch','ordered','contest','success','fail','withdraw','interrupted')),
  play_order integer[] not null check (
    case when status in ('launch','ordered','contest') then
      cardinality(play_order) between 1 and 5 and leader_seat = any(play_order)
    else cardinality(play_order) = 0 end),
  chosen_attempt integer generated always as (case when status = 'chosen' then attempt end) stored,
  primary key (game_id, mission_index),
  unique (game_id, chosen_attempt, turn_no)
);

-- Actor and helper can coincide, for example when a helper replies.
-- Use negotiation_index to order proposals and the final agreed split.
create table private.table_statistics_negotiations (
  game_id uuid not null,
  negotiation_index integer not null check (negotiation_index between 1 and 20000),
  turn_no integer not null,
  attempt integer not null,
  actor_seat smallint not null check (actor_seat between 0 and 4),
  helper_seat smallint not null check (helper_seat between 0 and 4),
  action text not null check (action in ('offer','propose','counter','accept','decline','withdraw',
                                         'pass','passTurn','agreed','retain','replace')),
  prestige integer not null check (prestige between 0 and 10000),
  credits integer not null check (credits between 0 and 10000),
  bonus integer not null check (bonus between 0 and 10000),
  dice integer not null check (dice between 0 and 10000),
  rep integer not null check (rep between 0 and 10000),
  proto integer not null check (proto between 0 and 10000),
  ai boolean not null,
  primary key (game_id, negotiation_index),
  foreign key (game_id, attempt, turn_no)
    references private.table_statistics_missions (game_id, chosen_attempt, turn_no) on delete cascade
);
create index table_statistics_negotiations_attempt_idx
  on private.table_statistics_negotiations (game_id, attempt, turn_no);

-- Keep rolls and adjustments distinct from settled, unblocked hazards.
create table private.table_statistics_hazards (
  game_id uuid not null,
  hazard_index integer not null check (hazard_index between 1 and 20000),
  turn_no integer not null,
  attempt integer not null,
  seat smallint not null check (seat between 0 and 4),
  stage text not null check (stage in ('roll','change','final','interrupted')),
  dice integer not null check (dice between 0 and 10000),
  hazards integer not null check (hazards between 0 and 10000),
  unblocked integer check (unblocked between 0 and 10000),
  ai boolean not null,
  check ((stage = 'final') = (unblocked is not null)),
  primary key (game_id, hazard_index),
  foreign key (game_id, attempt, turn_no)
    references private.table_statistics_missions (game_id, chosen_attempt, turn_no) on delete cascade
);
create index table_statistics_hazards_attempt_idx
  on private.table_statistics_hazards (game_id, attempt, turn_no);

alter table private.table_statistics_games enable row level security;
alter table private.table_statistics_turns enable row level security;
alter table private.table_statistics_balances enable row level security;
alter table private.table_statistics_decks enable row level security;
alter table private.table_statistics_deck_cards enable row level security;
alter table private.table_statistics_events enable row level security;
alter table private.table_statistics_missions enable row level security;
alter table private.table_statistics_negotiations enable row level security;
alter table private.table_statistics_hazards enable row level security;
revoke all on table private.table_statistics_games, private.table_statistics_turns,
  private.table_statistics_balances, private.table_statistics_decks,
  private.table_statistics_deck_cards, private.table_statistics_events,
  private.table_statistics_missions, private.table_statistics_negotiations, private.table_statistics_hazards
  from public, anon, authenticated, service_role;

-- PostgreSQL 15 introduced invoker-rights views. Older servers keep only the
-- underlying private event stream, never a view running with owner access.
do $views$
begin
  if current_setting('server_version_num')::integer >= 150000 then
    execute $view$create view private.table_statistics_played_cards with (security_invoker=true) as
      select * from private.table_statistics_events where kind = 'played'$view$;
    execute $view$create view private.table_statistics_supply with (security_invoker=true) as
      select * from private.table_statistics_events where kind in ('stock','bought','gained','replaced','discarded')$view$;
    execute $view$create view private.table_statistics_credit_flow with (security_invoker=true) as
      select * from private.table_statistics_events where kind in ('earn','spend')$view$;
    revoke all on table private.table_statistics_played_cards, private.table_statistics_supply,
      private.table_statistics_credit_flow from public, anon, authenticated, service_role;
  end if;
end;
$views$;

-- Reject quoted numbers, fractions, missing values and unsafe casts.
create function private.table_stat_integer(value jsonb, low_bound integer, high_bound integer)
returns integer language plpgsql immutable set search_path = ''
as $$
declare
  number_value integer;
begin
  if value is null or value::text !~ '^-?[0-9]{1,7}$' then
    raise exception 'Invalid statistics integer' using errcode = '22023';
  end if;
  number_value := value::text::integer;
  if number_value not between low_bound and high_bound then
    raise exception 'Statistics integer out of range' using errcode = '22023';
  end if;
  return number_value;
end;
$$;
revoke all on function private.table_stat_integer(jsonb, integer, integer)
  from public, anon, authenticated, service_role;

-- The service receives a canonical report from the Table. Its coverage and
-- events are immutable. A retry with different observations is a conflict.
create function public.record_table_statistics(
  p_game_id uuid, p_started timestamptz, p_finished timestamptz, p_first_seat integer, p_stats jsonb
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  fields constant text[] := array['v','from','through','seats','complete','opening','turns','events','decks',
                                  'missions','negotiations','hazards'];
  seats integer;
  start_turn integer;
  last_turn integer;
  baseline integer;
  full_report boolean;
  opening integer[];
  digest bytea;
  receipt jsonb := jsonb_build_object('recorded', true, 'gameId', p_game_id);
  row_data jsonb;
  previous_turn integer;
  turn_id integer;
  seat_no integer;
  kind_value text;
  amount_value integer;
  event_no integer := 0;
  snapshot_seen boolean[];
  mission_no integer := 0;
  negotiation_no integer := 0;
  hazard_no integer := 0;
  attempt_no integer;
  active_attempt integer;
  contract_value text;
  leader_no integer;
  status_value text;
  seat_order integer[];
  launched boolean;
  ended boolean;
begin
  -- All allowed strings are ASCII tokens without whitespace. Ignore jsonb's
  -- formatting spaces when checking the compact wire size.
  if p_game_id is null or p_first_seat is null or p_started is null or p_finished is null
    or not isfinite(p_started) or not isfinite(p_finished) or p_finished < p_started
    or jsonb_typeof(p_stats) is distinct from 'object'
    or octet_length(replace(p_stats::text,' ','')) > 1048576
    or not (p_stats ?& fields) or (p_stats - fields) <> '{}'::jsonb
    or p_stats->'v' is distinct from '1'::jsonb
    or jsonb_typeof(p_stats->'complete') is distinct from 'boolean'
    or jsonb_typeof(p_stats->'opening') is distinct from 'array'
    or jsonb_typeof(p_stats->'turns') is distinct from 'array'
    or jsonb_typeof(p_stats->'events') is distinct from 'array'
    or jsonb_typeof(p_stats->'decks') is distinct from 'array'
    or jsonb_typeof(p_stats->'missions') is distinct from 'array'
    or jsonb_typeof(p_stats->'negotiations') is distinct from 'array'
    or jsonb_typeof(p_stats->'hazards') is distinct from 'array'
  then raise exception 'Invalid Table statistics header' using errcode = '22023'; end if;

  seats := private.table_stat_integer(p_stats->'seats',2,5);
  last_turn := private.table_stat_integer(p_stats->'through',1,1000);
  start_turn := private.table_stat_integer(p_stats->'from',0,last_turn);
  baseline := greatest(0,start_turn-1);
  full_report := (p_stats->>'complete')::boolean;
  if p_first_seat not between 0 and seats-1 or jsonb_array_length(p_stats->'opening') <> seats
    or jsonb_array_length(p_stats->'turns') > last_turn-baseline
    or jsonb_array_length(p_stats->'events') > 20000
    or jsonb_array_length(p_stats->'missions') > 20000
    or jsonb_array_length(p_stats->'negotiations') > 20000
    or jsonb_array_length(p_stats->'hazards') > 20000
    or jsonb_array_length(p_stats->'decks') > seats*(last_turn-baseline+1)
    or (full_report and (start_turn <> 0 or jsonb_array_length(p_stats->'turns') <> last_turn))
  then raise exception 'Invalid Table statistics coverage' using errcode = '22023'; end if;

  digest := sha256(convert_to(p_stats::text,'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended(p_game_id::text, 281200));
  if exists (select 1 from private.table_statistics_games g where g.game_id = p_game_id) then
    if exists (
      select 1 from private.table_statistics_games g
      where g.game_id = p_game_id and g.started_at = p_started and g.finished_at = p_finished
        and g.first_seat = p_first_seat and g.report_digest = digest
    ) then return receipt; end if;
    raise exception 'Conflicting Table statistics' using errcode = '23505';
  end if;

  opening := array(select private.table_stat_integer(credits,0,1000000)
                   from jsonb_array_elements(p_stats->'opening') with ordinality as a(credits,n) order by n);
  insert into private.table_statistics_games(game_id, version, started_at, finished_at,
    seat_count, first_seat, from_turn, through_turn, complete, opening_credits, report_digest)
  values (p_game_id,1,p_started,p_finished,seats,p_first_seat,start_turn,last_turn,full_report,opening,digest);

  -- One row per turn and one balance per seat. Strictly increasing indices
  -- plus the count check above guarantee full coverage for complete reports.
  previous_turn := baseline;
  for row_data in select value from jsonb_array_elements(p_stats->'turns') loop
    if jsonb_typeof(row_data) <> 'array' or jsonb_array_length(row_data) <> seats+3 then
      raise exception 'Invalid statistics turn' using errcode = '22023';
    end if;
    turn_id := private.table_stat_integer(row_data->0,previous_turn+1,last_turn);
    insert into private.table_statistics_turns(game_id,turn_no,leader_seat,ai_mask)
    values (p_game_id,turn_id,private.table_stat_integer(row_data->1,0,seats-1),
            private.table_stat_integer(row_data->2,0,(1 << seats)-1));
    insert into private.table_statistics_balances(game_id,turn_no,seat,credits)
    select p_game_id,turn_id,i,private.table_stat_integer(row_data->(i+3),0,1000000)
    from generate_series(0,seats-1) as s(i);
    previous_turn := turn_id;
  end loop;

  snapshot_seen := array_fill(false,array[seats]);
  previous_turn := baseline;
  for row_data in select value from jsonb_array_elements(p_stats->'decks') loop
    if jsonb_typeof(row_data) <> 'array' or jsonb_array_length(row_data) <> 3
      or jsonb_typeof(row_data->2) is distinct from 'object' then
      raise exception 'Invalid statistics deck' using errcode = '22023';
    end if;
    turn_id := private.table_stat_integer(row_data->0,previous_turn,last_turn);
    seat_no := private.table_stat_integer(row_data->1,0,seats-1);
    if turn_id = baseline then snapshot_seen[seat_no+1] := true; end if;
    insert into private.table_statistics_decks(game_id,seat,turn_no) values (p_game_id,seat_no,turn_id);
    insert into private.table_statistics_deck_cards(game_id,seat,turn_no,card_id,quantity)
    select p_game_id,seat_no,turn_id,k,private.table_stat_integer(v,1,1000000)
    from jsonb_each(row_data->2) as c(k,v);
    previous_turn := turn_id;
  end loop;
  if false = any(snapshot_seen) then
    raise exception 'Missing opening deck' using errcode = '22023';
  end if;

  previous_turn := baseline;
  for row_data in select value from jsonb_array_elements(p_stats->'events') loop
    if jsonb_typeof(row_data) <> 'array' or jsonb_array_length(row_data) <> 7
      or jsonb_typeof(row_data->1) is distinct from 'string'
      or jsonb_typeof(row_data->3) is distinct from 'string'
      or jsonb_typeof(row_data->5) is distinct from 'string'
      or jsonb_typeof(row_data->6) is distinct from 'boolean'
    then raise exception 'Invalid statistics event' using errcode = '22023'; end if;
    event_no := event_no + 1;
    turn_id := private.table_stat_integer(row_data->0,previous_turn,last_turn);
    kind_value := row_data->>1;
    seat_no := private.table_stat_integer(row_data->2,-1,seats-1);
    amount_value := private.table_stat_integer(row_data->4,-1000000,1000000);
    if (turn_id = baseline and kind_value <> 'stock')
      or (kind_value not in ('earn','spend','stock') and row_data->>3 = ''
          and not (kind_value = 'decision' and seat_no >= 0 and row_data->>5 ~ '^destination:[a-zA-Z0-9_-]{1,45}$'))
      or (kind_value in ('earn','played') and amount_value <= 0)
      or (kind_value = 'spend' and amount_value >= 0)
      or (kind_value in ('bought','decision') and amount_value < 0)
      or (kind_value in ('event','objective') and amount_value <> 1)
      or (kind_value in ('gained','replaced','discarded') and amount_value = 0)
    then raise exception 'Invalid statistics event semantics' using errcode = '22023'; end if;
    insert into private.table_statistics_events(game_id,event_index,turn_no,kind,seat,card_id,amount,source,ai)
    values (p_game_id,event_no,turn_id,kind_value,seat_no,row_data->>3,amount_value,row_data->>5,(row_data->>6)::boolean);
    previous_turn := turn_id;
  end loop;

  -- Attempts increment once per choice, even for multiple choices in a
  -- single turn. A partial report may start mid-mission with a reconstructed
  -- choice, so its first attempt or its launch history can be incomplete.
  previous_turn := baseline+1;
  for row_data in select value from jsonb_array_elements(p_stats->'missions') loop
    if jsonb_typeof(row_data) <> 'array' or jsonb_array_length(row_data) <> 6
      or jsonb_typeof(row_data->2) is distinct from 'string'
      or jsonb_typeof(row_data->4) is distinct from 'string'
      or jsonb_typeof(row_data->5) is distinct from 'array'
      or jsonb_array_length(row_data->5) > seats
    then raise exception 'Invalid statistics mission' using errcode = '22023'; end if;
    mission_no := mission_no + 1;
    turn_id := private.table_stat_integer(row_data->0,previous_turn,last_turn);
    attempt_no := private.table_stat_integer(row_data->1,1,20000);
    seat_no := private.table_stat_integer(row_data->3,0,seats-1);
    status_value := row_data->>4;
    seat_order := array(select private.table_stat_integer(v,0,seats-1)
                        from jsonb_array_elements(row_data->5) with ordinality as a(v,n) order by n);
    if status_value = 'chosen' then
      if (active_attempt is null and full_report and attempt_no <> 1)
         or (active_attempt is not null and attempt_no <> active_attempt+1)
      then raise exception 'Invalid mission attempt sequence' using errcode = '22023'; end if;
      active_attempt := attempt_no;
      contract_value := row_data->>2;
      leader_no := seat_no;
      launched := false;
      ended := false;
    elsif active_attempt is distinct from attempt_no or previous_turn <> turn_id
       or contract_value <> row_data->>2 or leader_no <> seat_no or ended then
      raise exception 'Mission status does not match active choice' using errcode = '22023';
    elsif status_value in ('launch','ordered','contest') then
      if launched or cardinality(seat_order) <> (select count(distinct s) from unnest(seat_order) s)
      then raise exception 'Invalid mission play order' using errcode = '22023'; end if;
      launched := true;
    else
      ended := true;
    end if;
    insert into private.table_statistics_missions(game_id,mission_index,turn_no,attempt,
      contract_id,leader_seat,status,play_order)
    values (p_game_id,mission_no,turn_id,attempt_no,contract_value,leader_no,status_value,seat_order);
    previous_turn := turn_id;
  end loop;

  previous_turn := baseline+1;
  active_attempt := 1;
  for row_data in select value from jsonb_array_elements(p_stats->'negotiations') loop
    if jsonb_typeof(row_data) <> 'array' or jsonb_array_length(row_data) <> 12
      or jsonb_typeof(row_data->4) is distinct from 'string'
      or jsonb_typeof(row_data->11) is distinct from 'boolean'
    then raise exception 'Invalid statistics negotiation' using errcode = '22023'; end if;
    negotiation_no := negotiation_no + 1;
    turn_id := private.table_stat_integer(row_data->0,previous_turn,last_turn);
    attempt_no := private.table_stat_integer(row_data->1,active_attempt,20000);
    insert into private.table_statistics_negotiations(game_id,negotiation_index,turn_no,attempt,
      actor_seat,helper_seat,action,prestige,credits,bonus,dice,rep,proto,ai)
    values (p_game_id,negotiation_no,turn_id,attempt_no,private.table_stat_integer(row_data->2,0,seats-1),
            private.table_stat_integer(row_data->3,0,seats-1),row_data->>4,
            private.table_stat_integer(row_data->5,0,10000),private.table_stat_integer(row_data->6,0,10000),
            private.table_stat_integer(row_data->7,0,10000),private.table_stat_integer(row_data->8,0,10000),
            private.table_stat_integer(row_data->9,0,10000),private.table_stat_integer(row_data->10,0,10000),
            (row_data->>11)::boolean);
    previous_turn := turn_id;
    active_attempt := attempt_no;
  end loop;

  previous_turn := baseline+1;
  active_attempt := 1;
  for row_data in select value from jsonb_array_elements(p_stats->'hazards') loop
    if jsonb_typeof(row_data) <> 'array' or jsonb_array_length(row_data) <> 8
      or jsonb_typeof(row_data->3) is distinct from 'string'
      or jsonb_typeof(row_data->7) is distinct from 'boolean'
    then raise exception 'Invalid statistics hazards' using errcode = '22023'; end if;
    hazard_no := hazard_no + 1;
    turn_id := private.table_stat_integer(row_data->0,previous_turn,last_turn);
    attempt_no := private.table_stat_integer(row_data->1,active_attempt,20000);
    insert into private.table_statistics_hazards(game_id,hazard_index,turn_no,attempt,seat,stage,dice,hazards,unblocked,ai)
    values (p_game_id,hazard_no,turn_id,attempt_no,private.table_stat_integer(row_data->2,0,seats-1),
            row_data->>3,private.table_stat_integer(row_data->4,0,10000),private.table_stat_integer(row_data->5,0,10000),
            case when row_data->6 <> 'null'::jsonb then private.table_stat_integer(row_data->6,0,10000) end,
            (row_data->>7)::boolean);
    previous_turn := turn_id;
    active_attempt := attempt_no;
  end loop;
  return receipt;
end;
$$;

revoke all on function public.record_table_statistics(uuid,timestamptz,timestamptz,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.record_table_statistics(uuid,timestamptz,timestamptz,integer,jsonb)
  to service_role;
