# Moonrakers Concessions Design

Date: 2026-12-04
Status: Draft for review

## Summary

Games sometimes end in a way the app cannot record today. A player leaves the table halfway through, or the table runs out of time and agrees to stop with someone clearly ahead. The only way to save those games now is to fake a normal finish: keep logging empty turns for the missing player, or pick a winner and pretend the game ran its course. Both leave analytics that look trustworthy but aren't.

This design adds two ways for a game to end early:

- **Individual concession.** One player drops out. Their seat freezes, turn order skips them, and everyone else plays on to a normal finish.
- **Called game.** The whole table agrees to stop. The game is finished at its current standings, and the leader wins.

Conceded and called games **count** toward ELO and stats, and they are **flagged** so analytics can explain them and leave them out of metrics they would distort.

## Confirmed Product Decisions

- Support both an individual concession and a table-called game.
- A conceded game counts as a loss for the conceder and a normal result for everyone else.
- Concessions and called games carry an explicit flag that analytics read. They are never inferred from scores.
- A player who has conceded cannot be the winner.

## Goals

- Record what actually happened at the table, with no fake turns.
- Keep ELO zero-sum and rank-based, as `20260813220000_moonrakers_elo_zero_sum_rank_base.sql` requires.
- Stay backward compatible: every existing game, client, and `status = 'finished'` filter keeps working unchanged.
- Make a concession undoable through the existing timeline and undo path, so a misclick costs nothing.

## Non-Goals

- Retroactively marking already-saved games as conceded or called. That could be a later admin tool.
- Letting a conceded player rejoin. Undo covers mistakes, and rejoining makes the data ambiguous.
- Abandoned games that are never finished. The unfinished-draft discard flow already handles those (`2026-06-03-moonrakers-explicit-unfinished-game-discard-cloud-delete-design.md`).
- Changing the ELO algorithm beyond where conceders are placed and the closeness fallback for called games.

## Current Context

- `public.games` has `status` (always `'finished'`) and `winner_profile_id`. `public.game_participants` has frozen totals and `is_winner`. There is no notion of why a game ended.
- `public.save_completed_game` checks the host and player authorization, then calls `private.save_completed_game_unverified`. That function inserts the game, its participants, and its rounds, and sets `is_winner` from `winner_profile_id`.
- The live session keeps a timeline of `SessionRound`s with a `metaType` (`main`, `bonusObjective`, `headToHeadFirstPlace`, `headToHeadSecondPlace`) in `lib/game-session/gameSessionController.ts`. Undo walks that timeline (`lib/game-session/undoLastTurn.ts`).
- Turn order is `getNextTurnIndex(currentIndex, playerCount)` in `engine/gameEngine.ts`, a plain modulo with no notion of an inactive seat.
- ELO ranks players by winner first, then total prestige, then end score. Each game gets one closeness multiplier, built from the final spread plus how late the lead last changed. When rounds cannot reproduce the totals, closeness falls back to spread alone.

## Design

### 1. Data model (migration)

Add these columns with defaults, so old rows and old clients stay valid:

```sql
alter table public.games
  add column end_reason text not null default 'played_out'
    check (end_reason in ('played_out', 'called', 'last_standing'));

alter table public.game_participants
  add column conceded_after_round int,          -- null = played to the end
  add column concession_order int,              -- 1 = first to concede
  add constraint concession_fields_together
    check ((conceded_after_round is null) = (concession_order is null)),
  add constraint conceder_not_winner
    check (not (is_winner and conceded_after_round is not null));
```

- `played_out`: the game reached its natural end. Individual concessions can still be present.
- `called`: the table stopped the game early by agreement.
- `last_standing`: concessions left only one active player, who wins.

`games.status` stays `'finished'` for all three. That keeps every existing `status = 'finished'` filter correct and avoids a sweep across about 40 migrations.

`conceded_after_round` is the number of the conceder's own turns they had taken. That is enough to explain the stat line ("conceded after 6 turns") and to bound their trajectory.

### 2. Live game behavior (mobile)

**Conceding a player**

- Entry point: a "Concede" action in each seat's overflow menu on `app/game.tsx`, plus a confirm dialog that names the player.
- The concession is recorded as a timeline event: a `SessionRound` with `metaType: "concession"`, zero prestige, and the conceder's `playerId`. Undo, sync, and the timeline view all work with no new plumbing. Undoing the event un-concedes the player.
- If the conceder is the active player, their uncommitted turn input is discarded and the turn passes. The dialog says so.
- After the concession:
  - The seat renders greyed out, with a "Conceded · turn N" badge.
  - `getNextTurnIndex` gains an `activeSeats` argument and skips conceded seats. Keep the old signature as a wrapper so existing callers and tests stay unchanged.
  - Conceded players are removed from the assist-recipient pickers, the head-to-head placement choices, the bonus-objective award targets, and the winner picker.
- If only one active player remains, the app offers "End game: X wins" and finishes with `end_reason = 'last_standing'`. In a 2-player game, a concession leads straight to this.
- Guard: the host can concede, because the host still records and saves the game, but the confirm copy points that out.

**Calling the game**

- Entry point: "Call game" in the game menu, next to "Finish game".
- The sheet shows the current standings using the existing `getLeaderboard` / `getLeadingPlayerIds`, along with the proposed winner. If two or more active players are tied, the existing manual-winner picker opens, limited to the tied leaders.
- Confirming goes through the normal `commitFinishGame` path with `end_reason = 'called'`.
- "Call game" is available only after every active player has completed at least one turn. Before that, the existing discard flow is the right tool.

### 3. Save payload and server validation

`prepareFinishGameState` / `resolveCloudGameSaveState` add these fields:

```jsonc
{
  "end_reason": "played_out" | "called" | "last_standing",
  "participants": [
    { "profile_id": "…", "conceded_after_round": 6, "concession_order": 1, … }
  ]
}
```

The client derives them from the `concession` events in the timeline. The events themselves are **not** written to `game_rounds`, because that table's unique `(game, participant, round_index)` index and the ELO replay expect only scoring rows.

`private.save_completed_game_unverified` validates:

- A missing `end_reason` defaults to `played_out`, so older app versions save exactly as before.
- The winner is not a conceder.
- At least one participant has not conceded.
- `last_standing` means exactly one non-conceder, and that player is the winner.
- `concession_order` values are distinct and run 1..k.
- `conceded_after_round` is no greater than the number of turns saved for that participant.

The table constraints repeat the checks they can express, as defense in depth.

### 4. ELO

- **Rank:** non-conceders are ranked exactly as they are today. Conceders are placed below every non-conceder. Among conceders, a later concession ranks higher (`concession_order desc`), with prestige then end score as tiebreaks. This changes only the ordering key in the rank CTE, so ELO stays zero-sum.
- **Multiplier:** this is still one number per game. For `called` games, it is also scaled by game completeness (see Recommendations, item 1), and the timing half of closeness is not meaningful because the game was cut off, so closeness uses the existing spread-only fallback, the same path untrustworthy-round games already take.
- **Trajectory:** a conceder's running score stays flat after they leave, which the "every scored player gets a row at every turn" window already produces. No change is needed.

### 5. Stats and rollups

Rule: a conceded or called game counts wherever the question is about **results**. It is left out wherever the question is about **what a full game looks like**.

| Metric family | Conceded participant | Called game |
| --- | --- | --- |
| Games played, wins, win rate, ELO, H2H record, streaks | Counts (loss) | Counts |
| Per-turn rates (pace, prestige per turn, contract efficiency, assists) | Counts, over turns actually played | Counts |
| End-of-game distributions (average final score, personal bests, margin of victory, closeness, game length) | Excluded | Excluded |
| Seat advantage | Counts | Counts |

Add these metrics:

- Profile: **concessions** (count and rate) and **games won by concession or call**.
- Group: **called-game rate**.

Rollups change in one place: each rollup that reads end-of-game totals gains `and gp.conceded_after_round is null and g.end_reason <> 'called'`. List every such function in the migration header, the way earlier rollup migrations do.

### 6. Display

- History list and game summary (mobile `app/history.tsx` / `app/summary.tsx`, plus the dashboard equivalents) show a small badge: "Called after round N" or "Kai conceded · turn 6". A last-standing game shows "Won by concession".
- The ELO chart's per-game inspector shows the same badge, so a large swing has an explanation next to it.
- Definitions (`app/definitions.tsx` and the web definitions page) gain short entries for "Conceded" and "Called game", including which stats exclude them.

## Rollout

1. **Migration** (server first): add the columns and constraints, update the save RPC validation, the ELO rank and closeness changes, and the rollup filters. It is fully backward compatible because old clients send no new fields.
2. **Client over the air** (EAS Update, no native change): add the concede and call-game UI, timeline events, turn skipping, and payload fields.
3. **Dashboard deploy:** add badges, definitions, and the new metrics.

## Verification

- Unit (`lib/game-session`, `engine`):
  - Turn rotation skips conceded seats, including wrap-around and the active player conceding.
  - Undoing a concession restores the seat and turn order.
  - Conceders are filtered out of the assist, head-to-head, objective, and winner pickers.
  - Payload derivation covers the three end reasons.
- SQL guards (existing Node guard suites):
  - Save rejects a conceder as winner, all-conceded games, an invalid `last_standing`, and gaps in `concession_order`.
  - A payload without the new fields still saves as `played_out`.
- ELO: a fixture game where a conceder had the highest prestige still ranks last among non-conceders. The sum of deltas is zero. A called game uses the spread-only closeness.
- Rollups: a fixture with one conceder leaves average final score unchanged and raises their games played and losses.
- Playwright (dashboard): badges render on history and the ELO inspector.

## Recommendations (formerly open questions)

1. **Very early calls: count them, scaled by how complete the game was.** Multiply the game's single ELO multiplier by `completeness = clamp(rounds_played / reference_rounds, 0.25, 1)`. `reference_rounds` is the median turn count of `played_out` games with the same player count. Use 1 if there are fewer than 3 such games. The multiplier is still one number per game, so ELO stays zero-sum. A game called after two turns moves ratings a little; one called near the end counts almost fully. This is better than a hard cutoff, which would make "call it just before the threshold" a tactic.
2. **Concession reason: add it now, for display only.** Add a nullable `game_participants.concession_reason text check (concession_reason in ('conceded', 'left_table'))`. The dialog defaults to "Conceded", and "Had to leave" is one tap away. Both count as a loss, so nobody can avoid a loss by choosing the friendlier reason. The reason drives badge wording ("Kai left the table") and lets the profile separate strategic concessions from interruptions later. Old rows stay null.
3. **Players who conceded before a call stay ranked below active players.** One rule for every end reason is easier to explain and test. Ranking them by standing when the game was called would reward leaving while ahead and then having the table call it.
