-- Direct and Assist Efficiency in the get_chart_dataset replay snapshot become
-- per contract and per assist, the game engine's definitions
-- (engine/gameEngine.ts getDirectEfficiency / getAssistEfficiency):
--
--   directEfficiency = direct prestige / contracts completed, 0 with no contracts
--   assistEfficiency = assist prestige received / assists, 0 with no assists
--
-- 20261204141330 divided both by turns. The app has read these values from
-- their components since the per-contract change and ignores the stored ones;
-- this makes the server's own values agree for anything that reads them
-- directly. contracts, assists, direct and received are already the running
-- totals the snapshot publishes, so only the divisors change. netPrestige and
-- supportBalance stay as they are: the app matches the server's definitions
-- of those on purpose.
--
-- Patched in place, the way 20261204141330 installed the replay: each
-- per-turn expression must appear exactly once in the installed function or
-- the migration stops before changing anything. An expression already in its
-- per-action form is left alone, so a re-run changes nothing.

do $migration$
declare
  definition text := pg_get_functiondef(
    'public.get_chart_dataset(text,uuid,uuid,uuid,uuid[],uuid,text,text,text,uuid)'::regprocedure
  );
  -- {per-turn expression, per-action replacement}
  expressions text[][] := array[
    array[
      $f$'assistEfficiency', coalesce(received / nullif(turns, 0), 0)$f$,
      $f$'assistEfficiency', coalesce(received / nullif(assists, 0), 0)$f$
    ],
    array[
      $f$'directEfficiency', coalesce(direct / nullif(turns, 0), 0)$f$,
      $f$'directEfficiency', coalesce(direct / nullif(contracts, 0), 0)$f$
    ]
  ];
  old_count int;
  new_count int;
  changed boolean := false;
begin
  for i in 1..array_length(expressions, 1) loop
    old_count := (length(definition) - length(replace(definition, expressions[i][1], '')))
      / length(expressions[i][1]);
    new_count := (length(definition) - length(replace(definition, expressions[i][2], '')))
      / length(expressions[i][2]);

    if old_count = 0 and new_count = 1 then
      continue;
    end if;

    if old_count <> 1 or new_count <> 0 then
      raise exception 'get_chart_dataset replay efficiency expression % did not match the installed function (per turn: %, per action: %)',
        i, old_count, new_count;
    end if;

    definition := replace(definition, expressions[i][1], expressions[i][2]);
    changed := true;
  end loop;

  if changed then
    execute definition;
  end if;
end
$migration$;
