const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const path = require("node:path");
const { projectRoot } = require("./support/ts-require.cjs");

// Use the DOM implementation already installed for the dashboard workspace
// so this exercises React's actual effect timing without adding a dependency.
const dashboardRequire = createRequire(path.join(projectRoot, "apps/dashboard/package.json"));
const { JSDOM } = dashboardRequire("jsdom");
const dom = new JSDOM("<div id='root'></div>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { act, createElement } = require("react");
const { createRoot } = require("react-dom/client");

let games = [];
const requests = [];
const storePath = require.resolve("../store/useStore.ts");
const loadGamePath = require.resolve("../lib/cloud/loadCloudGameById.ts");
require.cache[storePath] = {
  exports: { useGames: () => games },
};
require.cache[loadGamePath] = {
  exports: {
    loadCloudGameById(gameId) {
      return new Promise((resolve, reject) => requests.push({ gameId, resolve, reject }));
    },
  },
};

const { useResolvedGame } = require("../lib/cloud/useResolvedGame.ts");
const root = createRoot(dom.window.document.getElementById("root"));
let result;
const renders = [];

function GameDetail({ gameId }) {
  result = useResolvedGame(gameId);
  renders.push({ gameId, result });
  return null;
}

function render(gameId) {
  return act(async () => root.render(createElement(GameDetail, { gameId })));
}

function assertResolved(status, game, fromCloud = false) {
  assert.deepEqual(result, { status, game, fromCloud });
}

async function run() {
  const localGame = { id: "local" };
  const cloudGame = { id: "first" };

  await render("  ");
  assertResolved("idle", undefined);
  games = [localGame];
  await render("  local  ");
  assertResolved("ready", localGame);
  assert.equal(requests.length, 0, "a store hit should skip the cloud fetch");

  await render(" first ");
  assertResolved("loading", undefined);
  assert.deepEqual(requests.map(({ gameId }) => gameId), ["first"]);
  await act(async () => requests[0].resolve(cloudGame));
  assertResolved("ready", cloudGame, true);

  await render("second");
  assertResolved("loading", undefined);
  assert.ok(
    renders.filter(({ gameId }) => gameId === "second").every(({ result }) => !result.game),
    "changing the route must never render the previous game's data",
  );
  await render("third");
  assert.deepEqual(requests.map(({ gameId }) => gameId), ["first", "second", "third"]);
  await act(async () => requests[1].resolve({ id: "second" }));
  assertResolved("loading", undefined);
  await act(async () => requests[2].reject(new Error("request failed")));
  assertResolved("missing", undefined);

  await render("fourth");
  const hydratedGame = { id: "fourth", source: "store" };
  games = [hydratedGame];
  await render("fourth");
  assertResolved("ready", hydratedGame);
  await act(async () => requests[3].resolve({ id: "fourth", source: "cloud" }));
  assertResolved("ready", hydratedGame);

  games = [];
  await render("fourth");
  assertResolved("loading", undefined);
  assert.deepEqual(requests.slice(3).map(({ gameId }) => gameId), ["fourth", "fourth"]);
  await act(async () => requests[4].resolve(null));
  assertResolved("missing", undefined);
}

run()
  .finally(async () => {
    await act(async () => root.unmount());
    dom.window.close();
  })
  .then(() => console.log("resolved-game-cloud-load.test.cjs passed"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
