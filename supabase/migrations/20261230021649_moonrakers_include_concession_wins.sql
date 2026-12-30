-- Patch the current bodies in place, retaining the service-only registration
-- path, ownership checks, grants, scopes, and independently deployed reports.
-- Abort on definition drift instead of applying a subset of the changes.
do $migration$
declare
  fn regprocedure;
  src text;
  old_text text;
  new_text text;
  report record;
begin
  fn := 'private.persist_table_game(jsonb,uuid[],jsonb,uuid)'::regprocedure;
  src := replace(pg_get_functiondef(fn),chr(13),'');
  for old_text,new_text in values
    ($old$or p_result->>'endReason' is not null$old$,
     $new$or (p_result->>'endReason' is not null and (
      p_result->>'endReason' <> 'last_standing' or p_result->>'rounds' is not null
      or (select count(*) from jsonb_array_elements(concessions) c where c->>'mode' = 'out') <> seat_count-1
    ))$new$),
    ($old$game_ending text := 'played_out';$old$,
     $new$game_ending text := coalesce(p_result->>'endReason','played_out');$new$),
    -- A setup concession has a single interrupted Table turn and no scored
    -- rounds. Keep the existing zero-total check and reject missing real turns.
    ($old$not has_replacement or exists ($old$,
     $new$(not has_replacement and game_ending <> 'last_standing') or exists ($new$),
    ($old$from jsonb_array_elements(p_result->'turns') as t(r)
          where not exists ($old$,
     $new$from jsonb_array_elements(p_result->'turns') as t(r)
          where not (game_ending = 'last_standing' and jsonb_array_length(p_result->'turns') = 1
            and r @> '{"interrupted":true,"prestige":0,"losses":{},"objectives":{}}'
            and coalesce(r->>'action','') in ('base','fail'))
          and not exists ($new$)
  loop
    if position(old_text in src) = 0 then raise exception 'Unexpected registration definition: %',old_text; end if;
    src := replace(src,old_text,new_text);
  end loop;
  execute src;

  -- A full Nomad report starts with this exact non-player coverage marker.
  -- Without it even valid games are rejected and remain in the retry queue.
  fn := 'public.record_table_statistics(uuid,timestamptz,timestamptz,integer,jsonb)'::regprocedure;
  src := replace(pg_get_functiondef(fn),chr(13),'');
  old_text := $old$if (turn_id = baseline and kind_value <> 'stock')$old$;
  new_text := $new$if row_data->>5 = 'sorelia:coverage' then
      if start_turn <> 0 or event_no <> 1 or row_data <> '[0,"decision",-1,"",1,"sorelia:coverage",false]'::jsonb then
        raise exception 'Invalid Sorelia coverage marker' using errcode = '22023';
      end if;
    elsif (turn_id = baseline and kind_value <> 'stock')$new$;
  if position(old_text in src) = 0 then raise exception 'Unexpected statistics validator'; end if;
  execute replace(src,old_text,new_text);

  -- A human who leaves has no successor. Only AI handoffs make observations
  -- ambiguous. Retain the separate live, completeness and AI-turn checks.
  for report in select * from (values
    ('private.flight_deck_metrics(integer,text,uuid)','g',''),
    ('private.flight_decision_rows(integer,text,uuid)','q',''),
    ('private.my_flight_radar_game(integer,text)','q','::jsonb'),
    ('private.flight_graph_games(integer)','q',''),
    ('private.my_graph_turns(integer,text,uuid)','q','')
  ) as reports(signature,alias_name,cast_suffix)
  loop
    fn := report.signature::regprocedure;
    src := replace(pg_get_functiondef(fn),chr(13),'');
    old_text := format($old$coalesce(k.concessions,%s.log->'concessions','[]'%s)='[]'%s$old$,
                       report.alias_name,report.cast_suffix,report.cast_suffix);
    new_text := format($new$not (coalesce(k.concessions,%s.log->'concessions','[]') @> '[{"mode":"ai"}]'::jsonb)$new$,
                       report.alias_name);
    if position(old_text in src) = 0 then raise exception 'Unexpected report definition: %',fn; end if;
    execute replace(src,old_text,new_text);
  end loop;

  -- A final departure has no subsequent turn. Keep settled actions made on
  -- that turn, including purchases, but never count an interrupted contract.
  fn := 'private.flight_report(integer,text,uuid)'::regprocedure;
  src := replace(pg_get_functiondef(fn),chr(13),'');
  old_text := $old$from games g cross join lateral jsonb_array_elements(g.concessions) c group by 1,2$old$;
  new_text := $new$from games g cross join lateral jsonb_array_elements(g.concessions) c
  where (c->>'mode' = 'out' and (c->>'turn')::int = coalesce(jsonb_array_length(g.scores),g.through_turn)) is not true
  group by 1,2$new$;
  if position(old_text in src) = 0 then raise exception 'Unexpected flight departure check'; end if;
  src := replace(src,old_text,new_text);
  old_text := $old$and g.scores is null and g.concessions='[]'$old$;
  new_text := $new$and g.scores is null and not (g.concessions @> '[{"mode":"ai"}]'::jsonb)$new$;
  if position(old_text in src) = 0 then raise exception 'Unexpected legacy score check'; end if;
  execute replace(src,old_text,new_text);

  fn := 'public.get_my_card_turn_examples(integer,boolean,uuid,integer)'::regprocedure;
  src := replace(pg_get_functiondef(fn),chr(13),'');
  old_text := $old$and (c->>'turn')::int <= e.turn_no$old$;
  new_text := $new$and (c->>'turn')::int <= e.turn_no
        and (c->>'mode' = 'out' and e.turn_no = g.through_turn) is not true$new$;
  if position(old_text in src) = 0 then raise exception 'Unexpected card departure check'; end if;
  execute replace(src,old_text,new_text);
end;
$migration$;
