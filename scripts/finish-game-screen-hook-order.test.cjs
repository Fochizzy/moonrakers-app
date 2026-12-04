const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const gameScreenSource = fs.readFileSync(path.join(projectRoot, "app", "game.tsx"), "utf8");

const emptyStateReturnIndex = gameScreenSource.indexOf(
  "if (!activeGame?.players?.length || !activeTurnPlayer || !currentPlayer) {",
);
const gameScreen = gameScreenSource.slice(gameScreenSource.indexOf("export default function Game()"));
const lastHookIndex = Math.max(
  ...Array.from(gameScreen.matchAll(/\buse(?:Effect|Memo|Ref|State|GameSessionController)\b/g),
    (match) => match.index + gameScreenSource.indexOf("export default function Game()")),
);

assert.notEqual(
  emptyStateReturnIndex,
  -1,
  "expected the game screen to guard its empty-state render when no active game is loaded",
);

assert.ok(lastHookIndex >= 0, "expected the game screen's hooks to be present");
assert.ok(
  lastHookIndex < emptyStateReturnIndex,
  "expected the game screen to finish registering hooks before returning its no-active-game fallback",
);

console.log("finish-game-screen-hook-order.test.cjs passed");
