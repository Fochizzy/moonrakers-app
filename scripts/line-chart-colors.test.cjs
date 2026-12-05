const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(
  path.join(__dirname, "..", "components", "charts", "LineChart.tsx"),
  "utf8"
);

assert.match(
  source,
  /getPlayerChartColor\(player\.id, player\.color\)/,
  "expected line series to use the shared chart palette keyed by player ID"
);

console.log("line-chart-colors.test.cjs passed");
