const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const projectRoot = path.resolve(__dirname, "..");
const originalResolveFilename = Module._resolveFilename;

Module._resolveFilename = function patchedResolveFilename(
  request,
  parent,
  isMain,
  options
) {
  if (request.startsWith("@/")) {
    request = path.join(projectRoot, request.slice(2));
  }

  return originalResolveFilename.call(this, request, parent, isMain, options);
};

for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = function compileTypeScript(mod, filename) {
    const source = fs.readFileSync(filename, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
        allowJs: true,
      },
      fileName: filename,
    });

    mod._compile(outputText, filename);
  };
}

let failures = 0;

function run(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${name}`);
    console.error(error);
  }
}

run("UI refresh introduces canonical route helpers", () => {
  const appRoutesPath = path.join(projectRoot, "utils", "appRoutes.ts");

  assert.ok(
    fs.existsSync(appRoutesPath),
    "Expected utils/appRoutes.ts to exist for canonical route wiring"
  );

  const {
    APP_ROUTES,
    buildHomeRoute,
    buildPlayerProfileRoute,
  } = require("../utils/appRoutes.ts");

  assert.equal(APP_ROUTES.compare, "/charts/compare");
  assert.equal(APP_ROUTES.flightStatistics, "/flight-statistics");
  assert.equal(APP_ROUTES.analytics, "/analytics");
  assert.equal(APP_ROUTES.roster, "/add-players");
  assert.equal(APP_ROUTES.playerDirectory, "/player-profile");

  assert.deepEqual(buildHomeRoute("leaderboard"), {
    pathname: "/",
    params: { initialTab: "leaderboard" },
  });

  assert.deepEqual(buildPlayerProfileRoute("player-7"), {
    pathname: "/player-profile/[playerId]",
    params: { playerId: "player-7" },
  });
});

run("Launch opens first and all five main menu destinations round-trip", () => {
  const { HOME_TABS, buildHomeRoute, normalizeHomeTab } = require("../utils/appRoutes.ts");
  const { tabLabel } = require("../components/home/homeUtils.ts");

  assert.deepEqual(HOME_TABS.map(tabLabel), [
    "Launch", "Command", "Data Center", "Prestige Chief", "Hubs",
  ]);
  assert.deepEqual(buildHomeRoute("launch"), { pathname: "/" });
  assert.equal(normalizeHomeTab(undefined), "launch");
  assert.equal(normalizeHomeTab("unknown"), "launch");
  assert.equal(normalizeHomeTab("nav"), "hubs");
  assert.equal(normalizeHomeTab(buildHomeRoute().params.initialTab), "game");
  for (const tab of HOME_TABS) {
    assert.equal(normalizeHomeTab(buildHomeRoute(tab).params?.initialTab), tab);
  }
});

run("Analytics and players hubs expose the consolidated navigation model", () => {
  const appHubsPath = path.join(projectRoot, "utils", "appHubs.ts");

  assert.ok(
    fs.existsSync(appHubsPath),
    "Expected utils/appHubs.ts to exist for shared hub metadata"
  );

  const { APP_ROUTES } = require("../utils/appRoutes.ts");
  const {
    getAnalyticsHubCards,
    getBridgeDestinations,
    getPlayersHubCards,
  } = require("../utils/appHubs.ts");

  const analyticsCards = getAnalyticsHubCards();
  assert.deepEqual(
    analyticsCards.map((card) => card.route),
    [
      APP_ROUTES.combos,
      APP_ROUTES.cardRankings,
      APP_ROUTES.flightStatistics,
      APP_ROUTES.compare,
      APP_ROUTES.charts,
      APP_ROUTES.stats,
      APP_ROUTES.elo,
      APP_ROUTES.quarterlyTrends,
      APP_ROUTES.gameCoach,
      APP_ROUTES.insights,
    ]
  );
  assert.ok(
    analyticsCards.every((card) => card.title && card.description),
    "Expected analytics cards to provide both title and description"
  );
  assert.deepEqual(
    analyticsCards.map((card) => card.iconKey),
    [undefined, undefined, undefined, "compare", "charts", "statistics", "elo", "missionHub", undefined, "ships"]
  );
  assert.deepEqual(analyticsCards.map((card) => card.title), [
    "Combos", "Card Rankings", "Flight statistics", "Compare", "Chart Explorer", "League Stats", "ELO Ratings", "Quarterly Trends", "Game Coach", "Performance Insights",
  ]);

  const playersHubCards = getPlayersHubCards();
  assert.deepEqual(
    playersHubCards.map((card) => card.route),
    [
      APP_ROUTES.roster,
      APP_ROUTES.playerDirectory,
      APP_ROUTES.playerCards,
    ]
  );
  assert.deepEqual(
    playersHubCards.map((card) => card.iconKey),
    ["addRemoves", "profile", "playerCard"]
  );
  assert.deepEqual(playersHubCards.map((card) => card.title), ["Account & Groups", "Player Directory", "Player Cards"]);

  const bridgeCards = getBridgeDestinations();
  assert.deepEqual(
    bridgeCards.map((card) => card.key),
    ["history", "analytics", "players", "definitions", "profile-management"]
  );
  assert.deepEqual(
    bridgeCards.map((card) => card.iconKey),
    ["history", "reactorCard", "shieldCard", "thrusterCard", "addRemoves"]
  );
  assert.equal(
    bridgeCards.find((card) => card.key === "players")?.title,
    "Players"
  );
  assert.equal(
    bridgeCards.find((card) => card.key === "analytics")?.route,
    APP_ROUTES.analytics
  );
  assert.equal(
    bridgeCards.find((card) => card.key === "profile-management")?.fullWidth,
    true,
    "Expected Account & Groups to use the final full-width row"
  );
});

if (failures > 0) {
  process.exitCode = 1;
}
