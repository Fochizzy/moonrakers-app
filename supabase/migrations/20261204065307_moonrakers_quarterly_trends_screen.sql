-- Quarter vs all-time trends screen.
--
-- One player's play in a calendar quarter (UTC, Q1 = Jan-Mar) next to the same
-- measures across all their finished games, plus every quarter they have
-- played as a trend line and their head-to-head finishes against each regular
-- opponent. The app turns the comparison into sentences; this only measures.
--
-- Finishing place follows the ELO result base: the recorded winner first, then
-- prestige, then end score. "Ahead of" an opponent means a better place in a
-- game you both played.
--
-- Prestige index is a player's prestige over the table's average in that
-- game, so 1.0 is an even share whatever the table size or game length.
--
-- Pace is games per week: for the quarter, over the weeks of it elapsed so far
-- (all 13 once it is over); all-time, over the weeks since their first game.
--
-- ELO comes from the elo_leaderboard rollup, so it matches the leaderboards:
-- all-time rating and rank, and the quarter's own rating and rank.

create or replace function public.get_quarterly_trends_screen(
  profile_id uuid default auth.uid(),
  focus_player_id uuid default null,
  quarter_key text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := profile_id;
  player uuid;
  player_name text;
  current_q text := to_char(now() at time zone 'UTC', 'YYYY-"Q"Q');
  q text;
  q_start timestamptz;
  q_end timestamptz;
  q_weeks numeric;
  rollup jsonb;
  windows jsonb;
  history jsonb;
  opponents jsonb;
  player_options jsonb;
  quarters jsonb;
  elo_all jsonb;
  elo_quarter jsonb;
begin
  if caller is null or caller <> (select auth.uid()) then
    raise exception 'profile_id must match the authenticated profile';
  end if;

  select p.id, coalesce(nullif(p.display_name, ''), p.player_name, 'Player')
  into player, player_name
  from public.profiles as p
  where p.deleted_at is null
    and p.id = coalesce(focus_player_id, caller)
  limit 1;

  if player is null then
    select p.id, coalesce(nullif(p.display_name, ''), p.player_name, 'Player')
    into player, player_name
    from public.profiles as p
    where p.deleted_at is null and p.id = caller;
  end if;

  q := case
    when quarter_key ~ '^[0-9]{4}-Q[1-4]$' then quarter_key
    else current_q
  end;
  q_start := make_timestamptz(left(q, 4)::int, (right(q, 1)::int - 1) * 3 + 1, 1, 0, 0, 0, 'UTC');
  q_end := q_start + interval '3 months';
  q_weeks := greatest(
    1::numeric,
    extract(epoch from (least(now(), q_end) - q_start))::numeric / 604800
  );

  -- Everyone with a finished game, for the player picker.
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'gamesPlayed', o.games)
           order by o.games desc, lower(o.name)), '[]'::jsonb)
  into player_options
  from (
    select p.id, coalesce(nullif(p.display_name, ''), p.player_name, 'Player') as name, count(*)::int as games
    from public.game_participants as gp
    join public.games as g on g.id = gp.game_id and g.status = 'finished'
    join public.profiles as p on p.id = gp.profile_id and p.deleted_at is null
    group by p.id, name
  ) as o;

  if player is null then
    return jsonb_build_object(
      'generatedAt', now(), 'playerId', null, 'playerName', null,
      'quarterKey', q, 'quarterLabel', concat('Q', right(q, 1), ' ', left(q, 4)),
      'isCurrentQuarter', q = current_q, 'playerOptions', player_options,
      'availableQuarters', '[]'::jsonb, 'windows', '{}'::jsonb,
      'history', '[]'::jsonb, 'opponents', '[]'::jsonb, 'elo', '{}'::jsonb);
  end if;

  -- Per-game rows for every scored player in every finished game.
  with field as (
    select
      gp.game_id,
      gp.profile_id as pid,
      coalesce(g.finished_at, g.created_at) as played_at,
      coalesce(gp.total_prestige, 0)::numeric as prestige,
      coalesce(gp.score, 0)::numeric as score,
      coalesce(gp.contracts, 0)::numeric as contracts,
      coalesce(gp.failures, 0)::numeric as failures,
      coalesce(gp.assists, 0)::numeric as assists,
      coalesce(gp.assist_prestige_received, 0)::numeric as assist_received,
      coalesce(gp.objective_prestige, 0)::numeric as objective_prestige,
      (g.winner_profile_id is not null and gp.profile_id = g.winner_profile_id) as won,
      count(*) over (partition by gp.game_id) as n,
      row_number() over (
        partition by gp.game_id
        order by
          (g.winner_profile_id is not null and gp.profile_id = g.winner_profile_id) desc,
          gp.total_prestige desc nulls last,
          gp.score desc nulls last,
          gp.start_order asc
      ) as place,
      avg(coalesce(gp.total_prestige, 0)::numeric) over (partition by gp.game_id) as table_avg_prestige
    from public.game_participants as gp
    join public.games as g on g.id = gp.game_id and g.status = 'finished'
    where gp.profile_id is not null
  ),
  mine as (
    select
      f.*,
      f.played_at >= q_start and f.played_at < q_end as in_quarter,
      (select max(o.prestige) from field as o where o.game_id = f.game_id and o.pid <> f.pid) as best_other
    from field as f
    where f.pid = player and f.n >= 2
  ),
  scoped as (
    select w.name as window_name, m.*
    from mine as m
    cross join (values ('quarter'), ('allTime')) as w(name)
    where w.name = 'allTime' or m.in_quarter
  ),
  measured as (
    select
      s.window_name,
      jsonb_build_object(
        'games',                   count(*),
        'wins',                    count(*) filter (where s.won),
        'winRate',                 round(count(*) filter (where s.won)::numeric / nullif(count(*), 0), 4),
        'avgPlace',                round(avg(s.place), 2),
        'avgFieldSize',            round(avg(s.n), 2),
        'finishScore',             round(avg((s.n - s.place)::numeric / (s.n - 1)), 4),
        'avgPrestige',             round(avg(s.prestige), 2),
        'avgScore',                round(avg(s.score), 2),
        'prestigeIndex',           round(avg(s.prestige / nullif(s.table_avg_prestige, 0)), 3),
        'contractsPerGame',        round(avg(s.contracts), 2),
        'failuresPerGame',         round(avg(s.failures), 2),
        'contractSuccessRate',     round(sum(s.contracts) / nullif(sum(s.contracts) + sum(s.failures), 0), 4),
        'assistsPerGame',          round(avg(s.assists), 2),
        'assistPrestigeReceivedPerGame', round(avg(s.assist_received), 2),
        'objectivePrestigePerGame', round(avg(s.objective_prestige), 2),
        'avgWinMargin',            round(avg(s.prestige - s.best_other) filter (where s.won), 2),
        'avgLossDeficit',          round(avg(s.best_other - s.prestige) filter (where not s.won), 2),
        'gamesPerWeek',            round(count(*)::numeric / case
                                     when s.window_name = 'quarter' then q_weeks
                                     else greatest(1::numeric, extract(epoch from (now() - min(s.played_at)))::numeric / 604800)
                                   end, 2),
        'firstGameAt',             min(s.played_at),
        'lastGameAt',              max(s.played_at)
      ) as metrics
    from scoped as s
    group by s.window_name
  )
  select coalesce(jsonb_object_agg(measured.window_name, measured.metrics), '{}'::jsonb)
  into windows
  from measured;

  windows := jsonb_build_object(
    'quarter', coalesce(windows->'quarter', jsonb_build_object('games', 0, 'wins', 0)),
    'allTime', coalesce(windows->'allTime', jsonb_build_object('games', 0, 'wins', 0))
  );

  select gsr.payload into rollup
  from public.global_stats_rollups as gsr
  where gsr.key = 'elo_leaderboard';

  -- All-time rating and rank among rated players.
  select jsonb_build_object(
    'rating', (r->>'currentElo')::int,
    'peak', (r->>'peakElo')::int,
    'avgDelta', (r->>'avgDelta')::numeric,
    'games', (r->>'gamesPlayed')::int,
    'rank', rn,
    'rankedPlayers', total)
  into elo_all
  from (
    select r, row_number() over (order by (r->>'currentElo')::numeric desc, lower(r->>'name')) as rn,
           count(*) over () as total
    from jsonb_array_elements(coalesce(rollup->'rows', '[]'::jsonb)) as r
    where coalesce((r->>'gamesPlayed')::int, 0) > 0
  ) as ranked
  where r->>'playerId' = player::text;

  -- The quarter's own rating and rank; rows are already best-first.
  select jsonb_build_object(
    'rating', (r->>'currentElo')::int,
    'peak', (r->>'peakElo')::int,
    'avgDelta', (r->>'avgDelta')::numeric,
    'games', (r->>'gamesPlayed')::int,
    'rank', rn,
    'rankedPlayers', total)
  into elo_quarter
  from (
    select r, ord as rn, count(*) over () as total
    from jsonb_array_elements(coalesce(
      (select qq->'rows' from jsonb_array_elements(coalesce(rollup->'quarters', '[]'::jsonb)) as qq
       where qq->>'key' = q limit 1),
      '[]'::jsonb)) with ordinality as x(r, ord)
  ) as ranked
  where r->>'playerId' = player::text;

  -- Every quarter this player played, oldest first, with its quarterly ELO.
  with per_quarter as (
    select
      to_char(coalesce(g.finished_at, g.created_at) at time zone 'UTC', 'YYYY-"Q"Q') as key,
      count(*)::int as games,
      count(*) filter (where g.winner_profile_id = gp.profile_id)::int as wins,
      round(avg(coalesce(gp.total_prestige, 0)), 2) as avg_prestige,
      round(avg(coalesce(gp.contracts, 0)), 2) as contracts_per_game,
      round(avg(coalesce(gp.failures, 0)), 2) as failures_per_game
    from public.game_participants as gp
    join public.games as g on g.id = gp.game_id and g.status = 'finished'
    where gp.profile_id = player
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', pq.key,
    'label', concat('Q', right(pq.key, 1), ' ', left(pq.key, 4)),
    'isCurrent', pq.key = current_q,
    'games', pq.games,
    'wins', pq.wins,
    'winRate', round(pq.wins::numeric / nullif(pq.games, 0), 4),
    'avgPrestige', pq.avg_prestige,
    'contractsPerGame', pq.contracts_per_game,
    'failuresPerGame', pq.failures_per_game,
    'quarterElo', (
      select (r->>'currentElo')::int
      from jsonb_array_elements(coalesce(rollup->'quarters', '[]'::jsonb)) as qq
      cross join lateral jsonb_array_elements(coalesce(qq->'rows', '[]'::jsonb)) as r
      where qq->>'key' = pq.key and r->>'playerId' = player::text
      limit 1)
  ) order by pq.key), '[]'::jsonb)
  into history
  from per_quarter as pq;

  -- Quarters to pick from: every one played, plus the current one.
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', k.key,
    'label', concat('Q', right(k.key, 1), ' ', left(k.key, 4)),
    'isCurrent', k.key = current_q,
    'games', coalesce((select (h->>'games')::int from jsonb_array_elements(history) as h where h->>'key' = k.key), 0)
  ) order by k.key desc), '[]'::jsonb)
  into quarters
  from (
    select h->>'key' as key from jsonb_array_elements(history) as h
    union
    select current_q
  ) as k;

  -- Head-to-head finishes against each opponent, this quarter and all time.
  with field as (
    select
      gp.game_id,
      gp.profile_id as pid,
      coalesce(g.finished_at, g.created_at) as played_at,
      row_number() over (
        partition by gp.game_id
        order by
          (g.winner_profile_id is not null and gp.profile_id = g.winner_profile_id) desc,
          gp.total_prestige desc nulls last,
          gp.score desc nulls last,
          gp.start_order asc
      ) as place
    from public.game_participants as gp
    join public.games as g on g.id = gp.game_id and g.status = 'finished'
    where gp.profile_id is not null
  ),
  pairs as (
    select
      them.pid as opponent_id,
      me.place < them.place as ahead,
      me.played_at >= q_start and me.played_at < q_end as in_quarter
    from field as me
    join field as them on them.game_id = me.game_id and them.pid <> me.pid
    where me.pid = player
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'opponentId', s.opponent_id,
    'name', coalesce(nullif(p.display_name, ''), p.player_name, 'Player'),
    'quarterGames', s.quarter_games,
    'quarterAhead', s.quarter_ahead,
    'allTimeGames', s.all_games,
    'allTimeAhead', s.all_ahead
  ) order by s.quarter_games desc, s.all_games desc), '[]'::jsonb)
  into opponents
  from (
    select
      pairs.opponent_id,
      count(*) filter (where pairs.in_quarter)::int as quarter_games,
      count(*) filter (where pairs.in_quarter and pairs.ahead)::int as quarter_ahead,
      count(*)::int as all_games,
      count(*) filter (where pairs.ahead)::int as all_ahead
    from pairs
    group by pairs.opponent_id
  ) as s
  join public.profiles as p on p.id = s.opponent_id and p.deleted_at is null;

  return jsonb_build_object(
    'generatedAt', now(),
    'playerId', player,
    'playerName', player_name,
    'quarterKey', q,
    'quarterLabel', concat('Q', right(q, 1), ' ', left(q, 4)),
    'isCurrentQuarter', q = current_q,
    'quarterProgress', round(least(1::numeric, q_weeks / 13), 3),
    'playerOptions', player_options,
    'availableQuarters', quarters,
    'elo', jsonb_build_object('allTime', elo_all, 'quarter', elo_quarter),
    'windows', windows,
    'history', history,
    'opponents', opponents
  );
end;
$$;

revoke all on function public.get_quarterly_trends_screen(uuid, uuid, text) from public;
revoke all on function public.get_quarterly_trends_screen(uuid, uuid, text) from anon;
grant execute on function public.get_quarterly_trends_screen(uuid, uuid, text) to authenticated;
grant execute on function public.get_quarterly_trends_screen(uuid, uuid, text) to service_role;
