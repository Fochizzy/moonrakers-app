const assert = require("node:assert/strict");

require("./support/ts-require.cjs");

const { buildTotals } = require("../engine/gameEngine.ts");
const {
  buildSubmitRoundCandidate,
  buildEditRoundCandidate,
  prepareFinishGameState,
} = require("../lib/game-session/gameSessionController.ts");
const { buildUndoLastTurnCandidate } = require("../lib/game-session/undoLastTurn.ts");
const { normalizeGameDraftRow } = require("../lib/cloud/game-drafts/normalizeGameDraftRow.ts");
const { buildActiveGameProjection } = require("../lib/game-draft/buildActiveGameProjection.ts");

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

// The recorded order of rows is independent of gameplay order within the turn.
const lossAndObjective = buildSubmitRoundCandidate({
  activeTurnPlayerId: "a",
  current: turn({
    assistRecipients: { b: 1 },
    prestigeLossByPlayer: { b: 5 },
    objectiveAwardsByPlayer: { b: 2 },
  }),
  existingRounds: [],
  now,
});
const lossAndObjectiveTotals = buildTotals(lossAndObjective.nextRounds, players);
assert.equal(lossAndObjectiveTotals.b.totalPrestige, 2, "a loss is floored before later objectives");
assert.equal(lossAndObjectiveTotals.b.prestigeFloorAdjustment, 5);

const baseTurn = turn({
  stayAtBase: true,
  assistRecipients: { b: 1 },
  assistPrestigeRecipients: { b: 1 },
  prestigeLossByPlayer: { b: 5 },
  objectiveAwardsByPlayer: { b: 2 },
});
const atBase = buildSubmitRoundCandidate({
  activeTurnPlayerId: "a",
  current: baseTurn,
  existingRounds: [],
  now,
});
assert.deepEqual(
  atBase.nextRounds.map((round) => round.metaType),
  ["main", "bonusObjective"],
  "a base turn retains objectives and excludes mission losses",
);
assert.deepEqual(atBase.mainRound.assistRecipients, {});
assert.deepEqual(atBase.mainRound.assistPrestigeRecipients, {});
assert.equal(atBase.mainRound.contracts, 0);

const headToHeadInputs = turn({
  contracts: 0,
  headToHeadFirstPlaceId: "a",
  headToHeadSecondPlaceId: "b",
  assistRecipients: { b: 1 },
  prestigeLossByPlayer: { b: 5, c: 4 },
});
const headToHead = buildSubmitRoundCandidate({
  activeTurnPlayerId: "a",
  current: headToHeadInputs,
  existingRounds: [],
  now,
});
assert.deepEqual(
  headToHead.nextRounds.map((round) => round.metaType),
  ["main", "headToHeadFirstPlace", "headToHeadSecondPlace", "prestigeLoss"],
  "a head-to-head mission records a loss only for the selected assistant",
);
assert.equal(headToHead.nextRounds[3].playerId, "b");
assert.equal(headToHead.nextRounds[3].prestige, -5);

const editedHeadToHead = buildEditRoundCandidate({
  editingRoundId: headToHead.mainRound.id,
  current: { ...headToHeadInputs, prestigeLossByPlayer: { b: 2 } },
  existingRounds: headToHead.nextRounds,
  now,
});
assert.equal(editedHeadToHead.nextRounds[3].prestige, -2);
assert.equal(editedHeadToHead.nextRounds[3].linkedTurnId, headToHead.mainRound.id);

// Cloud-restored historical rows may share a timestamp. Editing must leave
// the primary turns in their stored order, preserving their chronology.
const restoredRounds = rounds.map((round) => ({
  ...round,
  createdAt: 1234,
  ...(round.id === turnTwo.mainRound.id && { headToHeadScoreBonus: 2 }),
}));
const editedRestored = buildEditRoundCandidate({
  editingRoundId: turnTwo.mainRound.id,
  current: turn({ assistRecipients: { b: 1 }, prestigeLossByPlayer: { b: 3 } }),
  existingRounds: restoredRounds,
  now,
});
assert.deepEqual(
  editedRestored.nextRounds.filter((row) => row.metaType === "main").map((row) => row.id),
  restoredRounds.filter((row) => row.metaType === "main").map((row) => row.id),
);
assert.equal(
  editedRestored.nextRounds.find((row) => row.metaType === "prestigeLoss").createdAt,
  1234,
);
assert.equal(buildTotals(editedRestored.nextRounds, players).b.totalPrestige, 4);
assert.equal(buildTotals(editedRestored.nextRounds, players).a.headToHeadScoreBonus, 2);

const finish = prepareFinishGameState({
  activeGame: { id: "saved-game", totals: { b: { totalPrestige: 99 } } },
  players,
  rounds: lossAndObjective.nextRounds,
  winnerId: "b",
});
assert.equal(finish.winnerId, "b");
assert.equal(finish.cloudGame.totals.b.totalPrestige, 2);

const gameplay = {
  rounds: restoredRounds,
  turnIndex: 2,
  roundCount: restoredRounds.length,
  current: {
    ...turn({ assistRecipients: { b: 1 }, prestigeLossByPlayer: { b: 4 } }),
    editingRoundId: turnTwo.mainRound.id,
    suspendedTurn: { ...baseTurn, objectiveAwardsByPlayer: { a: 3 } },
  },
};
const row = {
  profile_id: "a",
  draft_id: "active-draft",
  phase: "in_progress",
  payload: {
    gameplay,
    turnOrder: players.map((player) => player.id),
    playerSnapshots: players,
  },
};
const restored = buildActiveGameProjection(normalizeGameDraftRow(row));
assert.equal(restored.current.editingRoundId, turnTwo.mainRound.id);
assert.equal(restored.current.prestigeLossByPlayer.b, 4);
assert.equal(restored.current.suspendedTurn.stayAtBase, true);
assert.equal(restored.current.suspendedTurn.objectiveAwardsByPlayer.a, 3);
row.payload.gameplay.rounds = [];
const missingEditedTurn = buildActiveGameProjection(normalizeGameDraftRow(row));
assert.equal(missingEditedTurn.current.editingRoundId, undefined);
assert.equal(missingEditedTurn.current.objectiveAwardsByPlayer.a, 3);

console.log("mission-prestige-loss tests passed");
