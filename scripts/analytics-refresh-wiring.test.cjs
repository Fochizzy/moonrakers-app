const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

const saveSource = read(path.join("lib", "game-save", "saveCompletedGame.ts"));
const importSource = read(path.join("lib", "migration", "importLegacyPayload.ts"));

assert.match(
  saveSource,
  /rpc\("save_completed_game_v2"/,
  "expected saveCompletedGame to persist completed games through the versioned RPC",
);

assert.doesNotMatch(
  saveSource,
  /refreshServerAuthoredAnalytics/,
  "expected saveCompletedGame to avoid a redundant client-side analytics refresh after the server save",
);

assert.match(
  importSource,
  /rpc\(\s*"restore_game_backup"/,
  "the backup and its authorization checks should run in one database transaction",
);

assert.match(
  importSource,
  /if \(result\.importedGames > 0\) \{[\s\S]*await reconcileStaleRollupOnce\(\)/,
  "only a restore with new games should request stale-rollup reconciliation",
);

assert.doesNotMatch(importSource, /\.from\(/, "the backup must use the same checked write entry point for every row");

console.log("analytics-refresh-wiring.test.cjs passed");
