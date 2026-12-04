-- Backfill the target for games saved before targets were recorded.
--
-- This table has played to 10, 12 and 15, and never above 15. Each earlier
-- game gets the highest of those targets its winner reached: winners who
-- finished above a target overshot it on their last turn. In practice that
-- gives 15 to the games won on 15 to 18, 12 to the game won on 12, and 10 to
-- the game won on 10. The one game won on 14 gets 12, the highest target it
-- reached. end_reason stays 'played_out', as saved.
--
-- Rollups are unaffected: the target only changes ELO for called games, and
-- none of these is one.

update public.games as g
set target_prestige = inferred.target
from (
  select
    gp.game_id,
    case
      when max(gp.total_prestige) >= 15 then 15
      when max(gp.total_prestige) >= 12 then 12
      when max(gp.total_prestige) >= 10 then 10
    end as target
  from public.game_participants as gp
  where gp.is_winner
  group by gp.game_id
) as inferred
where inferred.game_id = g.id
  and inferred.target is not null
  and g.status = 'finished'
  and g.target_prestige is null
  and g.end_reason = 'played_out'
  and g.created_at < timestamptz '2026-12-04 00:00:00+00';
