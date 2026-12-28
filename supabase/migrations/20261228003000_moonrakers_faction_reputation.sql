-- The Table records proven reputation changes as private decision events.
-- Keep existing statistics and their digests immutable. Only archives with
-- independently verified replay frames may receive supplemental rows.
create function private.table_reputation_source_valid(token text)
returns boolean language sql immutable strict set search_path = ''
as $$
  select length(token) between 1 and 80 and (
    token ~ '^repSpend:(swapContract|swapArmory|credit|action|card|objective|trash|reduce|bonus|prestige|block|trade|crew|part)(:[A-Za-z0-9_.-]+)*$'
    or token ~ '^repGain:(trade|choice|(ally|reward|crew|part):[A-Za-z0-9_.-]+)$'
    or token ~ '^repLoss:failure:[A-Za-z0-9_.-]+$'
  );
$$;
revoke all on function private.table_reputation_source_valid(text)
  from public, anon, authenticated, service_role;

create table private.table_statistics_reputation_archive (
  game_id uuid not null references private.table_statistics_games(game_id) on delete cascade,
  frame_index integer not null check (frame_index between 0 and 20000),
  change_index integer not null check (change_index between 1 and 20000),
  turn_no integer not null check (turn_no between 1 and 1000),
  seat smallint not null check (seat between 0 and 4),
  other_seat smallint not null check (other_seat between 0 and 4 and other_seat <> seat),
  faction text not null check (faction in ('henko','komek','magnomi','sorelia','ventus')),
  amount smallint not null check (amount between 1 and 5),
  source text not null check (private.table_reputation_source_valid(source)),
  ai boolean, -- Unknown controller in an older frame is different from a known human.
  primary key (game_id,frame_index,change_index)
);
alter table private.table_statistics_reputation_archive enable row level security;
revoke all on table private.table_statistics_reputation_archive
  from public, anon, authenticated, service_role;

create function private.check_table_reputation_archive()
returns trigger language plpgsql set search_path = ''
as $$
begin
  perform 1 from private.table_statistics_games g
    where g.game_id=new.game_id and g.origin='archived_replay'
      and new.turn_no between greatest(1,g.from_turn) and g.through_turn
      and new.seat < g.seat_count and new.other_seat < g.seat_count
    for share;
  if not found then
    raise exception 'Reputation change requires a matching archived replay, turn and seats'
      using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function private.check_table_reputation_archive()
  from public, anon, authenticated, service_role;
create trigger check_table_reputation_archive
  before insert or update on private.table_statistics_reputation_archive
  for each row execute function private.check_table_reputation_archive();

-- No default-definer view or client access. Event ordinals and frame ordinals
-- use separate coordinate systems. Order archive changes within a frame by
-- change_index. Keep full source tokens, including nested details such as
-- bonus:action:thruster. Only explicit receipts count as spending.
create view private.table_statistics_reputation with (security_invoker=true) as
with live as (
  select e.game_id,g.origin,e.turn_no,e.event_index,null::integer as frame_index,
    1 as change_index,subject[3]::integer as group_index,e.seat,subject[2]::smallint as other_seat,
    subject[1] as faction,e.amount,e.source,e.ai
  from private.table_statistics_events e
  join private.table_statistics_games g on g.game_id=e.game_id and g.origin='live'
  cross join lateral regexp_match(e.card_id,
    '^faction:(henko|komek|magnomi|sorelia|ventus):([0-4]):([1-9][0-9]{0,4})$') as parsed(subject)
  where e.kind='decision' and e.amount between 1 and 5
    and e.seat between 0 and g.seat_count-1 and subject[2]::integer < g.seat_count
    and e.seat <> subject[2]::integer and subject[3]::integer <= e.event_index
    and private.table_reputation_source_valid(e.source)
), observations as (
  select * from live
  union all
  select a.game_id,g.origin,a.turn_no,null::integer,a.frame_index,a.change_index,
    a.frame_index,a.seat,a.other_seat,a.faction,a.amount,a.source,a.ai
  from private.table_statistics_reputation_archive a
  join private.table_statistics_games g on g.game_id=a.game_id and g.origin='archived_replay'
), grouped as (
  select o.*,
    min(event_index) over payment as first_event,
    row_number() over (payment order by event_index,change_index) as part,
    sum(amount) over payment as total
  from observations o
  window payment as (partition by game_id,origin,turn_no,group_index,seat,source)
)
select game_id,origin,turn_no,event_index,frame_index,change_index,group_index,seat,other_seat,faction,
  case split_part(source,':',1)
    when 'repSpend' then 'spend' when 'repGain' then 'gain' when 'repLoss' then 'loss'
  end as category,
  amount,
  case when source like 'repGain:%' then amount else -amount end as signed_change,
  -- Sum this column to count a split purchase just once, or sum amount by faction.
  case when source like 'repSpend:%' and part=1 then total end as payment_total,
  source,split_part(source,':',2) as reason,
  substring(source from '^[^:]+:[^:]+:(.+)$') as detail,ai
from grouped
where origin='archived_replay' or first_event=group_index;

revoke all on table private.table_statistics_reputation
  from public, anon, authenticated, service_role;
