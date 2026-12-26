const assert = require("node:assert/strict");

require("./support/ts-require.cjs");

const { analyzeGame } = require("@/utils/gameCoach");
const {
  MAX_PATTERN_GAMES,
  buildCautions,
  buildCoachGame,
  buildCoachPattern,
  buildTurnTicks,
  describePattern,
  describeRivalAssist,
  describeTurn,
  describeTurningPoint,
  findRecentGame,
  findTotalsMismatch,
  formatChance,
  getBlockedMessage,
  makeNameOf,
  markDecidingTurns,
  pickCoachPlayer,
  selectPatternGames,
  selectRivalAssists,
  spreadLabels,
  stackBadges,
} = require("@/utils/gameCoachPresentation");

// Invented players throughout.
const PLAYERS = [
  { id: "iris", name: "Iris", color: "blue", startOrder: 1 },
  { id: "theo", name: "Theo", color: "green", startOrder: 0 },
  { id: "wren", name: "Wren", startOrder: 2 },
];
const nameOf = makeNameOf(PLAYERS);

const turn = (id, playerId, prestige, extra = {}) => ({ id, playerId, prestige, metaType: "main", ...extra });

function step(number, actorId, prestige, chances, final = false) {
  return {
    step: number, turnId: number ? `t${number}` : null, actorId, prestige, chances,
    low: chances, high: chances, final,
  };
}

function report(overrides = {}) {
  return {
    status: "ready", target: 10, targetAssumed: false, playedPastTargetSteps: [],
    steps: [], turningPoints: {}, gameTurningPoints: [], gameBigTurns: [], rivalAssists: [], ...overrides,
  };
}

// --- Stored game to coach input -------------------------------------------
{
  const game = buildCoachGame({
    id: "g1",
    players: PLAYERS,
    timeline: [turn("t1", "theo", 2)],
    totals: { iris: { totalPrestige: 0 }, theo: { prestige: 2 }, wren: {} },
    selectedWinnerId: "theo",
    targetPrestige: "12",
    concessions: [{ playerId: "wren", turnsPlayed: 3, createdAt: 5 }, { bad: true }],
  });
  assert.deepEqual(game.input.players, [
    { id: "iris", startOrder: 1 }, { id: "theo", startOrder: 0 }, { id: "wren", startOrder: 2 },
  ]);
  assert.equal(game.input.rounds.length, 1, "expected timeline rows to stand in for missing rounds");
  assert.equal(game.input.targetPrestige, 12);
  assert.equal(game.input.winnerId, "theo");
  assert.deepEqual(game.input.concessions, [{ playerId: "wren", turnsPlayed: 3, order: 1 }]);
  assert.deepEqual(game.recordedTotals, { iris: 0, theo: 2 });
  assert.equal(game.blocked, null);
}
{
  const nameless = buildCoachGame(
    { id: "g2", players: [{ id: "iris" }, { id: "gone" }], rounds: [turn("t1", "iris", 1)] },
    [{ id: "iris", name: "Iris", color: "blue" }],
  );
  assert.deepEqual(nameless.players, [
    { id: "iris", name: "Iris", color: "blue" }, { id: "gone", name: "Unknown player", color: "" },
  ]);
}

// --- Games that cannot be coached -----------------------------------------
{
  const totalsOnly = buildCoachGame({
    id: "old",
    players: PLAYERS,
    timeline: [{ playerId: "iris" }, { playerId: "theo" }],
    totals: { iris: { totalPrestige: 9 }, theo: { totalPrestige: 4 } },
  });
  assert.equal(totalsOnly.blocked, "no_turn_prestige");
  assert.equal(
    getBlockedMessage(totalsOnly.blocked).message,
    "This game was saved with final totals only, so its turns can't be coached.",
  );
  assert.equal(buildCoachGame({ id: "none", players: PLAYERS, totals: { iris: { prestige: 9 } } }).blocked, "no_turns");
  assert.equal(buildCoachGame(null).blocked, "no_turns", "expected junk input not to throw");
  assert.equal(getBlockedMessage("ready"), null);
  assert.ok(getBlockedMessage("unsupported"));
}

// --- Sentences -------------------------------------------------------------
{
  const facts = {
    t1: { failures: 0, shared: [] },
    t2: { failures: 1, shared: [] },
    t3: { failures: 0, shared: [{ toId: "wren", prestige: 3 }] },
    t4: { failures: 0, shared: [] },
  };
  const game = { ...buildCoachGame({ id: "g", players: PLAYERS, rounds: [turn("t1", "iris", 1)] }), facts };
  const coached = report({
    steps: [
      step(0, null, { iris: 6, theo: 5, wren: 4 }, { iris: 0.38, theo: 0.33, wren: 0.29 }),
      step(1, "iris", { iris: 4, theo: 5, wren: 4 }, { iris: 0.04, theo: 0.5, wren: 0.46 }),
      step(2, "theo", { iris: 4, theo: 5, wren: 3 }, { iris: 0.05, theo: 0.42, wren: 0.53 }),
      step(3, "iris", { iris: 4, theo: 5, wren: 6 }, { iris: 0.002, theo: 0.2, wren: 0.798 }),
      step(4, "wren", { iris: 4, theo: 5, wren: 10 }, { iris: 0, theo: 0, wren: 1 }, true),
    ],
  });
  const at = (number, actorId) => describeTurningPoint(
    {
      step: number, turnId: `t${number}`, actorId, cost: 5, kind: "no_prestige",
      before: coached.steps[number - 1].chances[actorId], after: coached.steps[number].chances[actorId],
    }, coached, game, nameOf,
  );
  assert.equal(at(1, "iris"), "Turn 1: Iris lost 2 prestige. Win chance 38% to 4%, a 34-point drop.");
  assert.equal(
    at(2, "theo"),
    "Turn 2: Theo failed a contract and gained no prestige. Wren lost 1 prestige. Win chance 50% to 42%, an 8-point drop.",
  );
  assert.equal(
    at(3, "iris"),
    "Turn 3: Iris gained no prestige and shared 3 with Wren. Win chance 5% to under 1%, a 5-point drop. Wren moved from 53% to 80%, a 27-point gain.",
    "expected a rival who moved far more than the actor to be named",
  );
  const close = report({ target: 7, steps: coached.steps });
  assert.match(
    describeTurningPoint({ step: 1, turnId: "t1", actorId: "iris", cost: 34, before: 0.38, after: 0.04, kind: "lost_prestige" }, close, game, nameOf),
    /34-point drop\. Theo needed only 2 more to win\.$/,
  );
  assert.match(
    describeTurningPoint({ step: 1, turnId: "t1", actorId: "iris", cost: 20, before: 0.38, after: 0.18 }, coached, game, nameOf),
    /Win chance 38% to 18%, a 20-point drop/,
    "expected the turn's own chances, which can differ from the plotted ones",
  );
  assert.match(at(4, "wren"), /80% to 100%, a 20-point gain/);
  assert.match(describeTurn(0, coached, game, nameOf), /^Before the first turn/);
  assert.equal(describeTurn(99, coached, game, nameOf), "");

  assert.equal(pickCoachPlayer({ ...game, winnerId: "wren" }, coached), "theo", "expected the runner-up by default");
  assert.equal(pickCoachPlayer({ ...game, winnerId: "wren" }, coached, "iris"), "iris");
  assert.equal(pickCoachPlayer({ ...game, winnerId: "wren" }, coached, "stranger"), "theo");
}
assert.equal(formatChance(0.001), "under 1%");
assert.equal(formatChance(0.999), "over 99%");
assert.equal(formatChance(0, true), "0%");
assert.equal(formatChance(1, true), "100%");

// --- Shared prestige -------------------------------------------------------
{
  const assist = { step: 12, turnId: "t12", fromId: "iris", toId: "theo", prestige: 2, gift: 9.4, toWinner: true };
  assert.equal(selectRivalAssists(report({ rivalAssists: [assist, { ...assist, gift: 2.9 }] })).length, 1);
  assert.equal(
    describeRivalAssist(assist, "theo", nameOf),
    "Turn 12: Iris shared 2 prestige with Theo, worth about 9 points of win chance to Theo. Theo went on to win.",
  );
  assert.match(describeRivalAssist({ ...assist, toWinner: false }, "iris", nameOf), /Theo did not win\.$/);
  assert.match(describeRivalAssist({ ...assist, toWinner: false }, null, nameOf), /to Theo\.$/);
}

// --- Cautions --------------------------------------------------------------
{
  const game = { ...buildCoachGame({ id: "g", players: PLAYERS }), recordedTotals: { iris: 5, theo: 9 } };
  const steps = [step(1, "iris", { iris: 4, theo: 7, wren: 2 }, {})];
  assert.deepEqual(findTotalsMismatch(game, report({ steps })), ["theo"], "a gap of 1 is let through");
  assert.deepEqual(buildCautions({ ...game, recordedTotals: {} }, report({ steps }), nameOf), []);
  const all = buildCautions(game, report({ steps, targetAssumed: true, playedPastTargetSteps: [7, 8] }), nameOf);
  assert.equal(all.length, 3);
  assert.match(all[0], /assumes a race to 10/);
  assert.match(all[1], /for Theo,/);
  assert.match(all[2], /from turn 7:/);
}

assert.deepEqual(
  markDecidingTurns(report({ gameTurningPoints: [{ step: 3 }, { step: 5 }], gameBigTurns: [{ step: 9 }] }))
    .map(({ badge, side, point }) => [badge, side, point.step]),
  [["1", "lost", 3], ["2", "lost", 5], ["A", "won", 9]],
);

// --- Chart helpers ---------------------------------------------------------
assert.deepEqual(buildTurnTicks(23), [0, 5, 10, 15, 20, 23]);
assert.deepEqual(buildTurnTicks(4), [0, 1, 2, 3, 4]);
assert.deepEqual(buildTurnTicks(0), [0]);
{
  const spread = spreadLabels([10, 200, 200, 200, 199], 15, 12, 200);
  assert.equal(spread[0], 12);
  const sorted = [...spread].sort((a, b) => a - b);
  assert.ok(sorted.every((y, i) => y <= 200 && (!i || y - sorted[i - 1] >= 15)), "expected labels not to overlap");
}

assert.deepEqual(stackBadges([{ x: 50, y: 150 }, { x: 90, y: 150 }, { x: 50, y: 150 }], 18), [150, 150, 133]);

// --- Across games ----------------------------------------------------------
{
  const point = (kind) => ({ step: 1, turnId: "t", actorId: "iris", cost: 5, kind });
  const own = (...kinds) => report({ turningPoints: { iris: kinds.map(point) } });
  const four = [own("lost_prestige"), own("lost_prestige", "slow_turn"), own(), own("failed_contract")];
  assert.equal(buildCoachPattern(four, "iris"), null, "expected no pattern under 5 games");
  assert.equal(
    buildCoachPattern([...four, report({ status: "no_turns" }), report({ turningPoints: { theo: [] } })], "iris"),
    null,
    "expected only coachable games with the player to count",
  );
  const pattern = buildCoachPattern([...four, own("lost_prestige")], "iris");
  assert.equal(pattern.games, 5);
  assert.equal(pattern.turns, 5);
  assert.deepEqual(pattern.rows[0], { kind: "lost_prestige", label: "Lost prestige", count: 3, percent: 60 });
  assert.equal(
    describePattern(pattern, "Iris"),
    "Iris's costliest turns were most often lost prestige: 3 of 5, across 5 games.",
  );
  assert.match(describePattern(buildCoachPattern([own(), own(), own(), own(), own()], "iris"), "Iris"), /^No turn cost Iris/);

  const games = Array.from({ length: MAX_PATTERN_GAMES + 4 }, (_, index) => ({
    id: `g${index}`, createdAt: index, players: PLAYERS, rounds: [turn("t1", "iris", 1)],
  }));
  const picked = selectPatternGames([...games, { id: "x", createdAt: 999, players: PLAYERS }], "iris");
  assert.equal(picked.length, MAX_PATTERN_GAMES);
  assert.equal(picked[0].id, `g${MAX_PATTERN_GAMES + 3}`, "expected the newest coachable game first");
}
{
  const hour = 60 * 60 * 1000;
  const now = 100 * hour;
  assert.equal(findRecentGame([{ id: "a", createdAt: now - hour }, { id: "b", createdAt: now - 2 * hour }], now).id, "a");
  assert.equal(findRecentGame([{ id: "a", createdAt: now - 25 * hour }, { id: "b" }], now), null);
}

// --- With the real engine --------------------------------------------------
{
  const order = ["theo", "iris", "wren"];
  const gains = [2, 1, 0, 3, 1, 2, 2, -2, 1, 2, 0, 1, 2];
  const rounds = gains.map((gain, index) => turn(`t${index + 1}`, order[index % 3], gain, {
    failures: gain < 0 ? 1 : 0,
    assistPrestigeRecipients: index === 4 ? { theo: 1 } : {},
  }));
  const game = buildCoachGame({
    id: "whole", players: PLAYERS, rounds, targetPrestige: 12, winnerId: "theo",
    totals: { theo: { totalPrestige: 12 }, iris: { totalPrestige: 0 }, wren: { totalPrestige: 4 } },
  });
  const coached = analyzeGame(game.input);
  assert.equal(coached.status, "ready");
  assert.deepEqual(buildCautions(game, coached, nameOf), []);
  const [worst] = coached.turningPoints.iris;
  assert.match(
    describeTurningPoint(worst, coached, game, nameOf),
    /^Turn 8: Iris failed a contract and lost 2 prestige\. Win chance \d+% to (?:\d+|under 1)%, an? \d+-point drop\./,
  );
}

console.log("game-coach-presentation.test.cjs passed");
