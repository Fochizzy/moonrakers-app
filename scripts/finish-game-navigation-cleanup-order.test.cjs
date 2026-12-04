const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const controllerSource = fs.readFileSync(
  path.join(projectRoot, "lib", "game-session", "useGameSessionController.ts"),
  "utf8",
);

const savedGameIdIndex = controllerSource.indexOf("const savedGameId = correctingGameId");
const navigateIndex = controllerSource.indexOf("args.router.replace(buildHomeRoute())", savedGameIdIndex);
const cleanupIndex = controllerSource.indexOf(
  "await runFinishedGameCleanup(profileId, args.activeGame.id)",
  savedGameIdIndex,
);
const refreshIndex = controllerSource.indexOf("await refreshFinishedGameCloudState(", savedGameIdIndex);

assert.ok(savedGameIdIndex >= 0, "expected the finish-game controller to execute a cloud save");
assert.ok(navigateIndex > savedGameIdIndex, "expected navigation only after saving succeeds");
assert.ok(cleanupIndex > navigateIndex, "expected cleanup after navigation starts");
assert.ok(refreshIndex > cleanupIndex, "expected draft cleanup to finish before the follow-up stats refresh");
assert.match(
  controllerSource,
  /if \(current\.authSession\?\.user\?\.id === profileId && current\.activeGame\?\.id === gameId &&\s*!current\.gameDraft\) args\.clearActiveGame\(\);/,
  "expected cleanup to clear the finished game only while the same account and game are still current",
);

assert.doesNotMatch(
  controllerSource,
  /requestAnimationFrame\(/,
  "expected finished-game cleanup to stay awaited: a requestAnimationFrame callback is dropped when the app backgrounds, stranding the draft row and leaving the finished game resumable",
);

console.log("finish-game-navigation-cleanup-order.test.cjs passed");
