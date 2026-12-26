import assert from "node:assert/strict";

import { analyzeGame, analyzeGameSteps, MAX_TURNING_POINTS } from "../utils/gameCoach.ts";

// Invented three-player game. Bo leads until a failed contract late on.
const players = ["ana", "bo", "cy"].map((id, startOrder) => ({ id, startOrder }));
type Row = Record<string, unknown>;
const turn = (index: number, playerId: string, prestige: number, extra: Row = {}): Row => ({
  id: `t${index}`, playerId, prestige, contracts: prestige > 0 ? 1 : 0, failures: 0,
  assistRecipients: {}, assistPrestigeRecipients: {}, objectiveCount: 0, metaType: "main", ...extra,
});
const scores = [1, 1, 0, 1, 2, 1, 2, 3, 1, 2, 3, 2, 3, 3, 1, 2, -3, 2, 4];
const rounds = scores.map((score, i) =>
  turn(i, players[i % 3]!.id, score, score < 0 ? { failures: 1 } : {}));
rounds[14] = turn(14, "cy", 1, { assistRecipients: { ana: 1 }, assistPrestigeRecipients: { ana: 2 } });
const input = { players, rounds, targetPrestige: 15, winnerId: "ana" };
const report = analyzeGame(input);

assert.equal(report.status, "ready");
assert.equal(report.steps.length, rounds.length + 1, "one step per turn plus the start");
for (const step of report.steps) {
  const sum = Object.values(step.chances).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9, "chances sum to 1");
  for (const { id } of players) {
    assert.ok(step.low[id]! <= step.chances[id]! && step.chances[id]! <= step.high[id]!);
  }
}
assert.equal(report.steps.at(-1)!.final, true);
assert.equal(report.steps.at(-1)!.chances.ana, 1, "the last step settles on the winner");

const costliest = report.turningPoints.bo![0]!;
assert.equal(costliest.turnId, "t16", "the late failure is Bo's costliest turn");
assert.equal(costliest.kind, "lost_prestige");
assert.ok(report.gameTurningPoints.length <= MAX_TURNING_POINTS);
assert.equal(report.gameTurningPoints[0]!.turnId, "t16");
assert.ok(report.gameTurningPoints.every((point) => point.actorId !== "ana"), "the winner's turns did not lose it");
assert.ok(report.gameTurningPoints.slice(1).every((point) => point.cost >= 12), "small losses are not padding");
assert.ok(report.gameBigTurns.slice(1).every((point) => point.cost <= -8), "small gains are not padding");
assert.ok(report.gameBigTurns.every((point) => point.actorId === "ana"), "only the winner's turns won it");
assert.ok(report.gameBigTurns.length > 0 && report.gameBigTurns.every((point) => point.cost < 0));
assert.ok(
  report.gameBigTurns.every((point) => point.step < rounds.length),
  "the turn that ended the game is not called a turning point",
);
assert.equal(report.rivalAssists[0]!.toId, "ana");
assert.equal(report.rivalAssists[0]!.toWinner, true);
assert.ok(report.rivalAssists[0]!.gift > 0);

// A forecast never knows what comes later, or who won.
const cut = analyzeGame({ ...input, rounds: rounds.slice(0, 9), winnerId: null });
const other = analyzeGame({ ...input, winnerId: "cy" });
for (let step = 0; step <= 9; step += 1) {
  assert.deepEqual(cut.steps[step]!.chances, report.steps[step]!.chances);
  assert.deepEqual(other.steps[step]!.chances, report.steps[step]!.chances);
}

// More prestige never lowers the player's own chance.
const better = rounds.slice(0, 9).map((row, i) => (i === 6 ? { ...row, prestige: 4 } : row));
assert.ok(
  analyzeGame({ ...input, rounds: better, winnerId: null }).steps[9]!.chances.ana! >
    cut.steps[9]!.chances.ana!,
);

// Early imports logged contracts by turn but no prestige: no invented curve.
const flat = rounds.map((row) => ({ ...row, prestige: 0, contracts: 1, assistPrestigeRecipients: {} }));
assert.equal(analyzeGame({ ...input, rounds: flat }).status, "no_turn_prestige");
assert.equal(analyzeGame({ ...input, rounds: [] }).status, "no_turns");
assert.equal(analyzeGame({ ...input, players: players.slice(0, 1) }).status, "unsupported");
assert.equal(analyzeGame({ ...input, targetPrestige: null }).targetAssumed, true);

// Someone who leaves is out from the first seat they skip, not from their last turn.
const stayed = rounds.filter((_, i) => i !== 17);
const left = analyzeGame({ ...input, rounds: stayed, concessions: [{ playerId: "cy", turnsPlayed: 5 }] });
assert.ok(left.steps[15]!.chances.cy! > 0);
assert.equal(left.steps[17]!.chances.cy, 0);
const whole = analyzeGame(input);
assert.equal(
  left.turningPoints.cy!.find((point) => point.step === 15)?.cost,
  whole.turningPoints.cy!.find((point) => point.step === 15)?.cost,
  "leaving adds nothing to the cost of the last turn",
);

const called = analyzeGame({ ...input, rounds: rounds.slice(0, 9), winnerId: "ana", endReason: "called" });
assert.ok(called.turningPoints.cy!.every((point) => point.step !== 9), "calling the game is not a mistake");

// A share that wins the game counts in full. One on the giver's own winning turn counts for nothing.
const short = (extra: Row[]) => [turn(0, "ana", 5), turn(1, "bo", 4), turn(2, "cy", 1), turn(3, "ana", 5), ...extra];
const winningShare = analyzeGame({
  players, targetPrestige: 12, winnerId: "ana",
  rounds: short([turn(4, "bo", 1, { assistRecipients: { ana: 1 }, assistPrestigeRecipients: { ana: 2 } })]),
}).rivalAssists[0]!;
assert.ok(winningShare.gift > 1 && winningShare.toWinner);
const ownWin = analyzeGame({
  players, targetPrestige: 12, winnerId: "ana",
  rounds: short([turn(4, "bo", 1), turn(5, "cy", 1),
    turn(6, "ana", 3, { assistRecipients: { bo: 1 }, assistPrestigeRecipients: { bo: 2 } })]),
});
assert.equal(ownWin.rivalAssists[0]!.gift, 0);

// With no recorded winner, reaching the target on the last turn settles it.
const unnamed = analyzeGame({ ...input, winnerId: null, targetPrestige: 12 });
assert.equal(unnamed.steps.at(-1)!.final, true);
assert.ok(!unnamed.playedPastTargetSteps.includes(rounds.length));

// An old bare objective row out of turn is an award: nobody's turn is used up.
const award = { ...turn(99, "cy", 0), objectiveCount: 1, metaType: undefined };
const withAward = analyzeGame({ ...input, rounds: [...rounds.slice(0, 7), award], winnerId: null });
const linked = analyzeGame({
  ...input, winnerId: null,
  rounds: [...rounds.slice(0, 7), { ...award, metaType: "bonusObjective", linkedTurnId: "t6" }],
});
assert.deepEqual(withAward.steps.at(-1)!.chances, linked.steps.at(-1)!.chances);
assert.ok(withAward.turningPoints.cy!.every((point) => point.turnId !== "t99"));

// An award logged after the winning turn does not reopen the game.
const wonThenAward = analyzeGame({
  players, targetPrestige: 12, winnerId: null,
  rounds: [...short([turn(4, "bo", 1), turn(5, "cy", 1), turn(6, "ana", 3)]), award],
});
assert.equal(wonThenAward.steps[7]!.chances.ana, 1);
assert.equal(wonThenAward.steps.at(-1)!.chances.ana, 1);
assert.deepEqual(wonThenAward.playedPastTargetSteps, []);

// The award itself can be what wins.
const awardWins = analyzeGame({
  players, targetPrestige: 11, winnerId: null,
  rounds: [...short([turn(4, "bo", 1), turn(5, "cy", 1),
    turn(6, "ana", 0, { assistRecipients: { bo: 1 }, assistPrestigeRecipients: { bo: 2 } })]),
    { ...award, playerId: "ana" }],
});
assert.equal(awardWins.steps.at(-1)!.chances.ana, 1);
assert.equal(awardWins.steps[7]!.final, false, "before the award lands, the turn is still a forecast");
assert.equal(awardWins.rivalAssists[0]!.gift, 0);
assert.ok(awardWins.turningPoints.ana!.every((point) => point.turnId !== "t6"));

// An award to the player who just acted counts toward that turn.
const ownAward = { ...award, playerId: "bo" };
const quiet = [...rounds.slice(0, 7), turn(7, "bo", 0)];
const costOf = (rows: Row[]) =>
  analyzeGame({ ...input, winnerId: null, rounds: rows }).turningPoints.bo!.find((p) => p.turnId === "t7")?.cost ?? 0;
assert.equal(
  costOf([...quiet, ownAward]),
  costOf([...quiet, { ...ownAward, metaType: "bonusObjective", linkedTurnId: "t7" }]),
);

// The turn before a skipped seat is judged with the leaver still playing.
const beforeLeave = analyzeGame({
  ...input, rounds: rounds.slice(0, 9), winnerId: null, concessions: [{ playerId: "ana", turnsPlayed: 3 }],
});
for (const point of Object.values(beforeLeave.turningPoints).flat()) {
  assert.ok(Math.abs(100 * (point.before - point.after) - point.cost) < 1e-9);
  assert.equal(point.cost, whole.turningPoints[point.actorId]!.find((p) => p.step === point.step)?.cost ?? point.cost);
}

// Play going on past the target means the log is in doubt, so it is not blamed.
const past = rounds.map((row, i) => (i === 13 ? { ...row, prestige: 12 } : row));
const doubtful = analyzeGame({ ...input, rounds: past });
assert.ok(doubtful.playedPastTargetSteps.includes(14));
assert.ok(doubtful.turningPoints.bo!.every((point) => point.step !== 14));

const work = analyzeGameSteps(input);
let yields = 0;
let result = work.next();
while (!result.done) { yields += 1; result = work.next(); }
assert.deepEqual(result.value, report, "the stepped analysis gives the same report");
assert.ok(yields > rounds.length, "it pauses at least once a turn");

console.log("game coach engine tests passed");
