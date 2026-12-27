// A mapped online game must be exactly what logging the same turns by hand saves.
const assert = require("node:assert/strict");
const { GAME_ID, buildResult, profileId } = require("./support/online-game.cjs");
const { buildTotals } = require("@/engine/gameEngine");
const { buildCompletedGamePayload } = require("@/lib/game-save/buildCompletedGamePayload");
const { mapOnlineGame, rankedWinnerSeat } = require("@/lib/online-game/mapOnlineGame");
const { isAiCrewGame, readOnlineGameResult } = require("@/lib/online-game/onlineGameResult");

const link = { code: "ABCD2345", gameId: GAME_ID };
const map = (input) => {
  const result = readOnlineGameResult(buildResult(input), link);
  const profiles = result.players.map((player) => ({ id: profileId(player.seat), name: `App ${player.name}` }));
  return { result, ...mapOnlineGame(result, profiles) };
};
const [iris, theo, zoe] = [0, 1, 2].map(profileId);
const pick = (round, ...keys) => Object.fromEntries(keys.map((key) => [key, round[key]]));

// --- every kind of turn -----------------------------------------------------------------
{
  const { game, winnerId, result } = map({
    names: ["Iris", "Theo", "Zoe"],
    firstSeat: 1,
    target: 15,
    turns: [
      // Two helpers: one nets a gain, one nets a loss.
      { seat: 1, prestige: 5, helpers: [[2, 3], [0, 2]], losses: { 2: 1 } },
      { seat: 2, prestige: 4, helpers: [[0, 1]], losses: { 0: 3 } },
      // A failure that hurts the leader and a helper, with objectives for two.
      { seat: 0, action: "fail", helpers: [[1, 0]], losses: { 1: 2 }, objectives: { 0: 2, 2: 1 } },
      { seat: 1, action: "fail", losses: { 1: 1 } },
      { seat: 2, action: "base", objectives: { 2: 1, 0: 1 } },
      // A helper whose gain and loss cancel out still took part.
      { seat: 0, prestige: 12, helpers: [[1, 1]], losses: { 1: 1 } },
    ],
  });
  const mains = game.rounds.filter((round) => round.metaType === "main");
  assert.equal(mains.length, 6);
  assert.equal(game.roundCount, 6);

  assert.deepEqual(pick(mains[0], "playerId", "prestige", "contracts", "failures", "assistRecipients", "assistPrestigeRecipients"), {
    playerId: theo, prestige: 5, contracts: 1, failures: 0,
    assistRecipients: { [zoe]: 1, [iris]: 1 },
    assistPrestigeRecipients: { [zoe]: 2, [iris]: 2 },
  });
  assert.deepEqual(mains[1].assistRecipients, { [iris]: 1 });
  assert.deepEqual(mains[1].assistPrestigeRecipients, {}, "a net loss is no assist prestige");
  const lossAfter = (main) => game.rounds.filter((round) => round.metaType === "prestigeLoss" && round.linkedTurnId === main.id);
  assert.deepEqual(lossAfter(mains[1]).map((round) => [round.playerId, round.prestige]), [[iris, -2]]);

  assert.deepEqual(pick(mains[2], "prestige", "contracts", "failures", "objectiveCount"), {
    prestige: 0, contracts: 0, failures: 1, objectiveCount: 2,
  });
  assert.deepEqual(lossAfter(mains[2]).map((round) => [round.playerId, round.prestige]), [[theo, -2]]);
  assert.deepEqual(
    game.rounds.filter((round) => round.metaType === "bonusObjective").map((round) => [round.playerId, round.objectiveCount]),
    [[zoe, 1], [iris, 1]],
  );
  assert.equal(mains[3].prestige, -1, "a leader's loss is negative direct prestige");
  assert.deepEqual(pick(mains[4], "prestige", "contracts", "failures", "assistRecipients", "objectiveCount"), {
    prestige: 0, contracts: 0, failures: 0, assistRecipients: {}, objectiveCount: 1,
  });
  assert.deepEqual(mains[5].assistRecipients, { [theo]: 1 });
  assert.deepEqual(mains[5].assistPrestigeRecipients, {});
  assert.equal(lossAfter(mains[5]).length, 0);
  assert.deepEqual(mains.map((round) => round.createdAt), result.turns.map((turn) => Date.parse(turn.at)));
  assert.equal(new Set(game.rounds.map((round) => round.id)).size, game.rounds.length);

  const totals = buildTotals(game.rounds, game.players);
  for (const player of result.players) {
    assert.equal(totals[profileId(player.seat)].totalPrestige, player.finalPrestige, player.name);
  }
  assert.equal(winnerId, iris);

  // What reaches the server.
  const payload = buildCompletedGamePayload({ hostProfileId: iris, activeGame: game, winnerId });
  assert.equal(payload.client_game_id, GAME_ID);
  assert.equal(payload.winner_profile_id, iris);
  assert.equal(payload.target_prestige, 15);
  assert.equal(payload.end_reason, "played_out");
  assert.deepEqual(
    payload.participants.map((row) => [row.profile_id, row.start_order, row.color_snapshot]),
    [[theo, 0, "purple"], [zoe, 1, "blue"], [iris, 2, "green"]],
    "players are listed in turn order with their table colors",
  );
  assert.equal(Date.parse(payload.created_at ?? result.finishedAt), Date.parse(result.finishedAt));
}

// --- losing everything stops at 0 ---------------------------------------------------------
{
  const { game } = map({
    turns: [
      { seat: 0, prestige: 1 },
      { seat: 1, prestige: 9, helpers: [[0, 0]], losses: { 0: 1 } },
      { seat: 0, action: "fail", objectives: { 0: 1 } },
      { seat: 1, prestige: 1 },
    ],
  });
  assert.equal(game.totals[iris].totalPrestige, 1);
}

// --- a tie on prestige goes to the table's winner -------------------------------------------
{
  const { winnerId, game } = map({
    winner: 1,
    turns: [{ seat: 0, prestige: 10, helpers: [[1, 10]] }],
  });
  assert.equal(game.totals[iris].totalPrestige, game.totals[theo].totalPrestige);
  assert.equal(winnerId, theo);
}

// --- 2 to 5 players, every first seat ---------------------------------------------------------
for (let count = 2; count <= 5; count += 1) {
  for (let firstSeat = 0; firstSeat < count; firstSeat += 1) {
    const { game } = map({
      names: ["Iris", "Theo", "Zoe", "Max", "Ada"].slice(0, count),
      firstSeat,
      turns: Array.from({ length: count }, (_, index) => ({
        seat: (firstSeat + index) % count,
        prestige: index === 0 ? 10 : 1,
        helpers: [[(firstSeat + index + 1) % count, 1]],
      })),
    });
    assert.deepEqual(
      game.players.map((player) => player.id),
      Array.from({ length: count }, (_, index) => profileId((firstSeat + index) % count)),
    );
    assert.deepEqual(game.players.map((player) => player.startOrder), [...Array(count).keys()]);
  }
}

// --- concessions keep seat history while resolving the winner among active seats -------------------
{
  const at = "2026-12-20T18:01:00.000Z";
  const concession = { seat: 0, turn: 2, mode: "out", turnsPlayed: 1, prestige: 8, at };
  const input = {
    winner: 1,
    turns: [{ seat: 0, prestige: 8 }, { seat: 1, action: "base", objectives: { 1: 2 } }],
    concessions: [concession],
    endReason: "last_standing",
  };
  const { game, winnerId, result } = map(input);
  assert.equal(winnerId, theo, "the last standing player wins at two prestige");
  assert.equal(game.totals[iris].totalPrestige, 8, "the retired player keeps their earned prestige");
  assert.equal(game.totals[theo].totalPrestige, 2);
  assert.deepEqual(result.concessions, [concession]);
  assert.equal(game.endReason, "last_standing");
  assert.deepEqual(game.concessions, [{
    playerId: iris, order: 1, turnsPlayed: 1, prestigeAtConcession: 8, reason: "conceded", createdAt: Date.parse(at),
  }]);
  const payload = buildCompletedGamePayload({ hostProfileId: iris, activeGame: game, winnerId });
  assert.equal(payload.winner_profile_id, theo);
  assert.equal(payload.end_reason, "last_standing");
  const retired = payload.participants.find((player) => player.profile_id === iris);
  assert.equal(retired.conceded_after_round, 1);
  assert.equal(retired.concession_reason, "conceded");

  const interrupted = buildResult({
    ...input,
    turns: [input.turns[0], { seat: 1, action: "fail", helpers: [[0, 0]], losses: { 0: 1 }, objectives: { 1: 2 } }],
    concessions: [{ ...concession, prestige: 7 }],
  });
  interrupted.turns[1].interrupted = true;
  const profiles = [{ id: iris, name: "Iris" }, { id: theo, name: "Theo" }];
  const interruptedGame = mapOnlineGame(readOnlineGameResult(interrupted, link), profiles).game;
  assert.equal(interruptedGame.totals[iris].totalPrestige, 7, "a canceled flight preserves a helper's existing prestige loss");
  assert.equal(interruptedGame.totals[theo].failures, 0, "a canceled flight is not a failed contract");
  assert.equal(interruptedGame.totals[theo].assists, 0);

  const setup = buildResult({ ...input, turns: [{ seat: 1, action: "base" }], firstSeat: 1,
    concessions: [{ ...concession, turn: 1, turnsPlayed: 0, prestige: 0 }] });
  setup.turns[0].interrupted = true;
  const setupGame = mapOnlineGame(readOnlineGameResult(setup, link), profiles).game;
  assert.equal(setupGame.roundCount, 0, "setup concessions do not make up a played turn");

  for (const mutated of [
    { ...input, winner: 0 },
    { ...input, concessions: [] },
    { ...input, concessions: [concession, concession] },
    { ...input, concessions: [{ ...concession, turnsPlayed: 2 }] },
  ]) assert.throws(() => readOnlineGameResult(buildResult(mutated), link), (error) => error.code === "wrong-shape");

  const assisted = readOnlineGameResult(buildResult({
    winner: 1,
    turns: [{ seat: 0, prestige: 8 }, { seat: 1, prestige: 10 }],
    concessions: [{ ...concession, mode: "ai" }],
  }), link);
  assert.ok(assisted.players.every((player) => !player.ai && player.aiTurns === 0));
  assert.equal(isAiCrewGame(assisted), false, "a permanent replacement is a ranked concession");
  assert.equal(mapOnlineGame(assisted, profiles).game.concessions[0].prestigeAtConcession, 8);
}

// A takeover never transfers the AI's score, win, turns or contracts to the leaver.
{
  const change = { seat: 0, turn: 3, mode: "ai", turnsPlayed: 1, prestige: 3, at: "2026-12-20T18:02:00.000Z" };
  const raw = {
    names: ["Iris", "Theo", "Zoe"], firstSeat: 2, winner: 0, aiTurns: { 0: 2 },
    concessions: [change],
    turns: [
      { seat: 2, prestige: 4 }, { seat: 0, prestige: 3 },
      { seat: 1, prestige: 4, helpers: [[0, 2]] },
      { seat: 0, prestige: 2, helpers: [[1, 2], [2, 0]], losses: { 2: 1 }, objectives: { 0: 2, 2: 1 } },
      { seat: 0, prestige: 3 },
    ],
  };
  const { game, result, winnerId } = map(raw);
  assert.equal(result.players[0].finalPrestige, 12, "the raw replay is unchanged");
  assert.equal(rankedWinnerSeat(result), 1);
  assert.equal(winnerId, theo);
  assert.equal(game.targetPrestige, null);
  assert.equal(game.totals[iris].totalPrestige, 3);
  assert.equal(game.totals[iris].contracts, 1);
  assert.equal(game.totals[iris].assists, 0);
  assert.equal(game.totals[iris].score, buildTotals(game.rounds.slice(0, 2), game.players)[iris].score);
  assert.equal(game.totals[theo].totalPrestige, 6, "a human keeps rewards on an AI-led flight");
  assert.equal(game.totals[zoe].totalPrestige, 4, "the human's hazard and objective both count");
  const payload = buildCompletedGamePayload({ hostProfileId: zoe, activeGame: game, winnerId });
  assert.equal(payload.participants[1].conceded_after_round, 1);
  assert.equal(payload.participants[1].concession_order, 1);
  assert.equal(payload.participants[1].concession_reason, "conceded");
  assert.equal(payload.winner_profile_id, theo);
  assert.equal(payload.rounds.filter((r) => r.participant_id === iris && r.contracts).length, 1);
  const tied = { ...raw, turns: [...raw.turns.slice(0, 3), { seat: 0, prestige: 6 }] };
  assert.equal(map(tied).winnerId, zoe, "a tie goes to the first active player in turn order");
  const early = { ...change, turn: 1, turnsPlayed: 0, prestige: 0 };
  const setup = map({ winner: 0, aiTurns: { 0: 1 }, turns: [{ seat: 0, prestige: 10 }], concessions: [early] });
  assert.equal(setup.winnerId, theo);
  assert.equal(setup.game.endReason, "last_standing");
  assert.equal(setup.game.rounds.length, 0);
  const mid = map({ winner: 0, aiTurns: { 0: 1 }, turns: [{ seat: 0, prestige: 10 }],
    concessions: [{ ...early, prestige: 2 }] });
  assert.equal(mid.game.totals[iris].totalPrestige, 2);
  assert.equal(mid.game.totals[iris].contracts, 0);
  assert.equal(mid.game.concessions[0].turnsPlayed, 0);
  const midHelp = map({ winner: 1, firstSeat: 1, turns: [{ seat: 1, prestige: 10, helpers: [[0, 3]] }],
    concessions: [{ ...early, prestige: 1 }] });
  assert.equal(midHelp.game.totals[iris].totalPrestige, 1);
  assert.equal(midHelp.winnerId, theo);
  const originalBot = buildResult({ ...raw, ai: { 1: "easy" } });
  assert.equal(isAiCrewGame(readOnlineGameResult(originalBot, link)), true);
  const covered = buildResult({ ...raw, aiTurns: { 0: 2, 1: 1 } });
  assert.equal(isAiCrewGame(readOnlineGameResult(covered, link)), true);
}

// --- refusals -----------------------------------------------------------------------------------
const simple = readOnlineGameResult(buildResult({ turns: [{ seat: 0, prestige: 10 }] }), link);
const two = [{ id: iris, name: "Iris" }, { id: theo, name: "Theo" }];
assert.throws(() => mapOnlineGame(simple, [two[0], two[0]]), /own player/);
assert.throws(() => mapOnlineGame(simple, two.slice(0, 1)), /own player/);
const tampered = structuredClone(simple);
tampered.players[1].finalPrestige = 3;
assert.throws(() => mapOnlineGame(tampered, two), (error) => error.code === "totals-differ");
for (const extra of [{ ai: { 1: "easy" } }, { aiTurns: { 1: 2 } }]) {
  const aiGame = readOnlineGameResult(buildResult({ ...extra, turns: [{ seat: 0, prestige: 10 }] }), link);
  assert.throws(() => mapOnlineGame(aiGame, two), /AI crew/, "AI crew games can never become a ranked game");
}

console.log("online-game-mapping.test.cjs passed");

// --- games not won by reaching a prestige target ----------------------------------------
// The server refuses a played-out game whose winner is below the target it is sent.
{
  const save = (raw) => {
    const result = readOnlineGameResult(raw, link);
    const profiles = result.players.map((player) => ({ id: profileId(player.seat), name: player.name }));
    const { game, winnerId } = mapOnlineGame(result, profiles);
    return buildCompletedGamePayload({ hostProfileId: iris, activeGame: game, winnerId });
  };
  const turns = [{ seat: 0, prestige: 2 }, { seat: 1, prestige: 4 }];

  const byRounds = buildResult({ target: 10, winner: 0, turns });
  byRounds.rounds = 10;
  byRounds.players[0].points = 9;
  byRounds.players[1].points = 5;
  const rounds = save(byRounds);
  assert.equal(rounds.winner_profile_id, iris, "points decide a game over rounds");
  assert.equal("target_prestige" in rounds, false, "a round count is not a prestige target");

  const outOfContracts = save(buildResult({ target: 10, winner: 1, turns }));
  assert.equal(outOfContracts.winner_profile_id, theo);
  assert.equal("target_prestige" in outOfContracts, false);

  const race = save(buildResult({ target: 10, winner: 1, turns: [turns[0], { seat: 1, prestige: 10 }] }));
  assert.equal(race.target_prestige, 10, "a race that reached its target keeps it");
}
