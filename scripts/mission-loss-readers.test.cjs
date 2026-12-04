const assert = require("node:assert/strict");

require("./support/ts-require.cjs");

const { normalizeCloudSnapshot } = require("../lib/cloud/normalizeCloudSnapshot.ts");
const { buildReplayTimeline } = require("../utils/buildReplayTimeline.ts");
const { getChartMetricValue } = require("../utils/chartMetricValue.ts");
const {
  buildReplaySnapshotsFromGame,
  buildUnifiedSnapshots,
  canonicalizeGames,
  collectUnifiedGames,
} = require("../utils/charts.ts");
const { buildRunningPrestige, roundsReconcile } = require("../utils/elo.ts");
const { normalizeGameWithComputedTotals, normalizeTotals } = require("../utils/gameTotals.ts");

const players = [
  { id: "a", name: "A" },
  { id: "b", name: "B" },
];
const rounds = [
  { id: "opening", playerId: "a", prestige: 2 },
  { id: "mission", playerId: "b", prestige: 3, metaType: "main" },
  { id: "return", playerId: "a", prestige: 4 },
  // The loss and objective are returned after the next turn by some readers.
  { id: "objective", playerId: "a", objectiveCount: 1, metaType: "bonusObjective", linkedTurnId: "mission" },
  { id: "loss", playerId: "a", prestige: -5, metaType: "prestigeLoss", linkedTurnId: "mission" },
];
const game = { id: "recorded", players, rounds, roundCount: 5 };
const totals = normalizeGameWithComputedTotals(game);

assert.equal(totals.roundCount, 3);
assert.equal(totals.totals.a.totalPrestige, 5);
assert.equal(totals.totals.a.directPrestige, 6);
assert.equal(totals.totals.a.prestigeLost, 5);

assert.deepEqual(buildRunningPrestige(totals, ["a", "b"]), {
  a: [2, 1, 5],
  b: [0, 3, 3],
});
assert.equal(roundsReconcile(totals, ["a", "b"]), true);
assert.deepEqual(
  buildReplayTimeline(rounds, players).map((step) => step.snapshot.a.totalPrestige),
  [2, 1, 5],
);

const normalizedChartGame = collectUnifiedGames({ games: [totals] })[0];
assert.deepEqual(
  buildReplaySnapshotsFromGame(normalizedChartGame).map((step) => step.snapshot.a.totalPrestige),
  [2, 1, 5],
);
assert.equal(buildUnifiedSnapshots([normalizedChartGame], players)[0].snapshot.a.turns, 2);

const floored = { totalPrestige: 0, directPrestige: 6 };
assert.equal(normalizeTotals(floored).totalPrestige, 0);
assert.equal(getChartMetricValue(floored, "totalPrestige"), 0);
const flooredGame = normalizeGameWithComputedTotals({
  ...game,
  totals: { a: floored, b: { totalPrestige: 1 } },
});
assert.equal(flooredGame.winnerId, "b");
const [flooredChartGame] = collectUnifiedGames({ games: [flooredGame] });
const canonical = canonicalizeGames([flooredChartGame], players);
assert.equal(buildUnifiedSnapshots(canonical, players)[0].snapshot.a.totalPrestige, 0);

const legacyGame = normalizeCloudSnapshot({
  games: [{
    id: "legacy",
    game_participants: [{ id: "seat-a", profile_id: "a", total_prestige: 3 }],
    game_rounds: [{
      participant_id: "seat-a",
      round_index: 0,
      prestige: 2,
      objective_count: 0,
      objective_prestige: 1,
    }],
  }],
}).games[0];
assert.equal(buildReplayTimeline(legacyGame.rounds, legacyGame.players)[0].snapshot.a.totalPrestige, 3);
assert.equal(roundsReconcile(legacyGame, ["a"]), true);

console.log("mission-loss-readers tests passed");
