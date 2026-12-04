import assert from "node:assert/strict";

import {
  buildConcession,
  buildParticipantConcessionFields,
  canCallGame,
  getActivePlayerIds,
  getConcededPlayerIds,
  getNextActiveTurnIndex,
  isTurnUndoBlockedByConcession,
  normalizeConcessions,
  normalizeTargetPrestige,
  resolveActiveTurnIndex,
  resolveCalledGameStandings,
  resolveTargetOutcome,
} from "../engine/concessions.ts";

const ids = ["a", "b", "c", "d"];
const players = ids.map((id) => ({ id }));

function totals(entries: Record<string, number>, scores: Record<string, number> = {}) {
  return Object.fromEntries(
    Object.entries(entries).map(([id, totalPrestige]) => [
      id,
      { totalPrestige, score: scores[id] ?? totalPrestige },
    ]),
  );
}

function turn(id: string, playerId: string, createdAt: number) {
  return { id, playerId, metaType: "main", createdAt };
}

// --- target normalization ---------------------------------------------------
assert.equal(normalizeTargetPrestige(12), 12);
assert.equal(normalizeTargetPrestige("10"), 10);
assert.equal(normalizeTargetPrestige(null), null);
assert.equal(normalizeTargetPrestige(0), null, "a zero target is not a target");
assert.equal(normalizeTargetPrestige(500), null);

// --- turn rotation skips conceded seats -------------------------------------
const none = new Set<string>();
assert.equal(getNextActiveTurnIndex(0, ids, none), 1);
assert.equal(getNextActiveTurnIndex(3, ids, none), 0, "wraps around the table");
assert.equal(getNextActiveTurnIndex(0, ids, new Set(["b"])), 2, "skips one conceded seat");
assert.equal(getNextActiveTurnIndex(2, ids, new Set(["d", "a"])), 1, "skips across the wrap");
assert.equal(getNextActiveTurnIndex(1, ids, new Set(["a", "c", "d"])), 1, "lone active seat keeps the turn");
assert.equal(resolveActiveTurnIndex(1, ids, new Set(["b"])), 2, "a conceded active seat hands on");
assert.equal(resolveActiveTurnIndex(1, ids, none), 1);

// --- active players ---------------------------------------------------------
const concessions = normalizeConcessions([
  { playerId: "c", turnsPlayed: 3, prestigeAtConcession: 4, reason: "left_table", createdAt: 50 },
  { playerId: "b", turnsPlayed: 2, prestigeAtConcession: 2, reason: "weird", createdAt: 20 },
  { playerId: "b", turnsPlayed: 9, createdAt: 99 },
  { playerId: "" },
]);
assert.deepEqual(
  concessions.map((c) => [c.playerId, c.order, c.reason]),
  [
    ["b", 1, "conceded"],
    ["c", 2, "left_table"],
  ],
  "dedupes, drops blanks, orders by time and renumbers 1..k",
);
assert.deepEqual(getActivePlayerIds(players, concessions), ["a", "d"]);
assert.deepEqual([...getConcededPlayerIds(concessions)].sort(), ["b", "c"]);

// --- the target check -------------------------------------------------------
assert.equal(
  resolveTargetOutcome({ targetPrestige: 12, totals: totals({ a: 11, b: 9 }), activePlayerIds: ["a", "b"], turnPlayerId: "a" }),
  null,
  "nobody at the target: play on",
);
assert.equal(
  resolveTargetOutcome({ targetPrestige: null, totals: totals({ a: 40 }), activePlayerIds: ["a"], turnPlayerId: "a" }),
  null,
  "no target, no automatic end",
);

let outcome = resolveTargetOutcome({
  targetPrestige: 12,
  totals: totals({ a: 12, b: 3 }),
  activePlayerIds: ["a", "b"],
  turnPlayerId: "a",
});
assert.deepEqual(outcome, { winnerId: "a", reachedPlayerIds: ["a"], reason: "active_turn" }, "exactly the target counts");

outcome = resolveTargetOutcome({
  targetPrestige: 12,
  totals: totals({ a: 8, b: 13 }),
  activePlayerIds: ["a", "b"],
  turnPlayerId: "a",
});
assert.deepEqual(outcome, { winnerId: "b", reachedPlayerIds: ["b"], reason: "only_player" }, "pushed over by an assist on someone else's turn");

outcome = resolveTargetOutcome({
  targetPrestige: 12,
  totals: totals({ a: 12, b: 15 }),
  activePlayerIds: ["a", "b"],
  turnPlayerId: "a",
});
assert.deepEqual(outcome, { winnerId: "a", reachedPlayerIds: ["a", "b"], reason: "active_turn" }, "the active player wins even with less prestige");

outcome = resolveTargetOutcome({
  targetPrestige: 12,
  totals: totals({ a: 5, b: 13, c: 14 }),
  activePlayerIds: ["a", "b", "c"],
  turnPlayerId: "a",
});
assert.deepEqual(outcome, { winnerId: "c", reachedPlayerIds: ["c", "b"], reason: "most_prestige" }, "two others reached it: most prestige wins");

outcome = resolveTargetOutcome({
  targetPrestige: 12,
  totals: totals({ a: 5, b: 13, c: 13 }, { b: 20, c: 18 }),
  activePlayerIds: ["a", "b", "c"],
  turnPlayerId: "a",
});
assert.equal(outcome?.winnerId, "b", "equal prestige falls back to score");

assert.equal(
  resolveTargetOutcome({ targetPrestige: 12, totals: totals({ a: 5, b: 20 }), activePlayerIds: ["a"], turnPlayerId: "a" }),
  null,
  "a conceded player's prestige is ignored",
);

// --- calling the game -------------------------------------------------------
let standings = resolveCalledGameStandings({ totals: totals({ a: 4, b: 9, c: 6 }), activePlayerIds: ["a", "b", "c"] });
assert.deepEqual(standings, { ranking: ["b", "c", "a"], leaderIds: ["b"] });
standings = resolveCalledGameStandings({ totals: totals({ a: 9, b: 9, c: 6 }, { a: 10, b: 30 }), activePlayerIds: ["a", "b", "c"] });
assert.deepEqual(standings.leaderIds, ["b", "a"], "tied leaders are offered to the table, best score first");

assert.equal(canCallGame({ rounds: [turn("t1", "a", 1)], activePlayerIds: ["a", "b"] }), false, "everyone needs a turn first");
assert.equal(canCallGame({ rounds: [turn("t1", "a", 1), turn("t2", "b", 2)], activePlayerIds: ["a", "b"] }), true);

// --- recording a concession -------------------------------------------------
const rounds = [turn("t1", "a", 1), turn("t2", "b", 2), { id: "x", playerId: "b", metaType: "bonusObjective", createdAt: 2 }, turn("t3", "a", 3)];
const conceded = buildConcession({
  playerId: "b",
  rounds,
  totals: totals({ b: 6 }),
  existing: [],
  reason: "conceded",
  now: () => 10,
});
assert.deepEqual(conceded, {
  playerId: "b",
  order: 1,
  turnsPlayed: 1,
  prestigeAtConcession: 6,
  reason: "conceded",
  createdAt: 10,
}, "bonus rows are not turns");

assert.deepEqual(buildParticipantConcessionFields("b", [conceded]), {
  conceded_after_round: 1,
  concession_order: 1,
  concession_reason: "conceded",
});
assert.deepEqual(buildParticipantConcessionFields("a", [conceded]), {
  conceded_after_round: null,
  concession_order: null,
  concession_reason: null,
});

// --- undo ordering ----------------------------------------------------------
assert.equal(isTurnUndoBlockedByConcession({ rounds, concessions: [] }), false);
assert.equal(isTurnUndoBlockedByConcession({ rounds, concessions: [conceded] }), true, "concession after the last turn blocks undo");
assert.equal(
  isTurnUndoBlockedByConcession({ rounds: [...rounds, turn("t4", "c", 20)], concessions: [conceded] }),
  false,
  "a turn after the concession can be undone",
);

console.log("game concession rules OK");
