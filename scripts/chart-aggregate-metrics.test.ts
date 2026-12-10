// Runs the bar chart and scatter models, and the three metric readers, on a
// small fixture. Checks that rates are pooled rather than added up across
// games, that a charted player with no games is left out rather than drawn
// at 0, and that every reader computes netPrestige / supportBalance as the
// server does.
import assert from "node:assert/strict";

import {
  aggregateRows,
  buildResolvedPlayers,
  getResolvedValue,
  resolveBaseMetric,
} from "../components/charts/BarChart/barChartModel.ts";
import { buildScatterPoints } from "../components/charts/efficiencyFailureScatterPoints.ts";
import { resolveMetricValue } from "../components/charts/heatmapMatrixModel.ts";
import { getChartMetricValue } from "../utils/chartMetricValue.ts";
import {
  buildReplaySnapshotsFromGame,
  buildUnifiedSnapshots,
  canonicalizeGames,
  collectUnifiedGames,
} from "../utils/charts.ts";
import { normalizeGameWithComputedTotals } from "../utils/gameTotals.ts";
import { buildPlayerMetrics } from "../utils/playerMetrics.ts";
import buildOverallPlayerRow from "../utils/buildOverallPlayerRow.ts";
import { getAssistEfficiency, getDirectEfficiency } from "../engine/gameEngine.ts";

function approx(actual: number, expected: number, message: string) {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `${message}: expected ${expected}, got ${actual}`,
  );
}

// Astra plays all three games; Bolt only G1; Ghost is charted but plays none.
const players = [
  { id: "astra", name: "Astra" },
  { id: "bolt", name: "Bolt" },
  { id: "ghost", name: "Ghost" },
];
const data = [
  {
    round: 1,
    winnerId: "astra",
    snapshot: {
      astra: { contracts: 1, failures: 1, turns: 4, score: 8, elo: 1200, directPrestige: 5, assists: 2, assistPrestigeReceived: 3 },
      bolt: { contracts: 0, failures: 2, turns: 4, score: 6, elo: 1200 },
    },
  },
  {
    round: 2,
    winnerId: "astra",
    snapshot: {
      astra: { contracts: 3, failures: 0, turns: 6, score: 18, elo: 1220, directPrestige: 12 },
    },
  },
  {
    round: 3,
    winnerId: "someone-else",
    snapshot: {
      astra: { contracts: 0, failures: 0, turns: 5, score: 5, elo: 1240, assists: 1, assistPrestigeReceived: 4 },
    },
  },
];

// --- Bar chart: rates are pooled, not summed ---------------------------------

function barTotals(metricKey: string, mode = "total") {
  const rows = aggregateRows(data, buildResolvedPlayers(players), [metricKey]);
  return Object.fromEntries(
    rows.map((row) => [row.id, getResolvedValue(row, metricKey, mode as never, rows)]),
  );
}

// Per-game rates 50%, 100% and (no attempts) 0% used to add up to 150%.
approx(
  barTotals("contractSuccessRate").astra,
  80,
  "expected contract success over all games pooled: 4 of 5 attempts",
);
approx(barTotals("winRate").astra, 200 / 3, "expected a win rate of 2 wins in 3 games");
approx(barTotals("efficiency").astra, 31 / 15, "expected efficiency as total score over total turns");
approx(barTotals("elo").astra, 1220, "expected Elo averaged over games, not summed");
approx(
  barTotals("directEfficiency").astra,
  17 / 4,
  "expected direct efficiency pooled per contract: 17 direct prestige over 4 contracts",
);
approx(
  barTotals("assistEfficiency").astra,
  7 / 3,
  "expected assist efficiency pooled per assist: 7 assist prestige over 3 assists",
);
assert.equal(barTotals("score").astra, 31, "expected an additive metric to still be summed");
approx(barTotals("contractSuccessRate").bolt, 0, "expected Bolt's 0 of 2 attempts to read 0%");
approx(
  barTotals("contractSuccessRate", "share").astra,
  100,
  "expected share to be taken from the pooled rates",
);
assert.deepEqual(
  Object.keys(barTotals("score")).sort(),
  ["astra", "bolt"],
  "expected no bar for a charted player with no games",
);

// --- Scatter: no point for a player with no games ----------------------------

const scatter = buildScatterPoints(data, players, "failures", "contracts");
assert.deepEqual(
  scatter.map((point) => point.id),
  ["astra", "bolt"],
  "expected no scatter point for a player with no games",
);
approx(scatter[0]?.x ?? NaN, 1 / 3, "expected Astra's failures averaged over 3 games");
approx(scatter[0]?.y ?? NaN, 4 / 3, "expected Astra's contracts averaged over 3 games");
assert.equal(scatter[1]?.gamesPlayed, 1, "expected Bolt's point to cover 1 game");
assert.equal(scatter[1]?.index, 1, "expected the point to keep its player's position");

// --- netPrestige / supportBalance match the server on every reader -----------

// The server's get_chart_dataset snapshot (migration 20261204141330) writes
// netPrestige = prestige and supportBalance = received - direct alongside
// the components. Each reader, working from the components alone, must
// arrive at the server's values. assistPrestigeSent is present so a reader
// that subtracted it would be caught.
const serverValues = { netPrestige: 16, supportBalance: 4 - 10 };
const components = {
  directPrestige: 10,
  assistPrestigeReceived: 4,
  assistPrestigeSent: 3,
  objectivePrestige: 2,
};
const readers = {
  shared: (key: string) => getChartMetricValue(components, key),
  bar: (key: string) => resolveBaseMetric(components, key),
  heatmap: (key: string) => resolveMetricValue(components, key),
};
for (const [name, read] of Object.entries(readers)) {
  assert.equal(read("totalPrestige"), 16, `expected the ${name} reader's total prestige to be 16`);
  assert.equal(
    read("netPrestige"),
    serverValues.netPrestige,
    `expected the ${name} reader's net prestige to match the server (total prestige)`,
  );
  assert.equal(
    read("supportBalance"),
    serverValues.supportBalance,
    `expected the ${name} reader's support balance to match the server (received - direct)`,
  );
}

// --- Direct / Assist Efficiency: per contract and per assist everywhere -----

// The game engine's definitions. The entry also carries per-turn values under
// the same keys, as server snapshots from before migration 20261210085409 do;
// no reader may use them.
const efficiencyEntry = {
  directPrestige: 10,
  contracts: 4,
  assistPrestigeReceived: 6,
  assists: 3,
  turns: 5,
  directEfficiency: 10 / 5,
  assistEfficiency: 6 / 5,
};
assert.equal(getDirectEfficiency(10, 4), 2.5, "precondition: engine direct efficiency is per contract");
assert.equal(getAssistEfficiency(6, 3), 2, "precondition: engine assist efficiency is per assist");
const efficiencyReaders = {
  shared: (key: string) => getChartMetricValue(efficiencyEntry, key),
  bar: (key: string) => resolveBaseMetric(efficiencyEntry, key),
  heatmap: (key: string) => resolveMetricValue(efficiencyEntry, key),
  csv: (key: string) =>
    Number(buildPlayerMetrics(efficiencyEntry as never)[key as "directEfficiency"]),
};
for (const [name, read] of Object.entries(efficiencyReaders)) {
  assert.equal(read("directEfficiency"), 2.5, `expected the ${name} direct efficiency per contract`);
  assert.equal(read("assistEfficiency"), 2, `expected the ${name} assist efficiency per assist`);
}
assert.equal(
  buildPlayerMetrics(efficiencyEntry as never).allContractsEfficiency,
  16 / 7,
  "expected the CSV overall efficiency per contract or assist, as the engine defines it",
);

// The multi-game snapshot builder must store the same, even when a game's
// saved totals carry a per-turn value.
const efficiencySnapshot = buildUnifiedSnapshots(
  collectUnifiedGames({
    games: [
      {
        id: "game-eff",
        createdAt: 1_000,
        players: [{ id: "astra", name: "Astra" }],
        rounds: [],
        timeline: [],
        totals: { astra: { ...efficiencyEntry, score: 10, totalPrestige: 16 } },
      },
    ],
  } as never),
  [{ id: "astra", name: "Astra" }] as never,
)[0]?.snapshot?.astra as Record<string, number> | undefined;
assert.equal(efficiencySnapshot?.directEfficiency, 2.5, "expected the snapshot's direct efficiency per contract");
assert.equal(efficiencySnapshot?.assistEfficiency, 2, "expected the snapshot's assist efficiency per assist");

// Canonicalising merges a player's seats (here Astra under two ids). The
// merged totals must be per contract / per assist over the combined
// components: 10 direct over 4 contracts, 6 received over 2 assists. Both
// seats carry per-turn values that must not survive.
const [canonicalGame] = canonicalizeGames(
  collectUnifiedGames({
    games: [
      {
        id: "game-merge",
        createdAt: 1_000,
        players: [
          { id: "astra", name: "Astra" },
          { id: "astra-old-seat", name: "Astra" },
        ],
        rounds: [],
        timeline: [],
        totals: {
          astra: {
            directPrestige: 6, contracts: 2, assistPrestigeReceived: 2, assists: 1, turns: 3,
            directEfficiency: 2, assistEfficiency: 2 / 3,
          },
          "astra-old-seat": {
            directPrestige: 4, contracts: 2, assistPrestigeReceived: 4, assists: 1, turns: 2,
            directEfficiency: 2, assistEfficiency: 2,
          },
        },
      },
    ],
  } as never),
  [{ id: "astra", name: "Astra" }] as never,
) as Array<{ totals: Record<string, Record<string, number>> }>;
assert.deepEqual(Object.keys(canonicalGame?.totals ?? {}), ["astra"], "precondition: the two seats merge");
assert.equal(canonicalGame?.totals.astra?.directEfficiency, 2.5, "expected merged direct efficiency per contract");
assert.equal(canonicalGame?.totals.astra?.assistEfficiency, 3, "expected merged assist efficiency per assist");

// The single-game replay builds a snapshot per turn from the rounds. Astra
// scores 6 then 4 over two turns but completes one contract, and gives one
// assist; Bolt's assist gives Astra 3. Per turn would read 5 and 1.5.
const replayGame = collectUnifiedGames({
  games: [
    normalizeGameWithComputedTotals({
      id: "game-replay",
      players: [
        { id: "astra", name: "Astra" },
        { id: "bolt", name: "Bolt" },
      ],
      rounds: [
        {
          id: "r1", playerId: "astra", prestige: 6, contracts: 1, metaType: "main",
          assistRecipients: { bolt: 1 }, assistPrestigeRecipients: { bolt: 2 },
        },
        {
          id: "r2", playerId: "bolt", prestige: 4, contracts: 1, metaType: "main",
          assistRecipients: { astra: 1 }, assistPrestigeRecipients: { astra: 3 },
        },
        { id: "r3", playerId: "astra", prestige: 4, contracts: 0, metaType: "main" },
      ],
    } as never),
  ],
} as never)[0];
const replayFinal = buildReplaySnapshotsFromGame(replayGame).at(-1)?.snapshot?.astra as
  | Record<string, number>
  | undefined;
assert.equal(replayFinal?.contracts, 1, "precondition: the replay counts one contract for Astra");
assert.equal(replayFinal?.assists, 1, "precondition: the replay counts one assist given by Astra");
assert.equal(replayFinal?.directEfficiency, 10, "expected replay direct efficiency per contract");
assert.equal(replayFinal?.assistEfficiency, 3, "expected replay assist efficiency per assist");

// The compare screens' player row (Overall Efficiency falls back to its
// `efficiency`). A player who scores partly from objectives: the engine
// counts only direct and assist prestige, 16 over 4 contracts + 3 assists.
const compareRow = buildOverallPlayerRow(
  "astra",
  new Map([["astra", { id: "astra", name: "Astra" }]]) as never,
  [
    {
      id: "game-compare",
      createdAt: 1_000,
      players: [{ id: "astra", name: "Astra" }],
      rounds: [],
      timeline: [],
      totals: {
        astra: {
          directPrestige: 10,
          assistPrestigeReceived: 6,
          objectivePrestige: 4,
          totalPrestige: 20,
          contracts: 4,
          assists: 3,
          score: 20,
        },
      },
    },
  ],
);
assert.equal(compareRow?.gamesPlayed, 1, "precondition: the compare row counts the game");
assert.equal(
  compareRow?.efficiency,
  Math.round((16 / 7) * 100) / 100,
  "expected the compare row's Overall Efficiency to leave objective prestige out, as the engine does",
);
assert.equal(compareRow?.directEfficiency, 2.5, "expected the compare row's direct efficiency per contract");
assert.equal(compareRow?.assistEfficiency, 2, "expected the compare row's assist efficiency per assist");

console.log("chart-aggregate-metrics.test.ts passed");
