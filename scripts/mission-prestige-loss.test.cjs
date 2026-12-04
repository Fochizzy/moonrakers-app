const assert = require("node:assert/strict");

require("./support/ts-require.cjs");

const { buildTotals } = require("../engine/gameEngine.ts");
const {
  buildSubmitRoundCandidate,
  buildEditRoundCandidate,
} = require("../lib/game-session/gameSessionController.ts");
const { buildUndoLastTurnCandidate } = require("../lib/game-session/undoLastTurn.ts");

const players = [
  { id: "a", name: "A" },
  { id: "b", name: "B" },
  { id: "c", name: "C" },
];

let clock = 1000;
const now = () => (clock += 1);

function turn(current) {
  return {
    prestige: 0,
    contracts: 1,
    failures: 0,
    assistRecipients: {},
    assistPrestigeRecipients: {},
    objectiveCount: 0,
    ...current,
  };
}

// Turn 1: B earns 2 prestige on their own turn.
let rounds = buildSubmitRoundCandidate({
  activeTurnPlayerId: "b",
  current: turn({ prestige: 2 }),
  existingRounds: [],
  objectiveAwardsByPlayer: {},
  now,
}).nextRounds;

// Turn 2: A's mission. B is on it and loses 5; C is not on it, so C's loss is ignored.
const turnTwo = buildSubmitRoundCandidate({
  activeTurnPlayerId: "a",
  current: turn({ prestige: 3, assistRecipients: { b: 1 } }),
  existingRounds: rounds,
  objectiveAwardsByPlayer: {},
  prestigeLossByPlayer: { b: 5, c: 4, a: 2 },
  now,
});
rounds = turnTwo.nextRounds;

const lossRounds = rounds.filter((round) => round.metaType === "prestigeLoss");
assert.equal(lossRounds.length, 1, "only players on the mission can lose prestige");
assert.equal(lossRounds[0].playerId, "b");
assert.equal(lossRounds[0].prestige, -5, "the full loss is recorded");
assert.equal(lossRounds[0].linkedTurnId, turnTwo.mainRound.id);

let totals = buildTotals(rounds, players);
assert.equal(totals.b.prestigeLost, 5, "recorded loss is kept for the record");
assert.equal(totals.b.directPrestige, 2, "loss does not count against direct prestige");
assert.equal(totals.b.totalPrestige, 0, "prestige floors at 0, not -3");
assert.equal(totals.a.totalPrestige, 3);
assert.equal(totals.c.totalPrestige, 0);

// Turn 3: B gains 4. Because the earlier floor absorbed the excess, B is at 4, not 1.
rounds = buildSubmitRoundCandidate({
  activeTurnPlayerId: "b",
  current: turn({ prestige: 4 }),
  existingRounds: rounds,
  objectiveAwardsByPlayer: {},
  now,
}).nextRounds;
totals = buildTotals(rounds, players);
assert.equal(totals.b.totalPrestige, 4, "losses beyond 0 do not carry forward as debt");

// The active player's own negative direct prestige floors at 0 as well.
const ownTurn = buildTotals(
  buildSubmitRoundCandidate({
    activeTurnPlayerId: "c",
    current: turn({ prestige: -3 }),
    existingRounds: rounds,
    objectiveAwardsByPlayer: {},
    now,
  }).nextRounds,
  players,
);
assert.equal(ownTurn.c.totalPrestige, 0, "own-turn losses also stop at 0");

// Editing turn 2 to drop B from the mission removes the loss.
const edited = buildEditRoundCandidate({
  editingRoundId: turnTwo.mainRound.id,
  current: turn({ prestige: 3 }),
  existingRounds: rounds,
  objectiveAwardsByPlayer: {},
  prestigeLossByPlayer: { b: 5 },
  now,
});
assert.equal(
  edited.nextRounds.filter((round) => round.metaType === "prestigeLoss").length,
  0,
  "editing a turn so a player is off the mission drops their loss",
);
assert.equal(buildTotals(edited.nextRounds, players).b.totalPrestige, 6);

// Undoing a turn removes its linked loss rounds.
const undone = buildUndoLastTurnCandidate({
  existingRounds: turnTwo.nextRounds,
  turnIndex: 0,
  playerIds: players.map((player) => player.id),
});
assert.equal(
  undone.nextRounds.filter((round) => round.metaType === "prestigeLoss").length,
  0,
  "undo removes the loss with its turn",
);

console.log("mission-prestige-loss tests passed");
