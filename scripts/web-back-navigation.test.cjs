const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { projectRoot } = require("./support/ts-require.cjs");
const {
  goBackOrReplace,
  resolveDefinitionsBackFallback,
} = require("../lib/navigation/backNavigation.ts");
const {
  APP_ROUTES,
  buildHistoryRoute,
  buildHomeRoute,
  resolveDefinitionSourceLabel,
} = require("../utils/appRoutes.ts");

// In-app Back buttons must still work after a browser refresh or an opened
// link, when the navigation stack starts at the current screen and
// router.back() does nothing. They go through goBackOrReplace, which replaces
// the screen with a sensible parent when there is no history.

function read(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

function count(source, needle) {
  return source.split(needle).length - 1;
}

function createRouter(canGoBack) {
  const calls = [];
  return {
    calls,
    back: () => calls.push(["back"]),
    canGoBack: () => canGoBack,
    replace: (href) => calls.push(["replace", href]),
  };
}

// --- goBackOrReplace ------------------------------------------------------------------
{
  const router = createRouter(true);
  goBackOrReplace(router, APP_ROUTES.game);
  assert.deepEqual(router.calls, [["back"]], "with history, Back is a plain router.back()");
}

{
  const router = createRouter(false);
  goBackOrReplace(router, buildHistoryRoute({ gameId: "game-1" }));
  assert.deepEqual(
    router.calls,
    [["replace", { pathname: "/history", params: { gameId: "game-1" } }]],
    "without history, Back replaces the screen with its fallback",
  );
}

// --- Definitions: "Back to <source>" lands on that source ------------------------------
function pathnameOf(href) {
  return typeof href === "string" ? href : href.pathname;
}

const appRoutesSource = read("utils/appRoutes.ts");
const resolverStart = appRoutesSource.indexOf("export function resolveDefinitionSourceLabel");
assert.ok(resolverStart >= 0, "expected resolveDefinitionSourceLabel in utils/appRoutes.ts");
const labelResolver = appRoutesSource.slice(
  resolverStart,
  appRoutesSource.indexOf("\n}", resolverStart),
);
const sourceLabels = [...labelResolver.matchAll(/return "([^"]+)";/g)].map((match) => match[1]);
assert.ok(sourceLabels.length >= 10, "expected to read the Definitions source labels");

for (const label of sourceLabels) {
  const fallback = resolveDefinitionsBackFallback(label);

  if (label === "Summary") {
    assert.deepEqual(fallback, buildHistoryRoute(), "a summary needs a game id, so Back opens History");
    continue;
  }

  assert.equal(
    resolveDefinitionSourceLabel(pathnameOf(fallback)),
    label,
    `expected "Back to ${label}" to land on a ${label} screen when there is no history`,
  );
}

assert.deepEqual(resolveDefinitionsBackFallback(" Stats "), APP_ROUTES.stats);
assert.deepEqual(resolveDefinitionsBackFallback("Somewhere new"), buildHomeRoute());
assert.deepEqual(resolveDefinitionsBackFallback(null), buildHomeRoute());
assert.deepEqual(resolveDefinitionsBackFallback(undefined), buildHomeRoute());

// --- every former router.back() site ----------------------------------------------------
const HELPER_IMPORT = /from "@\/lib\/navigation\/backNavigation";/;

const missionSource = read("app/head-to-head-mission.tsx");
assert.match(missionSource, HELPER_IMPORT);
assert.equal(
  count(missionSource, "goBackOrReplace(router, APP_ROUTES.game)"),
  2,
  "expected Save and Cancel on the mission screen to fall back to the game screen",
);

const summarySource = read("app/summary.tsx");
assert.match(summarySource, HELPER_IMPORT);
assert.match(
  summarySource,
  /function handleBackToHistory\(\) \{\s*goBackOrReplace\(router, buildHistoryRoute\(\{ gameId: routeGameId \}\)\);\s*\}/,
  "expected the summary's Back to History to fall back to History with this game selected",
);
assert.equal(
  count(summarySource, "onPress={handleBackToHistory}"),
  4,
  "expected all four Back to History buttons on the summary to use the fallback",
);

const definitionsSource = read("app/definitions.tsx");
assert.match(definitionsSource, HELPER_IMPORT);
assert.match(
  definitionsSource,
  /goBackOrReplace\(router, resolveDefinitionsBackFallback\(sourceLabel\)\)/,
  "expected Definitions' Back to <source> to fall back to that source screen",
);

const trendsSource = read("app/game-trends.tsx");
assert.match(trendsSource, HELPER_IMPORT);
assert.match(
  trendsSource,
  /goBackOrReplace\(\s*router,\s*gameId \? buildSummaryRoute\(gameId\) : buildHistoryRoute\(\),\s*\)/,
  "expected Game Trends' Back to fall back to the game's summary",
);

// No bare router.back() anywhere in the app: it is a dead button after a refresh.
function listSourceFiles(dir) {
  return fs.readdirSync(path.join(projectRoot, dir), { withFileTypes: true }).flatMap((entry) => {
    const relPath = path.join(dir, entry.name);
    if (entry.isDirectory()) return listSourceFiles(relPath);
    return /\.(ts|tsx)$/.test(entry.name) ? [relPath] : [];
  });
}

const helperPath = path.join("lib", "navigation", "backNavigation.ts");

for (const relPath of ["app", "components", "lib"].flatMap(listSourceFiles)) {
  if (relPath === helperPath) continue;

  assert.doesNotMatch(
    read(relPath),
    /\brouter\.back\(\)/,
    `expected ${relPath} to use goBackOrReplace from lib/navigation/backNavigation instead of router.back()`,
  );
}

console.log("web-back-navigation.test.cjs passed");
