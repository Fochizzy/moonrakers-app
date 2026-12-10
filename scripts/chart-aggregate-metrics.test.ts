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
      astra: { contracts: 1, failures: 1, turns: 4, score: 8, elo: 1200 },
      bolt: { contracts: 0, failures: 2, turns: 4, score: 6, elo: 1200 },
    },
  },
  {
    round: 2,
    winnerId: "astra",
    snapshot: {
      astra: { contracts: 3, failures: 0, turns: 6, score: 18, elo: 1220 },
    },
  },
  {
    round: 3,
    winnerId: "someone-else",
    snapshot: {
      astra: { contracts: 0, failures: 0, turns: 5, score: 5, elo: 1240 },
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

console.log("chart-aggregate-metrics.test.ts passed");
