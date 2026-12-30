-- Run in a disposable database containing the companion migrations.
begin;
do $checks$
declare
  tagged uuid := '74657374-1234-8567-9abc-123456789abc';
  plain uuid := '74657374-1234-4567-9abc-123456789abc';
  relation regclass;
  field text;
  rejected text;
  expected text;
begin
  if not private.is_automated_table_game(tagged) or private.is_automated_table_game(plain)
    or private.is_automated_table_game('12345678-1234-8567-9abc-123456789abc')
    or private.is_automated_table_game(gen_random_uuid())
    then raise exception 'Test ID overlaps ordinary play'; end if;
  for relation,field,expected in values
    ('public.games'::regclass,'client_game_id','games_exclude_automation'),
    ('public.ai_crew_games'::regclass,'game_id','crew_exclude_automation'),
    ('private.flight_score_ledgers'::regclass,'game_id','ledgers_exclude_automation'),
    ('private.table_statistics_games'::regclass,'game_id','statistics_exclude_automation'),
    (to_regclass('private.online_review_turns'),'game_id','review_exclude_automation')
  loop
    continue when relation is null;
    if not exists(select from pg_constraint where conrelid=relation and conname=expected and convalidated)
      then raise exception 'Missing protection for %',relation; end if;
    if not exists (select from pg_constraint where conrelid=relation and conname=expected
        and pg_get_constraintdef(oid) like '%is_automated_table_game('||field||')%')
      then raise exception 'Wrong identifier protected on %',relation; end if;
  end loop;
  begin
    insert into private.flight_score_ledgers(game_id,turns,winner) values(tagged,'[]',0);
    raise exception 'Test score ledger accepted';
  exception when check_violation then
    get stacked diagnostics rejected = constraint_name;
    if rejected <> 'ledgers_exclude_automation' then raise; end if;
  end;
  insert into private.flight_score_ledgers(game_id,turns,winner) values(plain,'[]',0);
  if to_regclass('private.automated_review_archive') is not null then
    if has_table_privilege('authenticated','private.automated_review_archive','SELECT')
      or exists(select from private.online_review_turns where private.is_automated_table_game(game_id))
      then raise exception 'Automated turn exposed'; end if;
  end if;
end $checks$;
rollback;
