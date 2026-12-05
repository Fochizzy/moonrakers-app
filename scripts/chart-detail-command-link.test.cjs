const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const source = fs.readFileSync(
  path.join(projectRoot, "app", "charts", "[chartKey].tsx"),
  "utf8"
);

assert.match(
  source,
  /function openCommandPage\(\)\s*\{[\s\S]*router\.dismissTo\(buildHomeRoute\(\)\);[\s\S]*\}/,
  "expected the chart detail screen to define a Home navigation helper"
);

assert.match(
  source,
  /function openChartsPage\(\)\s*\{[\s\S]*buildChartsRoute\(\{[\s\S]*playerId:\s*routePlayerId\s*\?\?\s*null[\s\S]*compareId:\s*routeCompareId\s*\?\?\s*null[\s\S]*ids:\s*routeIds[\s\S]*\}\)[\s\S]*\}/,
  "expected the chart detail screen to define a Charts-page navigation helper"
);

assert.match(
  source,
  /<View style=\{styles\.heroActionRow\}>[\s\S]*title="Chart setup"[\s\S]*title="Browse charts"[\s\S]*title="Home"[\s\S]*<\/View>/,
  "expected the chart detail hero actions to expose setup, browse charts and home as wrapping actions"
);

assert.match(
  source,
  /<ActionButton title="Browse charts"[^>]*onPress=\{openChartsPage\}/,
  "expected the Browse charts button to use the Charts-page navigation helper"
);

assert.match(
  source,
  /<ActionButton title="Home"[^>]*onPress=\{openCommandPage\}/,
  "expected the Home button to use the Home navigation helper"
);

console.log("chart-detail-command-link.test.cjs passed");
