// Saved games carry how they ended: the cloud loaders select the columns, the
// normalizer turns participant rows back into concessions, and history,
// summary and the share text label the game from them.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { describeConcession, describeGameEnd } from "../engine/concessions.ts";
import { normalizeCloudSnapshot } from "../lib/cloud/normalizeCloudSnapshot.ts";
import { buildGameResultShareText } from "../utils/shareGameResult.ts";

// Labels ------------------------------------------------------------------
assert.equal(describeGameEnd({ endReason: "played_out", targetPrestige: null }), null,
  "an ordinary game saved before targets gets no chip");
assert.equal(describeGameEnd({}), null);
assert.deepEqual(describeGameEnd({ endReason: "played_out", targetPrestige: 15 }),
  { label: "Played to 15", tone: "neutral" });
assert.deepEqual(describeGameEnd({ endReason: "called", targetPrestige: 12, leaderPrestige: 9 }),
  { label: "Called at 9 / 12", tone: "warning" });
assert.equal(describeGameEnd({ endReason: "called", targetPrestige: 12 })?.label, "Called early · Play to 12");
assert.equal(describeGameEnd({ endReason: "called" })?.label, "Called early");
assert.deepEqual(describeGameEnd({ endReason: "last_standing", targetPrestige: 15 }),
  { label: "Won by concession · Play to 15", tone: "danger" });

assert.equal(describeConcession({ reason: "conceded", turnsPlayed: 4 }), "Conceded after 4 turns");
assert.equal(describeConcession({ reason: "left_table", turnsPlayed: 1 }), "Had to leave after 1 turn");

// Cloud normalizer --------------------------------------------------------
const snapshot = normalizeCloudSnapshot({
  games: [
    {
      id: "g1",
      winner_profile_id: "p1",
      end_reason: "last_standing",
      target_prestige: 15,
      game_participants: [
        { id: "r1", profile_id: "p1", start_order: 0, total_prestige: 6, is_winner: true },
        { id: "r2", profile_id: "p2", start_order: 1, total_prestige: 9,
          concession_order: 2, conceded_after_round: 5, concession_reason: "left_table" },
        { id: "r3", profile_id: "p3", start_order: 2, total_prestige: 3,
          concession_order: 1, conceded_after_round: 2, concession_reason: "conceded" },
      ],
      game_rounds: [],
    },
    { id: "g2", winner_profile_id: "p1", game_participants: [
      { id: "s1", profile_id: "p1", start_order: 0, total_prestige: 15, is_winner: true },
      { id: "s2", profile_id: "p2", start_order: 1, total_prestige: 4 },
    ], game_rounds: [] },
  ],
});

const [called, legacy] = snapshot.games;
assert.equal(called.endReason, "last_standing");
assert.equal(called.targetPrestige, 15);
assert.deepEqual(
  called.concessions?.map(({ playerId, order, turnsPlayed, prestigeAtConcession, reason }) =>
    ({ playerId, order, turnsPlayed, prestigeAtConcession, reason })),
  [
    { playerId: "p3", order: 1, turnsPlayed: 2, prestigeAtConcession: 3, reason: "conceded" },
    { playerId: "p2", order: 2, turnsPlayed: 5, prestigeAtConcession: 9, reason: "left_table" },
  ],
  "concessions come back in the order they happened",
);
assert.equal(legacy.endReason, undefined, "a game without the new columns keeps no end fields");
assert.equal(legacy.targetPrestige, undefined);
assert.equal(legacy.concessions, undefined);

// Loaders select the new columns -------------------------------------------
for (const file of ["lib/cloud/loadCloudSnapshot.ts", "lib/cloud/loadCloudGameById.ts"]) {
  const source = fs.readFileSync(path.join(import.meta.dirname, "..", file), "utf8");
  for (const column of ["end_reason", "target_prestige", "conceded_after_round", "concession_order", "concession_reason"]) {
    assert.ok(source.includes(column), `${file} should select ${column}`);
  }
}

// Share text --------------------------------------------------------------
const shared = buildGameResultShareText({
  gameTitle: "Friday",
  roundsCount: 10,
  endLabel: "Played to 15",
  standings: [
    { name: "Ana", totalPrestige: 15 },
    { name: "Bo", totalPrestige: 9, conceded: true },
  ],
});
assert.match(shared, /10 rounds · Played to 15/);
assert.match(shared, /Bo - 9 prestige \(conceded\)/);

console.log("saved game end labels OK");
