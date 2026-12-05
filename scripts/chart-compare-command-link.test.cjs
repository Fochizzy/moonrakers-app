const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const source = fs.readFileSync(
  path.join(projectRoot, "app", "charts", "compare", "index.tsx"),
  "utf8"
);

assert.match(
  source,
  /from "@\/utils\/appRoutes"/,
  "expected the conditional effect screen to import the shared app route helpers for Home navigation"
);

assert.match(
  source,
  /<HeroCard[\s\S]*headerAction=\{[\s\S]*<ActionButton[\s\S]*title="Home"[\s\S]*onPress=\{\(\) => router\.dismissTo\(buildHomeRoute\(\)\)\}[\s\S]*style=\{styles\.heroActionButton\}[\s\S]*\/>[\s\S]*\}/,
  "expected the compare hero to return to Home without stacking another screen in the header action"
);

console.log("chart-compare-command-link.test.cjs passed");
