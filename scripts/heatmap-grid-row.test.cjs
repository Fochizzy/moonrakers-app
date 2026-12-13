const assert = require("node:assert/strict");
const path = require("node:path");

require("./support/ts-require.cjs");

const utils = require(path.join(
  __dirname,
  "..",
  "components",
  "charts",
  "heatmapUtils.ts"
));

const resolvedFromSummary = utils.resolveHeatmapGridRow(
  {
    id: "glen",
    shortLabel: "Glen",
    summary: { average: 10, peak: 15, latest: 8, consistency: 3 },
    cells: [],
  },
  "#a855f7"
);

assert.equal(resolvedFromSummary.name, "Glen");
assert.equal(resolvedFromSummary.averageRaw, 10);
assert.equal(resolvedFromSummary.peakRaw, 15);
assert.equal(resolvedFromSummary.latestRaw, 8);

const preservedExplicitFields = utils.resolveHeatmapGridRow(
  {
    id: "jonah",
    name: "Jonah",
    colorValue: "#22c55e",
    averageRaw: 12.7,
    peakRaw: 16,
    latestRaw: 15,
    summary: { average: 1, peak: 1, latest: 1, consistency: 1 },
    cells: [],
  },
  "#a855f7"
);

assert.equal(preservedExplicitFields.colorValue, "#22c55e");
assert.equal(preservedExplicitFields.averageRaw, 12.7);
assert.equal(preservedExplicitFields.peakRaw, 16);
assert.equal(preservedExplicitFields.latestRaw, 15);

console.log("heatmap-grid-row.test.cjs passed");
