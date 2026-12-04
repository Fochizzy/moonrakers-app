# Moonrakers Concessions Design

Date: 2026-12-04
Status: Implemented, with the deviations listed under Implementation Notes

## Summary

Games sometimes end in a way the app cannot record today. A player leaves the table halfway through, or the table runs out of time and agrees to stop with someone clearly ahead. The only way to save those games now is to fake a normal finish: keep logging empty turns for the missing player, or pick a winner and pretend the game ran its course. Both leave analytics that look trustworthy but aren't.

This design records each game's **target prestige** on the setup screen and ends the game automatically when a player reaches it. It also adds two ways for a game to end before anyone gets there:

- **Individual concession.** One player drops out. Their seat freezes, turn order skips them, and everyone else plays on to a normal finish.
- **Called game.** The whole table agrees to stop. The game is finished at its current standings, and the leader wins.

Conceded and called games **count** toward ELO and stats, and they are **flagged** so analytics can explain them and leave them out of metrics they would distort.

## Confirmed Product Decisions

- Support both an individual concession and a table-called game.
- A conceded game counts as a loss for the conceder and a normal result for everyone else.
- Concessions and called games carry an explicit flag that analytics read. They are never inferred from scores.
- A player who has conceded cannot be the winner.
- The target prestige is chosen on the setup screen. The game ends automatically at the end of the turn in which any player reaches it.
- If more than one player reaches the target on the same turn, the player whose turn it is wins.
- Every conceded or called game shows the target it was meant to be played to.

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

### 1. Target prestige and automatic end

**Setup**

- `app/game-setup.tsx` gets a "Play to" control above the turn order, with a stepper and common presets. It defaults to the last target this host used, so a group that always plays to the same number never has to touch it. "Start Game" stays disabled until a target is set, and its subtitle shows the target ("Play to 12 · Kai goes first").
- The target is stored on the active game and synced draft as `targetPrestige`, so it survives app restarts and syncs to other devices like the rest of the draft.
- The target can be changed mid-game from the game menu, for a table that agrees to play longer or shorter. The change is recorded as a timeline event (`metaType: "targetChange"`), so it can be undone, and the saved game keeps the final target.

**Automatic end**

- In `saveRoundAndAdvance`, after `nextTotals` is calculated and before the turn advances, the app checks every active (not conceded) player's total prestige against the target. Total prestige counts direct, assist, objective and head-to-head prestige.
- If nobody has reached the target, play continues as it does today.
- If anyone has reached it, the game is over. The winner is chosen in this order:
  1. The player whose turn it is, if they reached the target.
  2. Otherwise, the one player who reached it, such as a player pushed over by an assist on someone else's turn.
  3. Otherwise, among players who reached it, the one with the most prestige, then the existing leaderboard tiebreaks.
- The check runs only on the end-of-turn totals, so prestige that goes over the target and drops back during a turn doesn't count.
- **Confirm on End Turn.** When a submitted turn reaches the target, tapping End Turn opens a confirm dialog before anything is committed: "Kai reaches 13 / 12 and wins. End the game?"
  - **End game** commits the turn and saves the game with `end_reason = 'played_out'`.
  - **Go back** commits nothing and returns to the turn editor with its inputs intact, so a mistyped prestige value can be fixed without undoing anything.
  - If two or more players reached the target, the dialog names them all and says why the winner won ("Kai wins on their own turn").
- Editing an earlier turn (`saveEdit`) runs the same check. If an edit means someone reached the target before the latest turn, the confirm dialog explains which turn ended the game and offers to end the game there or cancel the edit. It never silently drops the later turns.
- **No manual Finish button.** Reaching the target is the only normal way a game ends, so the existing "Finish game" button (`onFinishGame` / `confirmFinishGame` in `app/game.tsx`) is replaced by a **Concessions** button (section 3). Every other way to end a game goes through it.
- Drafts started before this ships have no target. When one is opened, the app asks for a target before play continues, so no game is left without a way to end.

### 2. Data model (migration)

Add these columns with defaults, so old rows and old clients stay valid:

```sql
alter table public.games
  add column target_prestige int
    check (target_prestige between 1 and 99),   -- null = not recorded (older games)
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

- `played_out`: someone reached the target, or, for older games, the table finished normally. Individual concessions can still be present.
- `called`: the table stopped the game early by agreement.
- `last_standing`: concessions left only one active player, who wins.

`games.status` stays `'finished'` for all three. That keeps every existing `status = 'finished'` filter correct and avoids a sweep across about 40 migrations.

`conceded_after_round` is the number of the conceder's own turns they had taken. That is enough to explain the stat line ("conceded after 6 turns") and to bound their trajectory.

### 3. Live game behavior (mobile)

**The Concessions button**

The Concessions button takes the old Finish button's place and opens a sheet with two choices:

- **A player concedes**: pick the player, then confirm.
- **Call the game**: the whole table stops here.

There is no other entry point, such as a per-seat menu, so every early ending is found in one place and can't be tapped by accident.

**Conceding a player**

- Chosen from the Concessions sheet. A confirm dialog names the player and their prestige against the target ("Mira concedes at 4 / 12").
- The concession is recorded as a timeline event: a `SessionRound` with `metaType: "concession"`, zero prestige, and the conceder's `playerId`. Undo, sync, and the timeline view all work with no new plumbing. Undoing the event un-concedes the player.
- If the conceder is the active player, their uncommitted turn input is discarded and the turn passes. The dialog says so.
- After the concession:
  - The seat renders greyed out, with a "Conceded · turn N" badge.
  - `getNextTurnIndex` gains an `activeSeats` argument and skips conceded seats. Keep the old signature as a wrapper so existing callers and tests stay unchanged.
  - Conceded players are removed from the assist-recipient pickers, the head-to-head placement choices, the bonus-objective award targets, and the winner picker.
- If only one active player remains, the app offers "End game: X wins" and finishes with `end_reason = 'last_standing'`. In a 2-player game, a concession leads straight to this.
- Guard: the host can concede, because the host still records and saves the game, but the confirm copy points that out.

**Calling the game**

- Chosen from the Concessions sheet.
- The sheet shows the current standings using the existing `getLeaderboard` / `getLeadingPlayerIds`, along with the proposed winner. If two or more active players are tied, the existing manual-winner picker opens, limited to the tied leaders.
- Confirming goes through the normal `commitFinishGame` path with `end_reason = 'called'`.
- "Call game" is available only after every active player has completed at least one turn. Before that, the existing discard flow is the right tool.

### 4. Save payload and server validation

`prepareFinishGameState` / `resolveCloudGameSaveState` add these fields:

```jsonc
{
  "target_prestige": 12,
  "end_reason": "played_out" | "called" | "last_standing",
  "participants": [
    { "profile_id": "…", "conceded_after_round": 6, "concession_order": 1, … }
  ]
}
```

The client derives them from the `concession` events in the timeline. The events themselves are **not** written to `game_rounds`, because that table's unique `(game, participant, round_index)` index and the ELO replay expect only scoring rows.

`private.save_completed_game_unverified` validates:

- A missing `end_reason` defaults to `played_out`, and a missing `target_prestige` is stored as null, so older app versions save exactly as before.
- With a target, `played_out` means the winner's total prestige is at least the target, and `called` means no participant reached it.
- The winner is not a conceder.
- At least one participant has not conceded.
- `last_standing` means exactly one non-conceder, and that player is the winner.
- `concession_order` values are distinct and run 1..k.
- `conceded_after_round` is no greater than the number of turns saved for that participant.

The table constraints repeat the checks they can express, as defense in depth.

### 5. ELO

- **Rank:** non-conceders are ranked exactly as they are today. Conceders are placed below every non-conceder. Among conceders, a later concession ranks higher (`concession_order desc`), with prestige then end score as tiebreaks. This changes only the ordering key in the rank CTE, so ELO stays zero-sum.
- **Multiplier:** this is still one number per game. For `called` games, it is also scaled by game completeness (see Recommendations, item 1), and the timing half of closeness is not meaningful because the game was cut off, so closeness uses the existing spread-only fallback, the same path untrustworthy-round games already take.
- **Trajectory:** a conceder's running score stays flat after they leave, which the "every scored player gets a row at every turn" window already produces. No change is needed.

### 6. Stats and rollups

Rule: a conceded or called game counts wherever the question is about **results**. It is left out wherever the question is about **what a full game looks like**.

| Metric family | Conceded participant | Called game |
| --- | --- | --- |
| Games played, wins, win rate, ELO, H2H record, streaks | Counts (loss) | Counts |
| Per-turn rates (pace, prestige per turn, contract efficiency, assists) | Counts, over turns actually played | Counts |
| End-of-game distributions (average final score, personal bests, margin of victory, closeness, game length) | Excluded | Excluded |
| Seat advantage | Counts | Counts |

Add these metrics:

- Game: **target prestige**, so groups can compare 10-point and 15-point games and filter by target.

- Profile: **concessions** (count and rate) and **games won by concession or call**.
- Group: **called-game rate**.

Rollups change in one place: each rollup that reads end-of-game totals gains `and gp.conceded_after_round is null and g.end_reason <> 'called'`. List every such function in the migration header, the way earlier rollup migrations do.

### 7. Display

- History list and game summary (mobile `app/history.tsx` / `app/summary.tsx`, plus the dashboard equivalents) show the target on every game ("Played to 12"). Conceded and called games put it next to how far the game got:
  - Called: "Called at 9 / 12 · Kai led".
  - Conceded: "Mira conceded at 4 / 12 · turn 6". Their prestige when they left is shown against the target.
  - Last standing: "Won by concession · Kai at 8 / 12".
  - Older games with no target: "Target not recorded".
- The ELO chart's per-game inspector shows the same badge, so a large swing has an explanation next to it.
- Definitions (`app/definitions.tsx` and the web definitions page) gain short entries for "Conceded" and "Called game", including which stats exclude them.

## Rollout

1. **Migration** (server first): add the target and end-reason columns and constraints, update the save RPC validation, the ELO rank and closeness changes, and the rollup filters. It is fully backward compatible because old clients send no new fields.
2. **Client over the air** (EAS Update, no native change): add the concede and call-game UI, timeline events, turn skipping, and payload fields.
3. **Dashboard deploy:** add badges, definitions, and the new metrics.

## Verification

- Unit (`lib/game-session`, `engine`):
  - Target check: nobody reached it, so play continues; only the active player reached it; only a non-active player reached it through an assist; two players reached it including the active player, so the active player wins even with less prestige; two non-active players reached it, so most prestige wins; a conceded player's prestige is ignored; prestige that drops back below the target during the turn doesn't count.
  - Editing an earlier turn so the target is reached earlier triggers the end-here prompt.
  - Choosing Go back in the End Turn confirm commits nothing and keeps the turn inputs.
  - The game screen has no manual Finish action. The Concessions button opens the sheet with both choices.
  - Opening a draft that has no target prompts for one before play continues.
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

1. **Very early calls: count them, scaled by how complete the game was.** Multiply the game's single ELO multiplier by `completeness = clamp(leader_prestige / target_prestige, 0.25, 1)`, using the leader's prestige when the game was called. The recorded target makes this a direct measure instead of a guess from typical game lengths. The multiplier is still one number per game, so ELO stays zero-sum. A game called at 3 / 12 moves ratings a little; one called at 11 / 12 counts almost fully. This is better than a hard cutoff, which would make "call it just before the threshold" a tactic.
2. **Concession reason: add it now, for display only.** Add a nullable `game_participants.concession_reason text check (concession_reason in ('conceded', 'left_table'))`. The dialog defaults to "Conceded", and "Had to leave" is one tap away. Both count as a loss, so nobody can avoid a loss by choosing the friendlier reason. The reason drives badge wording ("Kai left the table") and lets the profile separate strategic concessions from interruptions later. Old rows stay null.
3. **Players who conceded before a call stay ranked below active players.** One rule for every end reason is easier to explain and test. Ranking them by standing when the game was called would reward leaving while ahead and then having the table call it.

## Implementation Notes

Where the build differs from the design above:

- **Concessions are stored beside the timeline, not in it.** They live in the draft as `gameplay.concessions` (player, order, turns played, prestige at the time, reason) instead of `SessionRound`s with `metaType: "concession"`. Many readers of `rounds` (totals, assist metrics, pace) assume every row is a scoring row, so keeping concessions out of it avoids touching all of them.
  - Undo for a concession is "Undo X's Concession" in the Concessions sheet, latest first.
  - Undo Last Turn refuses to reach back past a later concession and asks for that concession to be undone first.
- **A decided game is saved from the draft.** Ending a game (target reached, called, or last standing) writes `endReason` and the winner to the draft in phase `ready_to_finish`, then saves. If the save fails, or the draft is reopened, the game screen shows a Game Over panel with Save Result and a way back: Undo Last Turn, Resume Game, or Undo Last Concession.
- **Target changes are not timeline events.** "Change Target" in the Concessions sheet sets `targetPrestige` directly. Lowering it below a player's prestige asks whether to end the game there.
- **Statistics are a new read RPC.** `public.get_concession_stats(focus_player_id)` feeds a "How Games End" section on the stats screen's Games tab. It shows concessions, concession rate, had-to-leave count, average progress toward the target when conceding, wins at the target, called-game wins, wins by concession, results by target, and league-wide end reasons.
- **Not yet done:**
  - Excluding conceded players and called games from end-of-game averages (average final score, personal bests, margin, game length) in the large rollup functions.

### Applied to production (2026-12-04)

The migration is applied to the Moonrakers Supabase project as version
`20261204065655`, and the repo file carries that version. Production had moved
ahead of this repo: guest profiles and a rewritten zero-start quarterly ELO
engine had been applied directly. The save function was therefore restated from the
live definition, keeping the "unknown participant" check and the
guest-excluding `playersRegistered` count. All eight ELO fragments matched
the rewritten engine unchanged. The whole migration, followed by a full ELO
rebuild, was dry-run in a rolled-back transaction before it was applied.
`public.correct_completed_game` does not touch the concession columns, so a
correction keeps them. The table constraint refuses a correction that would
make a conceded player the winner.

### History and summary badges, and the target backfill

- The cloud loaders select `end_reason`, `target_prestige` and the three participant concession columns. `normalizeCloudSnapshot` rebuilds `Game.concessions` from the participant rows. The order stands in for the timestamp, and the final prestige stands in for prestige at concession.
- `GameEndBadge` shows "Played to 15", "Called at 9 / 12" or "Won by concession" on history rows and the summary overview. It shows nothing for a played-out game with no target.
- The summary ranks the winner first, then everyone who stayed in, then those who conceded with the latest concession first, which is the ELO order. Each conceder gets a Conceded or Left pill and "Conceded after N turns". The share text adds the end label and marks conceders.
- `20261204070720_moonrakers_backfill_target_prestige` gives each earlier game the highest of 10, 12 and 15 that its winner reached. The table plays to those three and never above 15. Result: 29 games at 15, 2 at 12 (won on 12 and on 14), and 1 at 10.

### Concessions in corrected games

Games reopened from History (the corrections work, merged from
`claude/optimistic-bell-5a4v4g`) take part in concessions:

- `buildCorrectionDraft` brings back the game's target and concessions, and
  remembers the saved winner. The game reopens undecided, with the turn on the
  next player who is still in.
- The correction banner has **Save Corrections**. `resolveCorrectionEnd`
  works out the result from the corrected turns and concessions:
  - One player left in: they win by concession.
  - Someone at the target: played out, decided as live play decides it, with
    the player who took the last turn as the turn player.
  - Otherwise: called, and the leader wins. A tied lead keeps the saved winner
    when that player is among the tied leaders, and otherwise asks the host
    to pick.
- `correct_completed_game` (migration `20261204071512`) stores the end reason,
  the target and the concession fields, and checks them with the same rules
  as a new save. It then runs `private.refresh_all_elo_snapshots()` in the
  same transaction, so a saved correction always comes with up-to-date
  ratings. The app skips its own follow-up ELO refresh for corrections.
- App versions from before concessions send no end reason. Their corrections
  keep the stored concessions, and are refused if the new winner had
  conceded.
