const assert = require("node:assert/strict");
const { GAME_ID, buildResult, profileId } = require("./support/online-game.cjs");
const { buildSubmitRoundCandidate } = require("@/lib/game-session/gameSessionController");
const { buildCompletedGamePayload } = require("@/lib/game-save/buildCompletedGamePayload");
const { mapOnlineGame } = require("@/lib/online-game/mapOnlineGame");
const { readOnlineGameResult } = require("@/lib/online-game/onlineGameResult");

const link = { code: "ABCD2345", gameId: GAME_ID };
const profiles = ["A", "B", "C"].map((name, i) => ({ id: profileId(i), name }));
const [a, b, c] = profiles.map(p => p.id);
const make = (first, second, options = {}) => {
  const raw = buildResult({
    names: profiles.map(p => p.name),
    firstSeat: 2,
    turns: [{ seat: 2, action: first === null ? "fail" : "success", prestige: +(first === 2),
      helpers: [[0, +(first === 0)], [1, +(first === 1)]], ...options.turn }],
    concessions: options.concessions,
  });
  raw.turns[0].contest = { first, second };
  return raw;
};
function mapped(raw) {
  const result = readOnlineGameResult(raw, link);
  const { game, winnerId } = mapOnlineGame(result, profiles);
  const payload = buildCompletedGamePayload({ hostProfileId: a, activeGame: game, winnerId });
  assert.ok(payload.rounds.every(r => !r.contracts && !r.failures &&
    !Object.keys(r.assist_recipients).length && !Object.keys(r.assist_prestige_recipients).length));
  assert.equal(new Set(game.rounds.map(r => r.id)).size, game.rounds.length);
  return { result, game, payload };
}

// Exact same rows as a native entry, including a wrap around seat zero.
for (const [first, second, points] of [[2, 0, 5], [0, 1, 3]]) {
  const raw = make(first, second);
  const { result, game, payload } = mapped(raw);
  const expected = buildSubmitRoundCandidate({
    activeTurnPlayerId: c,
    current: {
      prestige: 0, contracts: 0, failures: 0, assistRecipients: {}, assistPrestigeRecipients: {},
      objectiveCount: 0, headToHeadFirstPlaceId: profileId(first), headToHeadSecondPlaceId: profileId(second),
    },
    existingRounds: [],
    now: () => Date.parse(raw.turns[0].at),
    createRoundId: id => "online-1-" + id,
  });
  assert.deepEqual(game.rounds, expected.nextRounds);
  assert.deepEqual(result.turns[0].contest, { first, second });
  assert.deepEqual(result.players.map(p => p.credits), raw.players.map(p => p.credits));
  assert.equal(game.totals[profileId(first)].totalPrestige, 1);
  assert.equal(game.totals[profileId(first)].score, points + 1);
  assert.equal(game.totals[profileId(second)].score, 2);
  assert.deepEqual(payload.rounds.map(r => r.linked_round_index), [null, 0, 0]);
}

{
  const { game } = mapped(make(0, null, { turn: { losses: { 0: 1 }, objectives: { 1: 2 } } }));
  assert.equal(game.totals[a].totalPrestige, 0);
  assert.equal(game.totals[a].headToHeadScoreBonus, 3);
  assert.equal(game.totals[a].prestigeLost, 1);
  assert.equal(game.totals[b].objectiveCount, 2);
  assert.ok(!game.rounds.some(r => r.metaType === "headToHeadSecondPlace"));
  const empty = mapped(make(null, null));
  assert.equal(empty.game.rounds.length, 1);
}

{
  const change = seat => ({ seat, turn: 1, mode: "ai", turnsPlayed: 0, prestige: 0, at: "2026-12-20T18:00:00.000Z" });
  const replaced = mapped(make(0, 1, { concessions: [change(0)] }));
  assert.equal(replaced.game.totals[a].score, 0);
  assert.equal(replaced.game.totals[b].headToHeadScoreBonus, 2);
  assert.ok(!replaced.game.rounds.some(r => r.metaType === "headToHeadFirstPlace"));
  const ledByAI = mapped(make(1, 2, { concessions: [change(2)] }));
  assert.equal(ledByAI.game.totals[b].score, 4);
  assert.equal(ledByAI.game.totals[c].score, 0);
}

{
  const raw = make(0, 1);
  delete raw.turns[0].contest;
  const old = readOnlineGameResult(raw, link);
  assert.ok(!("contest" in old.turns[0]));
  assert.equal(mapOnlineGame(old, profiles).game.totals[c].assists, 2, "ordinary missions stay unchanged");
  raw.log = {
    v: 1, from: 0, complete: true, armory: [], gained: [], upgrades: [],
    cards: { race: { kind: "mission", name: "Race" } },
    missions: [{
      turn: 1, leader: 2, mission: "race", contest: true, outcome: "success", offered: ["race"], refused: [],
      crew: [[2, 0, 0], [0, 1, 5], [1, 0, 3]].map(([seat, prestige, credits]) =>
        ({ seat, prestige, credits, hazards: 0, crewCards: [] })),
    }],
  };
  assert.deepEqual(mapped(raw).game.rounds, mapped(make(0, 1)).game.rounds);
}

for (const invalid of [null, {}, { first: 0, second: 0 }, { first: 0, second: 3 },
  { first: 1, second: 0 }, { first: "0", second: null }, { first: null, second: 1 }]) {
  const raw = make(0, 1);
  raw.turns[0].contest = invalid;
  assert.throws(() => readOnlineGameResult(raw, link), error => error.code === "wrong-shape");
}
console.log("online-contest-placements.test.cjs passed");
